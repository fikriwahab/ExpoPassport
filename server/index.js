import express from 'express'
import { resolve } from 'node:path'
import { createApp } from './app.js'
import { openDatabase } from './database.js'

const dev = process.argv.includes('--dev')
const demo = process.env.EXPO_DEMO ? process.env.EXPO_DEMO === '1' : dev
const host = process.env.HOST ?? '127.0.0.1'
const port = Number(process.env.PORT ?? 4387)
const db = openDatabase(process.env.EXPO_DB ?? resolve('data', demo ? 'demo-en.sqlite' : 'expo.sqlite'))
const app = createApp(db, { demo, secure: process.env.EXPO_HTTPS === '1' })

if (dev) {
  const { createServer } = await import('vite')
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' })
  app.use(vite.middlewares)
} else {
  const dist = resolve('dist')
  app.use(express.static(dist))
  app.get('/{*path}', (_req, res) => res.sendFile(resolve(dist, 'index.html')))
}

app.listen(port, host, () => console.log('Expo Passport · http://' + host + ':' + port))
