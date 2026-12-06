import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

export const zones = ['Showcase', 'Workshop', 'Demo']
export const token = () => randomBytes(24).toString('base64url')
export const digest = value => createHash('sha256').update(value).digest('hex')

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  return salt + ':' + scryptSync(password, salt, 64).toString('hex')
}

export function verifyPassword(password, hash) {
  const [salt, key] = hash.split(':')
  return timingSafeEqual(Buffer.from(key, 'hex'), scryptSync(password, salt, 64))
}

export function jakartaDate(ms = Date.now()) {
  return new Date(ms + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

export function databasePath(env = process.env, demo = false) {
  return env.EXPO_DB || resolve('data', demo ? 'demo-en.sqlite' : 'expo.sqlite')
}

export function openDatabase(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS organizations (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS organizers (
      id INTEGER PRIMARY KEY,
      org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      organizer_id INTEGER NOT NULL REFERENCES organizers(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY,
      org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      venue TEXT NOT NULL,
      event_date TEXT NOT NULL,
      open INTEGER NOT NULL DEFAULT 1 CHECK (open IN (0, 1))
    );
    CREATE TABLE IF NOT EXISTS booths (
      id INTEGER PRIMARY KEY,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      slot INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 6),
      name TEXT NOT NULL,
      zone TEXT NOT NULL CHECK (zone IN ('Showcase', 'Workshop', 'Demo')),
      detail TEXT NOT NULL DEFAULT '',
      stamp_token TEXT NOT NULL UNIQUE,
      UNIQUE (event_id, slot),
      UNIQUE (event_id, id)
    );
    CREATE TABLE IF NOT EXISTS visitors (
      id INTEGER PRIMARY KEY,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      joined_at INTEGER NOT NULL,
      UNIQUE (event_id, id)
    );
    CREATE TABLE IF NOT EXISTS checkins (
      id INTEGER PRIMARY KEY,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      visitor_id INTEGER NOT NULL,
      booth_id INTEGER NOT NULL,
      scanned_at INTEGER NOT NULL,
      FOREIGN KEY (event_id, visitor_id) REFERENCES visitors(event_id, id) ON DELETE CASCADE,
      FOREIGN KEY (event_id, booth_id) REFERENCES booths(event_id, id) ON DELETE CASCADE,
      UNIQUE (visitor_id, booth_id)
    );
    CREATE INDEX IF NOT EXISTS checkins_scanned ON checkins(event_id, scanned_at);
    CREATE INDEX IF NOT EXISTS events_organization ON events(org_id);
    CREATE TABLE IF NOT EXISTS rewards (
      visitor_id INTEGER PRIMARY KEY REFERENCES visitors(id) ON DELETE CASCADE,
      redeemed_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS demo_organizers (
      slot INTEGER PRIMARY KEY,
      organizer_id INTEGER NOT NULL UNIQUE REFERENCES organizers(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS demo_events (
      profile TEXT PRIMARY KEY,
      event_id INTEGER NOT NULL UNIQUE REFERENCES events(id) ON DELETE CASCADE
    );
  `)
  return db
}

export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

const demoEvents = [
  {
    profile: 'jgtc49',
    organizer: 'Campus Festival Studio',
    previousOrganizer: 'Northline Studio',
    person: 'Alex',
    title: 'Jazz Goes to Campus',
    date: '2026-11-08',
    venue: 'FEB UI Campus Grounds, Depok',
    booths: ['Record Exchange', 'Rhythm Workshop', 'Listening Room', 'Poster Archive', 'Brass Workshop', 'Soundcheck'],
  },
  {
    profile: 'uiod25',
    organizer: 'Campus Open House',
    previousOrganizer: 'Fieldwork Collective',
    person: 'Sam',
    title: 'UI Open Days',
    date: '2025-05-03',
    venue: 'Balairung & Balai Sidang UI, Depok',
    booths: ['Nursing Studies', 'Design Workshop', 'Engineering Lab', 'Student Societies', 'Campus Studio', 'Science Lab'],
  },
]

export function seedDemo(db) {
  transaction(db, () => {
    const newOrg = db.prepare('INSERT INTO organizations (name) VALUES (?)')
    const newOrganizer = db.prepare('INSERT INTO organizers (org_id, name, email, password) VALUES (?, ?, ?, ?)')
    const markDemo = db.prepare('INSERT INTO demo_organizers VALUES (?, ?)')
    const newEvent = db.prepare('INSERT INTO events (org_id, slug, name, venue, event_date) VALUES (?, ?, ?, ?, ?)')
    const newBooth = db.prepare('INSERT INTO booths (event_id, slot, name, zone, detail, stamp_token) VALUES (?, ?, ?, ?, ?, ?)')
    const newVisitor = db.prepare('INSERT INTO visitors (event_id, name, token_hash, joined_at) VALUES (?, ?, ?, ?)')
    const newCheckin = db.prepare('INSERT INTO checkins (event_id, visitor_id, booth_id, scanned_at) VALUES (?, ?, ?, ?)')
    for (const [index, sample] of demoEvents.entries()) {
      if (db.prepare('SELECT 1 FROM demo_events WHERE profile = ?').get(sample.profile)) continue
      const existing = db.prepare('SELECT org_id FROM organizers JOIN demo_organizers ON organizers.id = organizer_id WHERE slot = ?').get(index + 1)
      const org = existing?.org_id ?? newOrg.run(sample.organizer).lastInsertRowid
      if (existing) {
        db.prepare('UPDATE organizations SET name = ? WHERE id = ? AND name = ?').run(sample.organizer, org, sample.previousOrganizer)
      } else {
        const staff = newOrganizer.run(org, sample.person, 'sample-' + token() + '@demo.invalid', hashPassword(token())).lastInsertRowid
        markDemo.run(index + 1, staff)
      }
      const opening = Date.parse(sample.date + 'T08:00:00+07:00')
      const event = newEvent.run(org, token(), sample.title, sample.venue, sample.date).lastInsertRowid
      db.prepare('INSERT INTO demo_events (profile, event_id) VALUES (?, ?)').run(sample.profile, event)
      const booths = sample.booths.map((name, i) =>
        newBooth.run(event, i + 1, name, zones[i % 3], '', token()).lastInsertRowid)
      for (let i = 0; i < 144 - index * 49; i++) {
        const dayOffset = sample.profile === 'uiod25' ? i % 2 : 0
        const arrival = opening + dayOffset * 86_400_000 + (((i * 71) % 578) * 60_000)
        const visitor = newVisitor.run(event, 'Demo visitor ' + (i + 1), digest(token()), arrival).lastInsertRowid
        const boothsVisited = i % 12 < 2 ? 0 : 1 + ((i * 7) % 5)
        const boothOrder = i % 7 < 3 ? [2, 0, 4, 3, 5, 1] : [0, 1, 2, 3, 4, 5]
        for (let step = 0; step < boothsVisited; step++) {
          const nextBooth = boothOrder[(i + step) % boothOrder.length]
          newCheckin.run(event, visitor, booths[nextBooth], arrival + (step * 16 + 6) * 60_000)
        }
      }
    }
  })
}
