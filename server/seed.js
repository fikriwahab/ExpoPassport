import { databasePath, openDatabase, seedDemo } from './database.js'

const file = databasePath(process.env, true)
const db = openDatabase(file)

try {
  seedDemo(db)
  const workspaces = db.prepare(`
    SELECT g.name AS organization, e.id AS event_id, e.name AS event, e.event_date,
      (SELECT COUNT(*) FROM booths b WHERE b.event_id = e.id) AS booths
    FROM demo_events d
    JOIN events e ON e.id = d.event_id
    JOIN organizations g ON g.id = e.org_id
    ORDER BY d.profile
  `).all()
  const zoneCounts = db.prepare('SELECT zone, COUNT(*) AS total FROM booths WHERE event_id = ? GROUP BY zone ORDER BY zone')

  console.log('Demo data ready in ' + file)
  for (const workspace of workspaces) {
    const zones = zoneCounts.all(workspace.event_id).map(row => row.zone + ': ' + row.total).join(', ')
    console.log('- ' + workspace.organization + ' / ' + workspace.event + ' (' + workspace.event_date + ') · ' + workspace.booths + ' booths · ' + zones)
  }
  if (!process.env.EXPO_DB) console.log('EXPO_DB is not set; this is the local demo database.')
  console.log('Start with `npm run dev`, or `EXPO_DEMO=1 npm start`, and choose a demo workspace.')
} finally {
  db.close()
}
