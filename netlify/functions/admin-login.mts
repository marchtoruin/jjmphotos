import type { Config, Context } from '@netlify/functions'
import { passwordMatches, signSession } from '../lib/session.mts'

export default async (req: Request, _context: Context) => {
  const url = new URL(req.url)
  let body: any
  try {
    body = await req.json()
  } catch {
    return new Response(JSON.stringify({ error: 'Malformed request' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  if (!process.env.ADMIN_PASSWORD) {
    return new Response(
      JSON.stringify({ error: 'Server configuration error: ADMIN_PASSWORD is not configured' }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      },
    )
  }

  if (!process.env.SESSION_SECRET) {
    return new Response(
      JSON.stringify({ error: 'Server configuration error: SESSION_SECRET is not configured' }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      },
    )
  }

  if (!passwordMatches(body?.password)) {
    return new Response(JSON.stringify({ error: 'Invalid password' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const sessionCookie = signSession(Date.now())
  const isSecure = url.protocol === 'https:'
  const cookieHeader = `admin_session=${sessionCookie}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 86400}${isSecure ? '; Secure' : ''}`

  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Set-Cookie': cookieHeader,
    },
  })
}

// Netlify answers 429 after five attempts in three minutes from one address.
// Three minutes is the longest window Netlify supports.
export const config: Config = {
  path: '/api/admin/login',
  method: 'POST',
  rateLimit: {
    windowLimit: 5,
    windowSize: 180,
    aggregateBy: ['ip', 'domain'],
  },
}
