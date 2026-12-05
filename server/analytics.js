import { jakartaDate, zones } from './database.js'

const minutesPerDay = 1440
const timeLabel = minutes => String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0')

export function getAnalytics(db, event, date, interval) {
  const start = Date.parse(date + 'T00:00:00+07:00')
  const before = start + minutesPerDay * 60_000
  const booths = db.prepare('SELECT id, name, slot, zone, detail FROM booths WHERE event_id = ? ORDER BY slot').all(event.id)
  const checkins = db.prepare(`
    SELECT id, visitor_id, booth_id, scanned_at
    FROM checkins
    WHERE event_id = ?
    ORDER BY scanned_at, id
  `).all(event.id)
  const counts = new Map(booths.map(booth => [booth.id, 0]))
  const boothLatest = new Map()
  const routes = new Map()
  const calendar = new Map()
  const visitorZones = new Map()
  const lastBooth = new Map()
  const boothById = new Map(booths.map(booth => [booth.id, booth]))
  const onDate = checkins.filter(checkin => checkin.scanned_at >= start && checkin.scanned_at < before)
  const elapsedMinutes = onDate.map(row => Math.floor((row.scanned_at - start) / 60_000))
  const earliest = elapsedMinutes.reduce((result, minute) => Math.min(result, minute), 480)
  const latest = elapsedMinutes.reduce((result, minute) => Math.max(result, minute), 1079)
  const firstSlot = Math.floor(earliest / interval) * interval
  const slots = Array.from({ length: Math.floor((latest - firstSlot) / interval) + 1 }, (_, index) => timeLabel(firstSlot + index * interval))
  const heat = new Map(booths.map(booth => [booth.id, Array(slots.length).fill(0)]))
  for (const checkin of onDate) {
    const slot = Math.floor(((checkin.scanned_at - start) / 60_000 - firstSlot) / interval)
    heat.get(checkin.booth_id)[slot]++
  }
  for (const checkin of checkins) {
    const day = jakartaDate(checkin.scanned_at)
    calendar.set(day, (calendar.get(day) ?? 0) + 1)
    counts.set(checkin.booth_id, counts.get(checkin.booth_id) + 1)
    boothLatest.set(checkin.booth_id, checkin.scanned_at)
    const visited = visitorZones.get(checkin.visitor_id) ?? new Set()
    visited.add(boothById.get(checkin.booth_id).zone)
    visitorZones.set(checkin.visitor_id, visited)
    const previous = lastBooth.get(checkin.visitor_id)
    if (previous) {
      const key = previous + ':' + checkin.booth_id
      const route = routes.get(key) ?? { from: previous, to: checkin.booth_id, total: 0 }
      route.total++
      routes.set(key, route)
    }
    lastBooth.set(checkin.visitor_id, checkin.booth_id)
  }
  return {
    date,
    interval,
    visitors: db.prepare('SELECT COUNT(*) AS total FROM visitors WHERE event_id = ?').get(event.id).total,
    visited: visitorZones.size,
    checkins: checkins.length,
    completed: Array.from(visitorZones.values()).filter(visited => visited.size === zones.length).length,
    redeems: db.prepare('SELECT COUNT(*) AS total FROM rewards r JOIN visitors v ON v.id = r.visitor_id WHERE v.event_id = ?').get(event.id).total,
    booths: booths.map(booth => ({ ...booth, total: counts.get(booth.id), latest: boothLatest.get(booth.id) ?? null, heat: heat.get(booth.id) })),
    slots,
    calendar: Object.fromEntries(calendar),
    routes: [...routes.values()].sort((a, b) => b.total - a.total).slice(0, 5),
  }
}
