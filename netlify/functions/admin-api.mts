import type { Config, Context } from '@netlify/functions'
import { verifySession } from '../lib/session.mts'
import { preparePhotoUploads } from '../../scripts/photo-privacy.mjs'

const GITHUB_REPO = process.env.GITHUB_REPO || 'marchtoruin/jjmphotos'
const GITHUB_BRANCH = process.env.GITHUB_BRANCH || 'main'

export default async (req: Request, _context: Context) => {
  const { pathname } = new URL(req.url)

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

  // 2. Logout
  if (pathname === '/api/admin/logout' && req.method === 'POST') {
    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Set-Cookie': 'admin_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
      },
    })
  }

  // 3. Save and Publish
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

    let payload: any
    let photos: { path: string; data: Buffer }[]
    try {
      payload = await req.json()
      const isObject = (value: unknown) => !!value && typeof value === 'object' && !Array.isArray(value)
      if (
        !isObject(payload) ||
        (payload.pins && !Array.isArray(payload.pins)) ||
        (payload.metadata && !isObject(payload.metadata)) ||
        (payload.siteContent && !isObject(payload.siteContent))
      ) {
        throw new Error('Invalid save request.')
      }
      // Only photo folders are writable, and every photo is cleaned before it leaves.
      photos = preparePhotoUploads(payload.files)
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message || 'Invalid save request.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    try {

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
        if (photos.length > 0) {
          for (const file of photos) {
            const blobRes = await fetch(
              `https://api.github.com/repos/${GITHUB_REPO}/git/blobs`,
              {
                method: 'POST',
                headers,
                body: JSON.stringify({
                  content: file.data.toString('base64'),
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

// Login is a separate function so that its attempts can be limited.
export const config: Config = {
  path: ['/api/admin/session', '/api/admin/logout', '/api/admin/save'],
}
