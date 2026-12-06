import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { digest } from './database.js'
import { startApp } from './testkit.js'

const workspace = (name, email) => ({ name, organization: name + ' Studio', email, password: 'backend-test-password' })

async function register(client, name, email) {
  return (await client('/session/register', { body: workspace(name, email), status: 201 })).organizer
}

async function createEvent(client, name, date) {
  return (await client('/events', { body: { name, venue: 'City Hall', event_date: date }, status: 201 })).event
}

async function createBooth(client, eventId, values) {
  return (await client('/events/' + eventId + '/booths', { body: values, status: 201 })).booth
}

test('analytics match WIB check-ins exactly across summary, calendar, heatmaps, funnel, routes and CSV', async t => {
  const { db, client } = await startApp(t)
  const staff = client()
  await register(staff, 'Alex', 'alex@example.test')
  const event = await createEvent(staff, 'WIB Expo', '2026-03-15')
  const boothBySlot = new Map()
  for (const [slot, zone] of [[1, 'Showcase'], [2, 'Showcase'], [3, 'Workshop'], [4, 'Workshop'], [5, 'Demo'], [6, 'Demo']]) {
    boothBySlot.set(slot, await createBooth(staff, event.id, { name: zone + ' ' + slot, slot, zone }))
  }

  const newVisitor = db.prepare('INSERT INTO visitors (event_id, name, token_hash, joined_at) VALUES (?, ?, ?, ?)')
  const newCheckin = db.prepare('INSERT INTO checkins (event_id, visitor_id, booth_id, scanned_at) VALUES (?, ?, ?, ?)')
  const at = value => Date.parse(value)
  const visitors = new Map()
  for (const [name, joined] of [
    ['V1', '2026-03-14T16:00:00Z'],
    ['V2', '2026-03-15T00:00:00Z'],
    ['V3', '2026-03-15T00:00:00Z'],
    ['V4', '2026-03-15T00:00:00Z'],
    ['V5', '2026-03-15T00:00:00Z'],
  ]) {
    visitors.set(name, newVisitor.run(event.id, name, digest('wib-' + name), at(joined)).lastInsertRowid)
  }
  for (const [visitor, slot, timestamp] of [
    ['V1', 1, '2026-03-14T16:59:00Z'],
    ['V1', 3, '2026-03-14T17:00:00Z'],
    ['V2', 2, '2026-03-15T00:59:00Z'],
    ['V1', 5, '2026-03-15T01:00:00Z'],
    ['V2', 4, '2026-03-15T01:14:00Z'],
    ['V3', 1, '2026-03-15T02:30:00Z'],
    ['V2', 6, '2026-03-15T16:59:00Z'],
    ['V5', 2, '2026-03-15T17:00:00Z'],
  ]) {
    newCheckin.run(event.id, visitors.get(visitor), boothBySlot.get(slot).id, at(timestamp))
  }
  db.prepare('INSERT INTO rewards (visitor_id, redeemed_at) VALUES (?, ?)').run(visitors.get('V1'), at('2026-03-15T03:00:00Z'))

  const sixty = await staff('/events/' + event.id + '/analytics?date=2026-03-15&interval=60')
  assert.equal(sixty.date, '2026-03-15')
  assert.equal(sixty.interval, 60)
  assert.equal(sixty.visitors, 5)
  assert.equal(sixty.visited, 4)
  assert.equal(sixty.checkins, 8)
  assert.equal(sixty.completed, 2)
  assert.equal(sixty.redeems, 1)
  assert.deepEqual(sixty.calendar, { '2026-03-14': 1, '2026-03-15': 6, '2026-03-16': 1 })
  assert.equal(sixty.slots.length, 24)
  assert.equal(sixty.slots[0], '00:00')
  assert.equal(sixty.slots.at(-1), '23:00')
  const heat60 = { 1: 9, 2: 7, 3: 0, 4: 8, 5: 8, 6: 23 }
  for (const booth of sixty.booths) {
    assert.equal(booth.total, [2, 2, 1, 1, 1, 1][booth.slot - 1])
    assert.equal(booth.heat[heat60[booth.slot]], 1)
    assert.equal(booth.heat.reduce((sum, value) => sum + value, 0), 1)
  }
  assert.deepEqual(sixty.booths.map(booth => booth.total), [2, 2, 1, 1, 1, 1])
  const routes = new Set(sixty.routes.map(route => route.from + ':' + route.to))
  assert.deepEqual(routes, new Set([
    boothBySlot.get(1).id + ':' + boothBySlot.get(3).id,
    boothBySlot.get(3).id + ':' + boothBySlot.get(5).id,
    boothBySlot.get(2).id + ':' + boothBySlot.get(4).id,
    boothBySlot.get(4).id + ':' + boothBySlot.get(6).id,
  ]))
  assert.equal(sixty.routes.length, 4)

  const fifteen = await staff('/events/' + event.id + '/analytics?date=2026-03-15&interval=15')
  assert.equal(fifteen.interval, 15)
  assert.equal(fifteen.slots.length, 96)
  assert.equal(fifteen.slots[0], '00:00')
  assert.equal(fifteen.slots.at(-1), '23:45')
  const heat15 = { 1: 38, 2: 31, 3: 0, 4: 32, 5: 32, 6: 95 }
  for (const booth of fifteen.booths) {
    assert.equal(booth.heat[heat15[booth.slot]], 1)
    assert.equal(booth.heat.reduce((sum, value) => sum + value, 0), 1)
  }
  assert.equal(fifteen.booths.flatMap(booth => booth.heat).reduce((sum, value) => sum + value, 0), 6)

  const defaulted = await staff('/events/' + event.id + '/analytics')
  assert.equal(defaulted.date, '2026-03-15')
  assert.equal(defaulted.interval, 60)
  const unknownInterval = await staff('/events/' + event.id + '/analytics?date=2026-03-15&interval=30')
  assert.equal(unknownInterval.interval, 60)
  await staff('/events/' + event.id + '/analytics?date=2026-02-30', { status: 400 })

  const csv = await staff('/events/' + event.id + '/report.csv')
  const lines = csv.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean)
  assert.deepEqual(lines, [
    '"Booth","Zone","Unique visitors"',
    '"Showcase 1","Showcase","2"',
    '"Showcase 2","Showcase","2"',
    '"Workshop 3","Workshop","1"',
    '"Workshop 4","Workshop","1"',
    '"Demo 5","Demo","1"',
    '"Demo 6","Demo","1"',
  ])
})
