import express from 'express'
import { digest, hashPassword, jakartaDate, seedDemo, token, transaction, verifyPassword, zones } from './database.js'
import { getAnalytics } from './analytics.js'

const staffCookie = 'expo_staff'
const passportCookie = slug => 'expo_pass_' + slug
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const datePattern = /^\d{4}-\d{2}-\d{2}$/
const tokenPattern = /^[\w-]{32}$/
const cookieValue = (req, name) => req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(name + '='))?.slice(name.length + 1)

function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}

function field(body, key, max, label, required = true) {
  const value = typeof body?.[key] === 'string' ? body[key].trim() : ''
  if ((required && !value) || value.length > max) fail(400, label + ' must be valid and no longer than ' + max + ' characters.')
  return value
}

function validateDate(date) {
  const parsed = Date.parse(date + 'T00:00:00Z')
  if (!datePattern.test(date) || !Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== date) {
    fail(400, 'Invalid date.')
  }
  return date
}

function csvCell(value) {
  const text = String(value)
  const escaped = /^\s*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text
  return '"' + escaped.replaceAll('"', '""') + '"'
}

export function createApp(db, { demo = false, secure = false } = {}) {
  if (demo) seedDemo(db)
  const app = express()
  const api = express.Router()
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure, path: '/' }
  app.disable('x-powered-by')
  app.use('/api', api)
  api.use(express.json({ limit: '16kb' }))
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (['POST', 'PATCH'].includes(req.method) && !req.is('application/json')) {
      fail(415, 'Send the request as JSON.')
    }
    next()
  })

  const organizerSelect = `
    SELECT o.id, o.name, o.org_id, g.name AS organization, d.slot IS NOT NULL AS is_demo
    FROM organizers o JOIN organizations g ON g.id = o.org_id
    LEFT JOIN demo_organizers d ON d.organizer_id = o.id
  `
  function startSession(organizerId, res) {
    const value = token()
    const maxAge = 7 * 24 * 60 * 60 * 1000
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(value), organizerId, Date.now() + maxAge)
    res.cookie(staffCookie, value, { ...cookieOptions, maxAge })
    return db.prepare(organizerSelect + ' WHERE o.id = ?').get(organizerId)
  }

  function organizer(req) {
    const value = cookieValue(req, staffCookie)
    if (!value || !tokenPattern.test(value)) return null
    return db.prepare(organizerSelect + ' JOIN sessions s ON s.organizer_id = o.id WHERE s.token_hash = ? AND s.expires_at > ?')
      .get(digest(value), Date.now()) ?? null
  }

  function staff(req, _res, next) {
    req.staff = organizer(req)
    if (!req.staff) fail(401, 'Sign in to manage events.')
    next()
  }

  function ownEvent(req, _res, next) {
    req.event = db.prepare('SELECT * FROM events WHERE id = ? AND org_id = ?').get(req.params.id, req.staff.org_id)
    if (!req.event) fail(404, 'Event not found.')
    next()
  }

  function publicEvent(req, _res, next) {
    req.event = db.prepare('SELECT id, slug, name, venue, event_date, open, profile FROM events LEFT JOIN demo_events ON event_id = id WHERE slug = ?').get(req.params.slug)
    if (!req.event) fail(404, 'Event not found.')
    const value = cookieValue(req, passportCookie(req.event.slug))
    req.visitor = value && tokenPattern.test(value)
      ? db.prepare('SELECT id, name, token_hash FROM visitors WHERE event_id = ? AND token_hash = ?').get(req.event.id, digest(value))
      : null
    next()
  }

  function publicPassport(req) {
    const booths = db.prepare('SELECT id, slot, name, zone, detail FROM booths WHERE event_id = ? ORDER BY slot').all(req.event.id)
    if (!req.visitor) return { event: req.event, booths, visitor: null, stamps: [], completed: false }
    const stamps = db.prepare('SELECT booth_id, scanned_at FROM checkins WHERE event_id = ? AND visitor_id = ? ORDER BY scanned_at, id')
      .all(req.event.id, req.visitor.id)
    const stamped = new Set(stamps.map(stamp => stamp.booth_id))
    const collected = new Set(booths.filter(booth => stamped.has(booth.id)).map(booth => booth.zone))
    const completed = collected.size === zones.length
    const redeemed = db.prepare('SELECT redeemed_at FROM rewards WHERE visitor_id = ?').get(req.visitor.id)
    return {
      event: req.event, booths, stamps, completed,
      visitor: { name: req.visitor.name },
      reward: completed ? { code: req.visitor.token_hash.slice(0, 10).toUpperCase(), redeemed: redeemed?.redeemed_at ?? null } : null,
    }
  }

  api.get('/session', (req, res) => res.json({ organizer: organizer(req), demo }))
  api.post('/session/demo', (req, res) => {
    if (!demo) fail(404, 'Demo workspaces are unavailable.')
    const account = db.prepare('SELECT organizer_id FROM demo_organizers WHERE slot = ?').get(req.body?.slot === 2 ? 2 : 1)
    res.json({ organizer: startSession(account.organizer_id, res) })
  })
  api.post('/session/register', (req, res) => {
    const name = field(req.body, 'name', 60, 'Name')
    const organization = field(req.body, 'organization', 70, 'Organization')
    const email = field(req.body, 'email', 160, 'Email').toLowerCase()
    const password = req.body?.password
    if (!emailPattern.test(email)) fail(400, 'Enter a valid email address.')
    if (typeof password !== 'string' || password.length < 10 || password.length > 120) fail(400, 'Password must be 10–120 characters.')
    const passwordHash = hashPassword(password)
    const id = transaction(db, () => {
      if (db.prepare('SELECT 1 FROM organizers WHERE email = ?').get(email)) fail(409, 'This email is already registered.')
      const org = db.prepare('INSERT INTO organizations (name) VALUES (?)').run(organization).lastInsertRowid
      return db.prepare('INSERT INTO organizers (org_id, name, email, password) VALUES (?, ?, ?, ?)')
        .run(org, name, email, passwordHash).lastInsertRowid
    })
    res.status(201).json({ organizer: startSession(id, res) })
  })
  api.post('/session/login', (req, res) => {
    const email = field(req.body, 'email', 160, 'Email').toLowerCase()
    const password = req.body?.password
    const user = db.prepare('SELECT id, password FROM organizers WHERE email = ?').get(email)
    if (!user || typeof password !== 'string' || password.length > 120 || !verifyPassword(password, user.password)) {
      fail(401, 'Incorrect email or password.')
    }
    res.json({ organizer: startSession(user.id, res) })
  })
  api.post('/session/logout', (req, res) => {
    const value = cookieValue(req, staffCookie)
    if (value && tokenPattern.test(value)) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digest(value))
    res.clearCookie(staffCookie, cookieOptions).json({ organizer: null })
  })

  api.get('/events', staff, (req, res) => {
    res.json({ events: db.prepare('SELECT events.*, profile FROM events LEFT JOIN demo_events ON event_id = id WHERE org_id = ? ORDER BY profile IS NOT NULL DESC, event_date DESC, id DESC').all(req.staff.org_id) })
  })
  api.post('/events', staff, (req, res) => {
    const name = field(req.body, 'name', 75, 'Event name')
    const venue = field(req.body, 'venue', 85, 'Venue')
    const date = validateDate(field(req.body, 'event_date', 10, 'Date'))
    const inserted = db.prepare('INSERT INTO events (org_id, slug, name, venue, event_date) VALUES (?, ?, ?, ?, ?)')
      .run(req.staff.org_id, token(), name, venue, date)
    res.status(201).json({ event: db.prepare('SELECT * FROM events WHERE id = ?').get(inserted.lastInsertRowid) })
  })
  api.patch('/events/:id', staff, ownEvent, (req, res) => {
    if (typeof req.body?.open !== 'boolean') fail(400, 'Invalid event status.')
    db.prepare('UPDATE events SET open = ? WHERE id = ?').run(Number(req.body.open), req.event.id)
    res.json({ event: { ...req.event, open: Number(req.body.open) } })
  })
  api.get('/events/:id/booths', staff, ownEvent, (req, res) => {
    res.json({ booths: db.prepare('SELECT * FROM booths WHERE event_id = ? ORDER BY slot').all(req.event.id) })
  })
  api.post('/events/:id/booths', staff, ownEvent, (req, res) => {
    const name = field(req.body, 'name', 45, 'Booth name')
    const detail = field(req.body, 'detail', 200, 'Description', false)
    const zone = req.body?.zone
    const slot = req.body?.slot
    if (!zones.includes(zone) || !Number.isInteger(slot) || slot < 1 || slot > 6) fail(400, 'Invalid zone or booth position.')
    const booth = transaction(db, () => {
      if (db.prepare('SELECT 1 FROM booths WHERE event_id = ? AND slot = ?').get(req.event.id, slot)) fail(409, 'That booth position is already in use.')
      const row = db.prepare('INSERT INTO booths (event_id, slot, name, zone, detail, stamp_token) VALUES (?, ?, ?, ?, ?, ?)')
        .run(req.event.id, slot, name, zone, detail, token())
      return db.prepare('SELECT * FROM booths WHERE id = ?').get(row.lastInsertRowid)
    })
    res.status(201).json({ booth })
  })
  api.get('/events/:id/analytics', staff, ownEvent, (req, res) => {
    const date = validateDate(req.query.date ?? req.event.event_date)
    res.json(getAnalytics(db, req.event, date, req.query.interval === '15' ? 15 : 60))
  })
  api.get('/events/:id/report.csv', staff, ownEvent, (req, res) => {
    const data = getAnalytics(db, req.event, req.event.event_date, 60)
    const rows = [['Booth', 'Zone', 'Unique visitors'], ...data.booths.map(booth => [booth.name, booth.zone, booth.total])]
    res.set('Content-Disposition', 'attachment; filename="expo-booth-report.csv"')
    res.type('csv').send('\ufeff' + rows.map(row => row.map(csvCell).join(',')).join('\r\n'))
  })
  api.post('/events/:id/redeem', staff, ownEvent, (req, res) => {
    const code = field(req.body, 'code', 10, 'Reward code').toLowerCase()
    if (!/^[a-f0-9]{10}$/.test(code)) fail(400, 'Invalid reward code.')
    const visitor = db.prepare('SELECT id FROM visitors WHERE event_id = ? AND substr(token_hash, 1, 10) = ?').get(req.event.id, code)
    if (!visitor) fail(404, 'Reward code not found.')
    const qualification = db.prepare(`
      SELECT COUNT(DISTINCT b.zone) AS total FROM checkins c
      JOIN booths b ON b.id = c.booth_id WHERE c.event_id = ? AND c.visitor_id = ?
    `).get(req.event.id, visitor.id)
    if (qualification.total !== zones.length) fail(409, 'The visitor has not completed the mission.')
    const result = db.prepare('INSERT INTO rewards VALUES (?, ?) ON CONFLICT(visitor_id) DO NOTHING').run(visitor.id, Date.now())
    res.json({ redeemed: result.changes === 1 })
  })

  api.get('/public/:slug', publicEvent, (req, res) => res.json(publicPassport(req)))
  api.post('/public/:slug/join', publicEvent, (req, res) => {
    if (req.visitor) return res.json(publicPassport(req))
    if (!req.event.open) fail(409, 'Check-in is closed.')
    const name = field(req.body, 'name', 55, 'Name')
    const value = token()
    const hash = digest(value)
    const inserted = db.prepare('INSERT INTO visitors (event_id, name, token_hash, joined_at) VALUES (?, ?, ?, ?)')
      .run(req.event.id, name, hash, Date.now())
    req.visitor = { name, id: inserted.lastInsertRowid, token_hash: hash }
    res.cookie(passportCookie(req.event.slug), value, { ...cookieOptions, maxAge: 30 * 24 * 60 * 60 * 1000 })
    res.status(201).json(publicPassport(req))
  })
  api.post('/public/:slug/scan', publicEvent, (req, res) => {
    if (!req.visitor) fail(401, 'Open a passport to collect a stamp.')
    if (!req.event.open) fail(409, 'Check-in is closed.')
    const stamp = field(req.body, 'stamp', 32, 'Booth code')
    const booth = db.prepare('SELECT id, name FROM booths WHERE stamp_token = ? AND event_id = ?').get(stamp, req.event.id)
    if (!booth) fail(404, 'This booth code is invalid for the event.')
    const result = db.prepare(`
      INSERT INTO checkins (event_id, visitor_id, booth_id, scanned_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(visitor_id, booth_id) DO NOTHING
    `).run(req.event.id, req.visitor.id, booth.id, Date.now())
    res.json({ ...publicPassport(req), scanned: booth, added: result.changes === 1 })
  })
  api.use((_req, res) => res.status(404).json({ error: 'Page not found.' }))
  api.use((error, _req, res, _next) => {
    const status = Number.isInteger(error.status) && error.status < 500 ? error.status : 500
    if (status === 500) console.error(error)
    res.status(status).json({ error: status === 500 ? 'The server encountered an error.' : error.type === 'entity.parse.failed' ? 'Invalid JSON.' : error.message })
  })
  return app
}
