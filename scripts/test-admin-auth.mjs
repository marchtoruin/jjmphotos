import test from 'node:test'
import assert from 'node:assert/strict'
import handler, { config as adminConfig } from '../netlify/functions/admin-api.mts'
import loginHandler, { config as loginConfig } from '../netlify/functions/admin-login.mts'

const BASE_URL = 'https://jjmphotos.com'

test('Fail closed: Missing ADMIN_PASSWORD rejects login with 500', async () => {
  delete process.env.ADMIN_PASSWORD
  process.env.SESSION_SECRET = 'test-session-secret-12345'
  process.env.GITHUB_TOKEN = 'test-token'

  const req = new Request(`${BASE_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'any-password' }),
  })

  const res = await loginHandler(req, {})
  assert.equal(res.status, 500)
  const data = await res.json()
  assert.match(data.error, /ADMIN_PASSWORD is not configured/)
})

test('Fail closed: Missing SESSION_SECRET rejects login and session verification with 500', async () => {
  process.env.ADMIN_PASSWORD = 'super-secret-password'
  delete process.env.SESSION_SECRET
  process.env.GITHUB_TOKEN = 'test-token'

  // Login attempt
  const loginReq = new Request(`${BASE_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'super-secret-password' }),
  })
  const loginRes = await loginHandler(loginReq, {})
  assert.equal(loginRes.status, 500)
  const loginData = await loginRes.json()
  assert.match(loginData.error, /SESSION_SECRET is not configured/)

  // Session check attempt
  const sessionReq = new Request(`${BASE_URL}/api/admin/session`, {
    method: 'GET',
    headers: { cookie: 'admin_session=123.abc' },
  })
  const sessionRes = await handler(sessionReq, {})
  assert.equal(sessionRes.status, 500)
  const sessionData = await sessionRes.json()
  assert.match(sessionData.error, /SESSION_SECRET is not configured/)
})

