import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import { router as companiesRouter } from './routes/companies.js'
import { router as authRouter } from './routes/auth.js'

const app = express()

const corsOrigin = process.env.CORS_ORIGIN?.split(',').map(s => s.trim()) || ['http://localhost:5173']
app.use(cors({ origin: corsOrigin, credentials: true }))

app.use(express.json({ limit: '1mb' }))

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }))

app.use('/api/companies', companiesRouter)
app.use('/api/auth', authRouter)

const port = process.env.PORT || 3001
app.listen(port, () => {
  console.log(`[SkyCare Backend] listening on http://localhost:${port}`)
})
