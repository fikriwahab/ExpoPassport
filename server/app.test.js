import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { jakartaDate, zones } from './database.js'
import { startApp } from './testkit.js'

const workspace = (name, email) => ({ name, organization: name + ' Studio', email, password: 'backend-test-password' })

async function register(client, name, email) {
  return (await client('/session/register', { body: workspace(name, email), status: 201 })).organizer
}

async function createEvent(client, name, date = jakartaDate()) {
  return (await client('/events', { body: { name, venue: 'City Hall', event_date: date }, status: 201 })).event
}

async function createBooth(client, eventId, values) {
  return (await client('/events/' + eventId + '/booths', { body: values, status: 201 })).booth
}

test('organizer sessions isolate events, booths, analytics, reports and rewards', async t => {
  const { client } = await startApp(t)
  const a = client()
  const b = client()
  const ownerA = await register(a, 'Alex', 'alex@example.test')
  const ownerB = await register(b, 'Sam', 'sam@example.test')
  const eventA = await createEvent(a, 'Design Week')
  const eventB = await createEvent(b, 'Fieldwork Expo')

  const spoofed = (await a('/events', {
    body: { name: 'Spoofed owner', venue: 'City Hall', event_date: jakartaDate(), org_id: ownerB.org_id },
    status: 201,
  })).event
  assert.equal(spoofed.org_id, ownerA.org_id)
  assert.deepEqual((await a('/events')).events.map(event => event.id).sort((x, y) => x - y), [eventA.id, spoofed.id].sort((x, y) => x - y))
  assert.deepEqual((await b('/events')).events.map(event => event.id), [eventB.id])

  await b('/events/' + eventA.id + '/booths', { status: 404 })
  await b('/events/' + eventA.id + '/analytics', { status: 404 })
  await b('/events/' + eventA.id + '/report.csv', { status: 404 })
  await b('/events/' + eventA.id, { method: 'PATCH', body: { open: false }, status: 404 })
  await b('/events/' + eventA.id + '/booths', { body: { name: 'Intruder', slot: 1, zone: zones[0] }, status: 404 })
  await b('/events/' + eventA.id + '/redeem', { body: { code: '0123456789' }, status: 404 })

  const boothA = await createBooth(a, eventA.id, { name: '=Safe title', slot: 1, zone: zones[0] })
  await createBooth(b, eventB.id, { name: 'Other booth', slot: 1, zone: zones[0] })
  assert.deepEqual((await a('/events/' + eventA.id + '/booths')).booths.map(booth => booth.id), [boothA.id])
  const analytics = await a('/events/' + eventA.id + '/analytics')
  assert.ok(analytics.booths.every(booth => booth.id === boothA.id))
  assert.ok(!JSON.stringify(analytics).includes('Other booth'))
  const csv = await a('/events/' + eventA.id + '/report.csv')
  assert.ok(csv.includes("\"'=Safe title\""))
  assert.ok(!csv.includes('Other booth'))
  await client()('/events', { status: 401 })
})

test('booth creation enforces unique slots 1-6 and valid zones', async t => {
  const { client } = await startApp(t)
  const staff = client()
  await register(staff, 'Alex', 'alex@example.test')
  const event = await createEvent(staff, 'Slots')
  const path = '/events/' + event.id + '/booths'

  await staff(path, { body: { name: 'First', slot: 1, zone: 'Showcase' }, status: 201 })
  await staff(path, { body: { name: 'Duplicate', slot: 1, zone: 'Workshop' }, status: 409 })
  for (const slot of [0, 7, 1.5, '2']) {
    await staff(path, { body: { name: 'Invalid slot', slot, zone: 'Demo' }, status: 400 })
  }
  await staff(path, { body: { name: 'Invalid zone', slot: 2, zone: 'Stage' }, status: 400 })
  await staff(path, { body: { name: '', slot: 2, zone: 'Demo' }, status: 400 })
  for (const [slot, zone] of [[2, 'Workshop'], [3, 'Demo'], [4, 'Showcase'], [5, 'Workshop'], [6, 'Demo']]) {
    await staff(path, { body: { name: zone + ' ' + slot, slot, zone }, status: 201 })
  }
  const { booths } = await staff(path)
  assert.deepEqual(booths.map(booth => booth.slot), [1, 2, 3, 4, 5, 6])
  assert.deepEqual(booths.map(booth => booth.zone), ['Showcase', 'Workshop', 'Demo', 'Showcase', 'Workshop', 'Demo'])

  const other = client()
  await register(other, 'Sam', 'sam@example.test')
  const otherEvent = await createEvent(other, 'Other slots')
  await other('/events/' + otherEvent.id + '/booths', { body: { name: 'First', slot: 1, zone: 'Showcase' }, status: 201 })
})

