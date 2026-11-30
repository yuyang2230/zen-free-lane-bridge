import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { hasValidBearer, isLoopbackHost, validateAccessConfig } from '../bridge/zen-bridge.mjs'

const entry = fileURLToPath(new URL('../bridge/zen-bridge.mjs', import.meta.url))

test('loopback detection covers IPv4, IPv6, and localhost', () => {
  for (const host of ['127.0.0.1', '127.10.20.30', '::1', '[::1]', 'localhost']) {
    assert.equal(isLoopbackHost(host), true, host)
  }
  for (const host of ['0.0.0.0', '::', '192.168.1.8', 'example.com']) {
    assert.equal(isLoopbackHost(host), false, host)
  }
})

test('remote unauthenticated bind is refused unless explicitly overridden', () => {
  assert.match(validateAccessConfig('0.0.0.0', ''), /ZEN_BRIDGE_TOKEN/)
  assert.equal(validateAccessConfig('0.0.0.0', 'secret'), null)
  assert.equal(validateAccessConfig('0.0.0.0', '', true), null)
  assert.equal(validateAccessConfig('127.0.0.1', ''), null)
})

test('bearer check rejects missing, malformed, and wrong-length tokens', () => {
  assert.equal(hasValidBearer({ headers: { authorization: 'Bearer secret' } }, 'secret'), true)
  for (const authorization of [undefined, 'secret', 'Basic secret', 'Bearer wrong', 'Bearer secret ']) {
    assert.equal(hasValidBearer({ headers: { authorization } }, 'secret'), false)
  }
  assert.equal(hasValidBearer({ headers: { authorization: 'Bearer secret' } }, ''), false)
})

test('CLI refuses an unauthenticated remote listener', () => {
  const result = spawnSync(process.execPath, [entry], {
    env: { ...process.env, HOST: '0.0.0.0', ZEN_BRIDGE_TOKEN: '', ALLOW_INSECURE_REMOTE: '0' },
    encoding: 'utf8', timeout: 5000,
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /ZEN_BRIDGE_TOKEN/)
})

async function freePort() {
  const server = createServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  await new Promise((resolve) => server.close(resolve))
  return port
}

test('HTTP health is minimal, model routes require bearer auth', async () => {
  const port = await freePort()
  const child = spawn(process.execPath, [entry], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), ZEN_BRIDGE_TOKEN: 'test-token' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('bridge startup timed out')), 5000)
      child.stdout.on('data', (chunk) => {
        if (String(chunk).includes('listening')) { clearTimeout(timer); resolve() }
      })
      child.once('error', reject)
      child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`early exit ${code}`)) })
    })
    const base = `http://127.0.0.1:${port}`
    const health = await fetch(`${base}/health`).then((r) => r.json())
    assert.deepEqual(health, { status: 'ok' })
    const denied = await fetch(`${base}/v1/models`)
    assert.equal(denied.status, 401)
    assert.match(denied.headers.get('www-authenticate'), /Bearer/)
    const allowed = await fetch(`${base}/v1/models`, { headers: { Authorization: 'Bearer test-token' } })
    assert.equal(allowed.status, 200)
    const models = await allowed.json()
    assert.ok(models.data.length > 0)
  } finally {
    child.kill()
  }
})