test('Fail closed: Missing GITHUB_TOKEN rejects save operations with 500', async () => {
  process.env.ADMIN_PASSWORD = 'super-secret-password'
  process.env.SESSION_SECRET = 'test-session-secret-12345'
  delete process.env.GITHUB_TOKEN

  // First log in with valid credentials to get a genuine session cookie
  const loginReq = new Request(`${BASE_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'super-secret-password' }),
  })
  const loginRes = await loginHandler(loginReq, {})
  assert.equal(loginRes.status, 200)
  const setCookie = loginRes.headers.get('set-cookie') || ''
  const cookieMatch = setCookie.match(/admin_session=[^;]+/)
  assert.ok(cookieMatch, 'Should have received admin_session cookie')

  // Attempt save without GITHUB_TOKEN configured
  const saveReq = new Request(`${BASE_URL}/api/admin/save`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      cookie: cookieMatch[0],
    },
    body: JSON.stringify({ pins: [] }),
  })
  const saveRes = await handler(saveReq, {})
  assert.equal(saveRes.status, 500)
  const saveData = await saveRes.json()
  assert.match(saveData.error, /GITHUB_TOKEN is not configured/)
})

test('Configured flow: Full admin lifecycle when environment is configured', async () => {
  process.env.ADMIN_PASSWORD = 'correct-studio-password'
  process.env.SESSION_SECRET = 'strong-session-secret-987654321'
  process.env.GITHUB_TOKEN = 'ghp_mocktokenforvalidation'

  // 1. Wrong password rejected
  const badLoginReq = new Request(`${BASE_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'wrong-password' }),
  })
  const badLoginRes = await loginHandler(badLoginReq, {})
  assert.equal(badLoginRes.status, 401)

  // 2. Correct password accepted
  const goodLoginReq = new Request(`${BASE_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'correct-studio-password' }),
  })
  const goodLoginRes = await loginHandler(goodLoginReq, {})
  assert.equal(goodLoginRes.status, 200)
  const setCookie = goodLoginRes.headers.get('set-cookie') || ''
  const cookieMatch = setCookie.match(/admin_session=[^;]+/)
  assert.ok(cookieMatch, 'Should issue signed admin_session cookie')

  // 3. Valid session check
  const authedSessionReq = new Request(`${BASE_URL}/api/admin/session`, {
    method: 'GET',
    headers: { cookie: cookieMatch[0] },
  })
  const authedSessionRes = await handler(authedSessionReq, {})
  assert.equal(authedSessionRes.status, 200)
  const sessionData = await authedSessionRes.json()
  assert.equal(sessionData.authenticated, true)

  // 4. Tampered session cookie rejected
  const tamperedCookie = cookieMatch[0] + 'tampered'
  const tamperedSessionReq = new Request(`${BASE_URL}/api/admin/session`, {
    method: 'GET',
    headers: { cookie: tamperedCookie },
  })
  const tamperedSessionRes = await handler(tamperedSessionReq, {})
  assert.equal(tamperedSessionRes.status, 401)
  const tamperedData = await tamperedSessionRes.json()
  assert.equal(tamperedData.authenticated, false)

  // 5. Unauthenticated save rejected
  const unauthSaveReq = new Request(`${BASE_URL}/api/admin/save`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pins: [] }),
  })
  const unauthSaveRes = await handler(unauthSaveReq, {})
  assert.equal(unauthSaveRes.status, 401)

  // 6. Logout clears session cookie
  const logoutReq = new Request(`${BASE_URL}/api/admin/logout`, {
    method: 'POST',
  })
  const logoutRes = await handler(logoutReq, {})
  assert.equal(logoutRes.status, 200)
  const logoutCookie = logoutRes.headers.get('set-cookie') || ''
  assert.match(logoutCookie, /admin_session=;/)
  assert.match(logoutCookie, /Max-Age=0/)
})

test('Publishing reports success only after GitHub updates the branch', async (t) => {
  process.env.ADMIN_PASSWORD = 'test-publish-password'
  process.env.SESSION_SECRET = 'test-publish-secret'
  process.env.GITHUB_TOKEN = 'test-publish-token'

  const login = await loginHandler(new Request(`${BASE_URL}/api/admin/login`, {
    method: 'POST',
    body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }),
  }), {})
  assert.equal(login.status, 200)
  const cookie = login.headers.get('set-cookie').split(';')[0]

  let branchStatus = 200
  const updateBodies = []
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const pathname = new URL(url).pathname
    const method = options.method ?? 'GET'
    requests.push(method)
    if (pathname.includes('/git/ref/heads/')) return Response.json({ object: { sha: 'base' } })
    if (pathname.endsWith('/git/commits/base')) return Response.json({ tree: { sha: 'base-tree' } })
    if (pathname.endsWith('/git/blobs')) return Response.json({ sha: 'photo' })
    if (pathname.endsWith('/git/trees')) {
      const tree = JSON.parse(options.body).tree
      assert.equal(tree.find((entry) => entry.path === 'photos/hero/test.jpg').sha, 'photo')
      assert.ok(tree.find((entry) => entry.path === 'src/data/siteContent.json'))
      return Response.json({ sha: 'updated-tree' })
    }
    if (pathname.endsWith('/git/commits')) return Response.json({ sha: 'new-commit' })
    if (method === 'PATCH' && pathname.includes('/git/refs/heads/')) {
      updateBodies.push(JSON.parse(options.body))
      return Response.json({}, { status: branchStatus })
    }
    assert.fail('Unexpected GitHub API request')
  })

  const save = () => handler(new Request(`${BASE_URL}/api/admin/save`, {
    method: 'POST',
    headers: { cookie },
    body: JSON.stringify({
      siteContent: { about: { heading: 'Updated' } },
      files: [{ path: 'photos/hero/test.jpg', contentBase64: 'dGVzdA==' }],
    }),
  }), {})

  const success = await save()
  assert.equal(success.status, 200)
  assert.equal((await success.json()).commitSha, 'new-commit')
  assert.deepEqual(requests, ['GET', 'GET', 'POST', 'POST', 'POST', 'PATCH'])
  assert.deepEqual(updateBodies, [{ sha: 'new-commit' }])

  branchStatus = 409
  const failure = await save()
  assert.equal(failure.status, 500)
  assert.match((await failure.json()).error, /GitHub branch update failed: 409/)
})

test('Login attempts are limited and the save function cannot be used to log in', async () => {
  process.env.ADMIN_PASSWORD = 'test-limit-password'
  process.env.SESSION_SECRET = 'test-limit-secret'
  assert.equal(loginConfig.path, '/api/admin/login')
  assert.deepEqual(loginConfig.rateLimit, { windowLimit: 5, windowSize: 180, aggregateBy: ['ip', 'domain'] })
  assert.ok(!adminConfig.path.includes('/api/admin/login'))

  const res = await handler(new Request(`${BASE_URL}/api/admin/login`, {
    method: 'POST',
    body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }),
  }), {})
  assert.equal(res.status, 404)
  assert.equal(res.headers.get('set-cookie'), null)
})

test('Saves outside the photo folders are rejected before GitHub is contacted', async (t) => {
  process.env.ADMIN_PASSWORD = 'test-path-password'
  process.env.SESSION_SECRET = 'test-path-secret'
  process.env.GITHUB_TOKEN = 'test-path-token'
  const login = await loginHandler(new Request(`${BASE_URL}/api/admin/login`, {
    method: 'POST',
    body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }),
  }), {})
  const cookie = login.headers.get('set-cookie').split(';')[0]
  const github = t.mock.method(globalThis, 'fetch', async () => assert.fail('GitHub must not be contacted'))
  const save = (body) => handler(new Request(`${BASE_URL}/api/admin/save`, {
    method: 'POST', headers: { cookie }, body: JSON.stringify(body),
  }), {})

  for (const path of [
    'src/App.tsx', 'netlify.toml', 'photos/metadata.json', '.github/workflows/x.yml',
    'photos/originals/../../src/App.jpg', 'photos/originals/./a.jpg', '/photos/originals/a.jpg',
    'photos/originals/a.js', 'photos/originals\\..\\a.jpg', 'photos/other/a.jpg',
  ]) {
    const res = await save({ files: [{ path, contentBase64: 'dGVzdA==' }] })
    assert.equal(res.status, 400, path)
  }
  assert.equal((await save({ pins: { not: 'a list' } })).status, 400)
  assert.equal((await save([])).status, 400)
  assert.equal(github.mock.callCount(), 0)
})
