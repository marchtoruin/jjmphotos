import crypto from 'node:crypto'
import type { Context } from '@netlify/functions'

const GITHUB_REPO = process.env.GITHUB_REPO || 'marchtoruin/jjmphotos'
const GITHUB_BRANCH = process.env.GITHUB_BRANCH || 'main'

function getSecretKey(): string {
  const secret = process.env.SESSION_SECRET
  if (!secret) {
    throw new Error('SESSION_SECRET is not configured')
  }
  return secret
}

function signSession(timestamp: number): string {
  const secret = getSecretKey()
  const hmac = crypto.createHmac('sha256', secret)
  hmac.update(String(timestamp))
  return `${timestamp}.${hmac.digest('hex')}`
}

function verifySession(cookieHeader?: string | null): boolean {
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

export default async (req: Request, _context: Context) => {
  const url = new URL(req.url)
  const pathname = url.pathname.replace(/^\/\.netlify\/functions\/admin-api/, '/api/admin')

  // 1. Session check
  if (pathname === '/api/admin/session' && req.method === 'GET') {
    if (!process.env.SESSION_SECRET) {
      return new Response(
        JSON.stringify({
          authenticated: false,
          error: 'Server configuration error: SESSION_SECRET is not configured',
        }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        },
      )
    }

    const isAuthed = verifySession(req.headers.get('cookie'))
    return new Response(JSON.stringify({ authenticated: isAuthed }), {
      status: isAuthed ? 200 : 401,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  // 2. Login
  if (pathname === '/api/admin/login' && req.method === 'POST') {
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

    if (!body || !body.password || body.password !== process.env.ADMIN_PASSWORD) {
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

  // 3. Logout
  if (pathname === '/api/admin/logout' && req.method === 'POST') {
    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Set-Cookie': 'admin_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
      },
    })
  }

  // 4. Save and Publish
  if (pathname === '/api/admin/save' && req.method === 'POST') {
    // Strictly verify session before any mutation
    if (!verifySession(req.headers.get('cookie'))) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized: valid admin session required' }),
        {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        },
      )
    }

    const githubToken = process.env.GITHUB_TOKEN
    if (!githubToken) {
      return new Response(
        JSON.stringify({ error: 'Server configuration error: GITHUB_TOKEN is not configured' }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        },
      )
    }

    try {
      const payload = await req.json()

      // Atomic GitHub commit engine
      const headers = {
        Authorization: `Bearer ${githubToken}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'JJMPhotos-Studio-Admin',
      }

        // 1. Get branch ref
        const refRes = await fetch(
          `https://api.github.com/repos/${GITHUB_REPO}/git/ref/heads/${GITHUB_BRANCH}`,
          { headers },
        )
        if (!refRes.ok) throw new Error(`GitHub ref lookup failed: ${refRes.status}`)
        const refData = await refRes.json()
        const latestCommitSha = refData.object.sha

        // 2. Get base tree
        const commitRes = await fetch(
          `https://api.github.com/repos/${GITHUB_REPO}/git/commits/${latestCommitSha}`,
          { headers },
        )
        if (!commitRes.ok) throw new Error(`GitHub commit lookup failed: ${commitRes.status}`)
        const commitData = await commitRes.json()
        const baseTreeSha = commitData.tree.sha

        // 3. Prepare tree items
        const treeItems: any[] = []

        if (payload.pins) {
          treeItems.push({
            path: 'src/data/mapPins.json',
            mode: '100644',
            type: 'blob',
            content: JSON.stringify(payload.pins, null, 2) + '\n',
          })
        }

        if (payload.metadata) {
          treeItems.push({
            path: 'photos/metadata.json',
            mode: '100644',
            type: 'blob',
            content: JSON.stringify(payload.metadata, null, 2) + '\n',
          })
        }

        if (payload.siteContent) {
          treeItems.push({
            path: 'src/data/siteContent.json',
            mode: '100644',
            type: 'blob',
            content: JSON.stringify(payload.siteContent, null, 2) + '\n',
          })
        }

        // Upload any image blobs
        if (Array.isArray(payload.files)) {
          for (const file of payload.files) {
            const blobRes = await fetch(
              `https://api.github.com/repos/${GITHUB_REPO}/git/blobs`,
              {
                method: 'POST',
                headers,
                body: JSON.stringify({
                  content: file.contentBase64,
                  encoding: 'base64',
                }),
              },
            )
            if (!blobRes.ok) throw new Error(`GitHub photo upload failed: ${blobRes.status}`)
            const blobData = await blobRes.json()
            treeItems.push({
              path: file.path,
              mode: '100644',
              type: 'blob',
              sha: blobData.sha,
            })
          }
        }

        // 4. Create new tree
        const treeRes = await fetch(
          `https://api.github.com/repos/${GITHUB_REPO}/git/trees`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              base_tree: baseTreeSha,
              tree: treeItems,
            }),
          },
        )
        if (!treeRes.ok) throw new Error(`GitHub tree creation failed: ${treeRes.status}`)
        const treeData = await treeRes.json()
        const newTreeSha = treeData.sha

        // 5. Create atomic commit
        const newCommitRes = await fetch(
          `https://api.github.com/repos/${GITHUB_REPO}/git/commits`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              message: 'Update studio content and imagery via Studio Admin',
              tree: newTreeSha,
              parents: [latestCommitSha],
            }),
          },
        )
        if (!newCommitRes.ok) throw new Error(`GitHub commit creation failed: ${newCommitRes.status}`)
        const newCommitData = await newCommitRes.json()
        const newCommitSha = newCommitData.sha

        // 6. Update branch ref
        const updateRefRes = await fetch(
          `https://api.github.com/repos/${GITHUB_REPO}/git/refs/heads/${GITHUB_BRANCH}`,
          {
            method: 'PATCH',
            headers,
            body: JSON.stringify({ sha: newCommitSha }),
          },
        )

        if (!updateRefRes.ok) throw new Error(`GitHub branch update failed: ${updateRefRes.status}`)

        return new Response(
          JSON.stringify({
            success: true,
            commitSha: newCommitSha,
            message: `Atomic commit ${newCommitSha.slice(0, 7)} created on ${GITHUB_BRANCH}`,
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        )
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message || String(err) }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      })
    }
  }

  return new Response('Not found', { status: 404 })
}
