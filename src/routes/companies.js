import { Router } from 'express'
import { z } from 'zod'
import { query } from '../lib/db.js'
import { getRealtime, getForecast, normalizeRealtimePayload } from '../lib/weather.js'
import { quickRules } from '../lib/recommendations.js'
import { extractScheduleFromMessage, generateCompanyRecommendations } from '../lib/openai.js'

export const router = Router()

const CompanySchema = z.object({
  name: z.string().min(2),
  activity: z.string().min(2),
  address: z.string().optional().nullable(),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180)
})

router.get('/', async (req, res) => {
  try {
    const rows = await query('SELECT * FROM companies ORDER BY id DESC')
    res.json(rows)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'DB_ERROR' })
  }
})

router.post('/', async (req, res) => {
  try {
    const parsed = CompanySchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'BAD_REQUEST', details: parsed.error.flatten() })
    const { name, activity, address = null, lat, lon } = parsed.data
    await query('INSERT INTO companies (name, activity, address, lat, lon) VALUES (:name, :activity, :address, :lat, :lon)', { name, activity, address, lat, lon })
    const [company] = await query('SELECT * FROM companies WHERE id = LAST_INSERT_ID()')
    res.status(201).json(company)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'DB_ERROR' })
  }
})

router.get('/:id', async (req, res) => {
  try {
    const [row] = await query('SELECT * FROM companies WHERE id = :id', { id: req.params.id })
    if (!row) return res.status(404).json({ error: 'NOT_FOUND' })
    res.json(row)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'DB_ERROR' })
  }
})

router.get('/:id/weather', async (req, res) => {
  try {
    const [company] = await query('SELECT * FROM companies WHERE id = :id', { id: req.params.id })
    if (!company) return res.status(404).json({ error: 'NOT_FOUND' })
    const units = req.query.units === 'imperial' ? 'imperial' : 'metric'
    const realtime = await getRealtime({ lat: company.lat, lon: company.lon, units })
    const normalized = normalizeRealtimePayload(realtime)
    const rules = quickRules(normalized)
    res.json({ company, weather: normalized, rules })
  } catch (err) {
    console.error(err?.response?.data || err)
    res.status(500).json({ error: 'WEATHER_ERROR' })
  }
})

router.post('/:id/advanced-query', async (req, res) => {
  try {
    const [company] = await query('SELECT * FROM companies WHERE id = :id', { id: req.params.id })
    if (!company) return res.status(404).json({ error: 'NOT_FOUND' })
    const message = String(req.body?.message || '').trim()
    if (!message) return res.status(400).json({ error: 'Mensaje vacío' })

    const schedule = await extractScheduleFromMessage(message, company)

    const forecastRaw = await getForecast({ lat: company.lat, lon: company.lon, units: 'metric', timesteps: '1h' })
    const series = forecastRaw?.timelines?.hourly || []
    const targetDateTime = new Date(`${schedule.fecha}T${(schedule.horaInicio||'00:00')}:00`)
    const windowMs = 2 * 60 * 60 * 1000
    const around = series.filter(p => {
      const t = new Date(p.time).getTime()
      const dt = Math.abs(t - targetDateTime.getTime())
      return Number.isFinite(dt) && dt <= windowMs
    }).slice(0, 4)
    const weatherFacts = around.map(p => ({ time: p.time, ...p.values }))

    const recommendations = await generateCompanyRecommendations({ company, schedule, weatherFacts })

    res.json({ company, schedule, weatherFacts, recommendations })
  } catch (err) {
    console.error(err?.response?.data || err)
    res.status(500).json({ error: 'ADV_QUERY_ERROR' })
  }
})
