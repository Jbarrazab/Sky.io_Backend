import 'dotenv/config'
import { getPool } from './lib/db.js'
import fs from 'node:fs'
import path from 'node:path'
import url from 'node:url'

const __dirname = path.dirname(url.fileURLToPath(import.meta.url))
const migrationsDir = path.resolve(__dirname, '..', 'migrations')

async function run() {
  const pool = getPool()
  const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort()
  for (const f of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, f), 'utf8')
    console.log('> Applying migration:', f)
    await pool.query(sql)
  }
  await pool.end()
  console.log('> Done.')
}

run().catch(err => {
  console.error('Migration failed:', err)
  process.exit(1)
})
