import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function localMapApiPlugin(): Plugin {
  return {
    name: 'local-map-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url || '', 'http://localhost')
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
  plugins: [react(), tailwindcss(), localMapApiPlugin()],
})