test('booth check-ins are idempotent and reject invalid, cross-event or closed scans', async t => {
  const { client } = await startApp(t)
  const a = client()
  const b = client()
  await register(a, 'Alex', 'alex@example.test')
  await register(b, 'Sam', 'sam@example.test')
  const eventA = await createEvent(a, 'Open Expo')
  const eventB = await createEvent(b, 'Other Expo')
  const boothA = await createBooth(a, eventA.id, { name: 'Showcase booth', slot: 1, zone: 'Showcase' })
  const boothA2 = await createBooth(a, eventA.id, { name: 'Workshop booth', slot: 2, zone: 'Workshop' })
  const boothB = await createBooth(b, eventB.id, { name: 'Other booth', slot: 1, zone: 'Showcase' })
  const visitor = client()
  const path = '/public/' + eventA.slug

  const anonymous = await visitor(path)
  assert.equal(anonymous.visitor, null)
  assert.ok(anonymous.booths.every(booth => !('stamp_token' in booth)))
  await visitor(path + '/scan', { body: { stamp: boothA.stamp_token }, status: 401 })
  await visitor(path + '/join', { body: { name: 'Visitor' }, status: 201 })
  assert.equal((await visitor('/public/' + eventB.slug)).visitor, null)
  await visitor(path + '/scan', { body: {}, status: 400 })
  await visitor(path + '/scan', { body: { stamp: 'x'.repeat(32) }, status: 404 })
  await visitor(path + '/scan', { body: { stamp: boothB.stamp_token }, status: 404 })

  const first = await visitor(path + '/scan', { body: { stamp: boothA.stamp_token } })
  assert.equal(first.added, true)
  assert.equal(first.stamps.length, 1)
  const repeat = await visitor(path + '/scan', { body: { stamp: boothA.stamp_token } })
  assert.equal(repeat.added, false)
  assert.equal(repeat.stamps.length, 1)
  assert.equal((await a('/events/' + eventA.id + '/analytics')).checkins, 1)

  const duplicates = await Promise.all([
    visitor(path + '/scan', { body: { stamp: boothA2.stamp_token } }),
    visitor(path + '/scan', { body: { stamp: boothA2.stamp_token } }),
  ])
  assert.equal(duplicates.filter(result => result.added).length, 1)
  assert.ok(duplicates.every(result => result.stamps.length === 2))

  await a('/events/' + eventA.id, { method: 'PATCH', body: { open: false } })
  await visitor(path + '/scan', { body: { stamp: boothA2.stamp_token }, status: 409 })
  const late = client()
  await late(path + '/join', { body: { name: 'Late visitor' }, status: 409 })
  assert.equal((await visitor(path)).visitor.name, 'Visitor')
})

test('rewards unlock after three distinct zones and redeem only once', async t => {
  const { db, client } = await startApp(t)
  const staff = client()
  await register(staff, 'Alex', 'alex@example.test')
  const event = await createEvent(staff, 'Reward Expo')
  const showcase1 = await createBooth(staff, event.id, { name: 'Showcase One', slot: 1, zone: 'Showcase' })
  const showcase2 = await createBooth(staff, event.id, { name: 'Showcase Two', slot: 2, zone: 'Showcase' })
  const workshop = await createBooth(staff, event.id, { name: 'Workshop One', slot: 3, zone: 'Workshop' })
  const demo = await createBooth(staff, event.id, { name: 'Demo One', slot: 4, zone: 'Demo' })

  const visitor = client()
  const path = '/public/' + event.slug
  await visitor(path + '/join', { body: { name: 'Visitor' }, status: 201 })
  const stamp = booth => visitor(path + '/scan', { body: { stamp: booth.stamp_token } })

  let result = await stamp(showcase1)
  assert.equal(result.completed, false)
  assert.equal(result.reward, null)
  result = await stamp(showcase2)
  assert.equal(result.stamps.length, 2)
  assert.equal(result.completed, false)
  assert.equal(result.reward, null)

  const { token_hash: tokenHash } = db.prepare('SELECT token_hash FROM visitors WHERE event_id = ? AND name = ?').get(event.id, 'Visitor')
  const code = tokenHash.slice(0, 10)
  await staff('/events/' + event.id + '/redeem', { body: { code }, status: 409 })

  result = await stamp(workshop)
  assert.equal(result.completed, false)
  assert.equal(result.reward, null)
  await staff('/events/' + event.id + '/redeem', { body: { code }, status: 409 })

  result = await stamp(demo)
  assert.equal(result.completed, true)
  assert.equal(result.stamps.length, 4)
  assert.equal(result.reward.code, code.toUpperCase())
  assert.equal(result.reward.redeemed, null)

  const redeems = await Promise.all([
    staff('/events/' + event.id + '/redeem', { body: { code } }),
    staff('/events/' + event.id + '/redeem', { body: { code } }),
  ])
  assert.equal(redeems.filter(redeem => redeem.redeemed).length, 1)

  const analytics = await staff('/events/' + event.id + '/analytics')
  assert.equal(analytics.visitors, 1)
  assert.equal(analytics.checkins, 4)
  assert.equal(analytics.completed, 1)
  assert.equal(analytics.redeems, 1)
  assert.deepEqual(analytics.booths.map(booth => booth.total), [1, 1, 1, 1])
  assert.notEqual((await visitor(path)).reward.redeemed, null)
})
