import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { databasePath, openDatabase, seedDemo, zones } from './database.js'
import { startApp } from './testkit.js'

function count(db, table) {
  return db.prepare('SELECT COUNT(*) AS total FROM ' + table).get().total
}

function eventCount(db, table, eventId) {
  return db.prepare('SELECT COUNT(*) AS total FROM ' + table + ' WHERE event_id = ?').get(eventId).total
}

test('database path follows EXPO_DB with a local fallback', () => {
  assert.equal(databasePath({ EXPO_DB: 'custom.sqlite' }, false), 'custom.sqlite')
  assert.equal(databasePath({}, false), resolve('data', 'expo.sqlite'))
  assert.equal(databasePath({}, true), resolve('data', 'demo-en.sqlite'))
  assert.equal(databasePath({ EXPO_DB: '' }, false), resolve('data', 'expo.sqlite'))
})

test('seedDemo creates two isolated demo workspaces and is idempotent', async t => {
  const { db, client } = await startApp(t, { demo: true })

  const profiles = db.prepare('SELECT profile FROM demo_events ORDER BY profile').all().map(row => row.profile)
  assert.deepEqual(profiles, ['jgtc49', 'uiod25'])
  assert.equal(count(db, 'demo_events'), 2)
  assert.equal(count(db, 'demo_organizers'), 2)
  const events = db.prepare(`
    SELECT e.id, e.org_id FROM demo_events d JOIN events e ON e.id = d.event_id ORDER BY d.profile
  `).all()
  assert.equal(events.length, 2)
  assert.notEqual(events[0].org_id, events[1].org_id)
  for (const event of events) {
    const booths = db.prepare('SELECT slot, zone FROM booths WHERE event_id = ? ORDER BY slot').all(event.id)
    assert.deepEqual(booths.map(booth => booth.slot), [1, 2, 3, 4, 5, 6])
    for (const zone of zones) assert.ok(booths.some(booth => booth.zone === zone))
  }

  const tables = ['organizations', 'organizers', 'events', 'booths', 'visitors', 'checkins']
  const before = tables.map(table => count(db, table))
  seedDemo(db)
  assert.deepEqual(tables.map(table => count(db, table)), before)

  const a = client()
  const b = client()
  const sessionA = (await a('/session/demo', { body: { slot: 1 } })).organizer
  const sessionB = (await b('/session/demo', { body: { slot: 2 } })).organizer
  assert.notEqual(sessionA.org_id, sessionB.org_id)
  const listA = (await a('/events')).events
  const listB = (await b('/events')).events
  assert.equal(listA.length, 1)
  assert.equal(listB.length, 1)
  assert.equal(listA[0].org_id, sessionA.org_id)
  assert.equal(listB[0].org_id, sessionB.org_id)
  assert.notEqual(listA[0].id, listB[0].id)
  await a('/events/' + listB[0].id + '/analytics', { status: 404 })
  await a('/events/' + listB[0].id + '/report.csv', { status: 404 })
  await a('/events/' + listB[0].id + '/booths', { status: 404 })
  const analyticsA = await a('/events/' + listA[0].id + '/analytics')
  assert.equal(analyticsA.checkins, eventCount(db, 'checkins', listA[0].id))
  assert.ok(analyticsA.visitors > 0)
})

test('seed CLI writes to EXPO_DB and data survives reopening', () => {
  const dir = mkdtempSync(join(tmpdir(), 'expo-passport-'))
  const file = join(dir, 'nested', 'expo.sqlite')
  const seedScript = resolve(import.meta.dirname, 'seed.js')
  const runSeed = () => execFileSync(process.execPath, [seedScript], {
    cwd: resolve(import.meta.dirname, '..'),
    env: { ...process.env, EXPO_DB: file },
    encoding: 'utf8',
  })
  let db
  try {
    const output = runSeed()
    assert.match(output, /Demo data ready/)
    assert.ok(existsSync(file))
    db = openDatabase(file)
    const tables = ['organizations', 'organizers', 'events', 'booths', 'visitors', 'checkins']
    const before = tables.map(table => count(db, table))
    assert.equal(count(db, 'demo_events'), 2)
    const visitorId = db.prepare('SELECT id FROM visitors LIMIT 1').get().id
    db.prepare('INSERT INTO rewards (visitor_id, redeemed_at) VALUES (?, ?)').run(visitorId, Date.now())
    db.close()
    db = null

    runSeed()
    db = openDatabase(file)
    assert.deepEqual(tables.map(table => count(db, table)), before)
    assert.equal(count(db, 'demo_events'), 2)
    assert.equal(count(db, 'rewards'), 1)
  } finally {
    db?.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
