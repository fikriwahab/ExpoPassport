import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { test } from 'node:test'
import { createApp } from './app.js'
import { jakartaDate, openDatabase, zones } from './database.js'

test('check-ins, rewards, heatmap and export stay in their workspace', async t => {
  const db = openDatabase(':memory:')
  const server = createApp(db).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    db.close()
  })
  const base = 'http://127.0.0.1:' + server.address().port + '/api'

  function client() {
    const cookies = new Map()
    return async (path, { body, status = 200, method } = {}) => {
      const response = await fetch(base + path, {
        method: method ?? (body ? 'POST' : 'GET'),
        headers: { 'Content-Type': 'application/json', Cookie: [...cookies.values()].join('; ') },
        body: body ? JSON.stringify(body) : undefined,
      })
      assert.equal(response.status, status, path)
      for (const cookie of response.headers.getSetCookie()) {
        const pair = cookie.split(';', 1)[0]
        cookies.set(pair.split('=')[0], pair)
      }
      return response.headers.get('Content-Type')?.startsWith('application/json') ? response.json() : response.text()
    }
  }

  const workspace = (person, email) => ({ name: person, organization: person + ' Studio', email, password: 'local-integration-test-password' })
  const staff = client()
  const otherStaff = client()
  const visitor = client()
  await staff('/session/register', { body: workspace('Alex', 'alex@example.test'), status: 201 })
  await otherStaff('/session/register', { body: workspace('Sam', 'sam@example.test'), status: 201 })
  const eventInfo = name => ({ name, venue: 'City Hall', event_date: jakartaDate() })
  const { event } = await staff('/events', { body: eventInfo('Design Week'), status: 201 })
  const { event: other } = await otherStaff('/events', { body: eventInfo('Fieldwork Expo'), status: 201 })
  const orgEvents = await otherStaff('/events')
  assert.deepEqual(orgEvents.events.map(row => row.id), [other.id])
  const adminPath = '/events/' + event.id
  const publicPath = '/public/' + event.slug
  await otherStaff(adminPath + '/analytics', { status: 404 })
  await otherStaff(adminPath + '/report.csv', { status: 404 })
  await otherStaff(adminPath + '/booths', { body: { name: 'Other booth', slot: 1, zone: zones[0] }, status: 404 })

  const booths = []
  for (const [index, zone] of zones.entries()) {
    const { booth } = await staff(adminPath + '/booths', {
      body: { slot: index + 1, name: zone === 'Showcase' ? '=Safe title' : zone + ' booth', zone },
      status: 201,
    })
    booths.push(booth)
  }
  const { booth: otherBooth } = await otherStaff('/events/' + other.id + '/booths', {
    body: { slot: 1, name: 'Other booth', zone: zones[0] },
    status: 201,
  })
  const anonymous = await visitor(publicPath)
  assert.equal(anonymous.visitor, null)
  assert.ok(anonymous.booths.every(booth => !('stamp_token' in booth)))
  await visitor(publicPath + '/join', { body: { name: 'Visitor' }, status: 201 })
  await visitor(publicPath + '/scan', { body: { stamp: otherBooth.stamp_token }, status: 404 })
  const scan = booth => visitor(publicPath + '/scan', { body: { stamp: booth.stamp_token } })
  const duplicates = await Promise.all([scan(booths[0]), scan(booths[0])])
  assert.equal(duplicates.filter(result => result.added).length, 1)
  assert.ok(duplicates.every(result => result.stamps.length === 1))
  await scan(booths[1])
  const result = await scan(booths[2])
  assert.equal(result.completed, true)
  assert.equal(result.stamps.length, 3)
  await otherStaff('/events/' + other.id + '/redeem', { body: { code: result.reward.code }, status: 404 })
  assert.equal((await staff(adminPath + '/redeem', { body: { code: result.reward.code } })).redeemed, true)
  assert.equal((await staff(adminPath + '/redeem', { body: { code: result.reward.code } })).redeemed, false)
  const analytics = await staff(adminPath + '/analytics?interval=15')
  assert.equal(analytics.interval, 15)
  assert.equal(analytics.visitors, 1)
  assert.equal(analytics.checkins, 3)
  assert.equal(analytics.calendar[jakartaDate()], 3)
  assert.equal(analytics.completed, 1)
  assert.equal(analytics.redeems, 1)
  assert.equal(analytics.routes.length, 2)
  assert.equal(analytics.booths.flatMap(booth => booth.heat).reduce((total, value) => total + value, 0), 3)
  const csv = await staff(adminPath + '/report.csv')
  assert.ok(csv.includes("\"'=Safe title\""))
  assert.ok(!csv.includes('Other booth'))
  await staff(adminPath, { body: { open: false }, method: 'PATCH' })
  await visitor(publicPath + '/scan', { body: { stamp: booths[0].stamp_token }, status: 409 })
})
