import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { createApp } from './app.js'
import { openDatabase } from './database.js'

export async function startApp(t, { demo = false, db = openDatabase(':memory:') } = {}) {
  const app = createApp(db, { demo })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    db.close()
  })
  const base = 'http://127.0.0.1:' + server.address().port + '/api'
  return { db, client: () => makeClient(base) }
}

export function makeClient(base) {
  const cookies = new Map()
  return async function request(path, { body, status = 200, method } = {}) {
    const verb = method ?? (body === undefined ? 'GET' : 'POST')
    const response = await fetch(base + path, {
      method: verb,
      headers: {
        'Content-Type': 'application/json',
        ...(cookies.size ? { Cookie: [...cookies.values()].join('; ') } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    assert.equal(response.status, status, verb + ' ' + path + ': ' + text)
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(';', 1)[0]
      cookies.set(pair.split('=')[0], pair)
    }
    return response.headers.get('Content-Type')?.startsWith('application/json') ? JSON.parse(text) : text
  }
}
