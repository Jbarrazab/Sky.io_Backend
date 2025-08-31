import { Router } from 'express'
import { z } from 'zod'
import { query } from '../lib/db.js'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'

export const router = Router()

const RegisterSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6)
})

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6)
})

function signToken(user) {
  const payload = { id: user.id, name: user.name, email: user.email }
  const secret = process.env.JWT_SECRET || 'dev-secret'
  return jwt.sign(payload, secret, { expiresIn: '7d' })
}

// 👉 Registro
router.post('/register', async (req, res) => {
  try {
    const parsed = RegisterSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: 'BAD_REQUEST', details: parsed.error })
    }

    const { name, email, password } = parsed.data

    // Revisar si existe el correo
    const existing = await query('SELECT id FROM users WHERE email = :email', { email })
    if (existing.length) {
      return res.status(409).json({ error: 'EMAIL_TAKEN' })
    }

    // Guardar usuario
    const hash = await bcrypt.hash(password, 10)
    await query(
      'INSERT INTO users (name, email, password_hash) VALUES (:name, :email, :hash)',
      { name, email, hash }
    )

    // Obtener el usuario recién creado
    const [user] = await query(
      'SELECT id, name, email FROM users WHERE email = :email',
      { email }
    )

    const token = signToken(user)
    res.status(201).json({ user, token })
  } catch (err) {
    console.error('❌ Error en /register:', err)
    res.status(500).json({ error: 'AUTH_ERROR', details: err.message })
  }
})

// 👉 Login
router.post('/login', async (req, res) => {
  try {
    const parsed = LoginSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: 'BAD_REQUEST', details: parsed.error })
    }

    const { email, password } = parsed.data

    const [user] = await query(
      'SELECT * FROM users WHERE email = :email',
      { email }
    )

    if (!user) {
      return res.status(401).json({ error: 'INVALID_CREDENTIALS' })
    }

    const ok = await bcrypt.compare(password, user.password_hash)
    if (!ok) {
      return res.status(401).json({ error: 'INVALID_CREDENTIALS' })
    }

    const token = signToken(user)
    res.json({
      user: { id: user.id, name: user.name, email: user.email },
      token
    })
  } catch (err) {
    console.error('❌ Error en /login:', err)
    res.status(500).json({ error: 'AUTH_ERROR', details: err.message })
  }
})
