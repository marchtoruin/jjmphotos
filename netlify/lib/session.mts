import crypto from 'node:crypto'

function getSecretKey(): string {
  const secret = process.env.SESSION_SECRET
  if (!secret) {
    throw new Error('SESSION_SECRET is not configured')
  }
  return secret
}

export function signSession(timestamp: number): string {
  const secret = getSecretKey()
  const hmac = crypto.createHmac('sha256', secret)
  hmac.update(String(timestamp))
  return `${timestamp}.${hmac.digest('hex')}`
}

export function verifySession(cookieHeader?: string | null): boolean {
  if (!cookieHeader) return false
  if (!process.env.SESSION_SECRET) return false
  const match = cookieHeader.match(/admin_session=([^;]+)/)
  if (!match) return false

  const cookieVal = match[1]
  const [timestampStr, signature] = cookieVal.split('.')
  if (!timestampStr || !signature) return false

  const timestamp = Number(timestampStr)
  if (isNaN(timestamp)) return false

  // Expire after 7 days
  const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
  if (Date.now() - timestamp > MAX_AGE_MS) return false

  try {
    const secret = getSecretKey()
    const expectedHmac = crypto.createHmac('sha256', secret).update(timestampStr).digest('hex')
    if (signature.length !== expectedHmac.length) return false
    return crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expectedHmac, 'hex'))
  } catch {
    return false
  }
}

export function passwordMatches(given: unknown): boolean {
  const expected = process.env.ADMIN_PASSWORD
  if (typeof given !== 'string' || !given || !expected) return false
  const digest = (value: string) => crypto.createHash('sha256').update(value).digest()
  return crypto.timingSafeEqual(digest(given), digest(expected))
}
