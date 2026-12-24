import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const runFile = promisify(execFile)

function adminApiPlugin(): Plugin {
  return {
    name: 'admin-api-plugin',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url || '', 'http://localhost')

        const isAdminRequest = url.pathname.startsWith('/api/admin/')
        const isMapSave = url.pathname === '/api/save-pins'
        if (!isAdminRequest && !isMapSave) return next()

        const address = server.httpServer?.address()
        const host = req.headers.host
        const isLocalHost = !!host && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)
        const isLoopback = (value?: string) => value === '127.0.0.1' || value === '::1'
        if (
          !address || typeof address === 'string' || !isLoopback(address.address) ||
          !isLoopback(req.socket.remoteAddress) || !isLocalHost ||
          (req.method === 'POST' && req.headers.origin !== 'http://' + host) ||
          req.headers['sec-fetch-site'] === 'cross-site'
        ) {
          res.statusCode = 403
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Local admin is available only on this computer.' }))
          return
        }

        if (url.pathname === '/api/admin/session' && req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ authenticated: true, isLocal: true }))
          return
        }

        if (url.pathname === '/api/admin/save' && req.method === 'POST') {
          let body = ''
          req.on('data', (c) => (body += c))
          req.on('end', async () => {
            try {
              const fs = await import('node:fs/promises')
              const path = await import('node:path')
              const payload = JSON.parse(body)

              const files = payload.files ?? []
              const photoPath = /^photos\/(?:originals|hero)\/(?:[^/\\:]+\/)*[^/\\:]+$/i
              if (!Array.isArray(files) || files.some((file) =>
                typeof file?.path !== 'string' || !photoPath.test(file.path) ||
                file.path.split('/').some((segment) => segment === '.' || segment === '..') ||
                typeof file.contentBase64 !== 'string'
              )) {
                res.statusCode = 400
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ error: 'Invalid photo upload.' }))
                return
              }

              // Local filesystem write
              if (payload.pins) {
                const pinsPath = path.join(process.cwd(), 'src/data/mapPins.json')
                await fs.writeFile(pinsPath, JSON.stringify(payload.pins, null, 2) + '\n', 'utf8')
              }

              if (payload.metadata) {
                const metaPath = path.join(process.cwd(), 'photos/metadata.json')
                await fs.writeFile(metaPath, JSON.stringify(payload.metadata, null, 2) + '\n', 'utf8')
              }

              if (payload.siteContent) {
                const contentPath = path.join(process.cwd(), 'src/data/siteContent.json')
                await fs.writeFile(
                  contentPath,
                  JSON.stringify(payload.siteContent, null, 2) + '\n',
                  'utf8',
                )
              }

              for (const file of files) {
                const targetPath = path.join(process.cwd(), file.path)
                await fs.mkdir(path.dirname(targetPath), { recursive: true })
                await fs.writeFile(targetPath, Buffer.from(file.contentBase64, 'base64'))
              }

              if (payload.metadata || files.length) {
                await runFile(process.execPath, ['scripts/build-photos.mjs'])
              }

              res.statusCode = 200
              res.setHeader('Content-Type', 'application/json')
              res.end(
                JSON.stringify({
                  success: true,
                  isLocal: true,
                  message: 'Successfully updated repository data and photos',
                }),
              )
            } catch (err) {
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: String(err) }))
            }
          })
          return
        }

        // Legacy dev endpoint for map testing
        if (url.pathname === '/api/save-pins' && req.method === 'POST') {
          let body = ''
          req.on('data', (chunk) => {
            body += chunk
          })
          req.on('end', async () => {
            try {
              const fs = await import('node:fs/promises')
              const path = await import('node:path')
              const parsed = JSON.parse(body)
              const isFixture =
                url.searchParams.get('fixture') === 'true' ||
                req.headers['x-fixture-save'] === 'true'
              const relPath = isFixture
                ? 'src/data/__fixtures__/savedPins.fixture.json'
                : 'src/data/mapPins.json'
              const filePath = path.join(process.cwd(), relPath)
              await fs.mkdir(path.dirname(filePath), { recursive: true })
              await fs.writeFile(filePath, JSON.stringify(parsed, null, 2) + '\n', 'utf8')
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ success: true, count: parsed.length, fixture: isFixture }))
            } catch (err) {
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: String(err) }))
            }
          })
          return
        }

        next()
      })
    },
  }
}

export default defineConfig({
  server: { host: '127.0.0.1' },
  plugins: [react(), tailwindcss(), adminApiPlugin()],
})
