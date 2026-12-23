#!/usr/bin/env node
/**
 * Smoke: ChatGPT-style MCP OAuth discovery + PKCE, without breaking PIN Bearer.
 * Spawns an isolated API with APP_PIN set.
 */
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import path from 'node:path'

const PORT = Number(process.env.TEST_PORT || 4101)
const BASE = `http://127.0.0.1:${PORT}`
const PIN = '246810'
let passed = 0
let failed = 0

function ok(name, cond, detail = '') {
  if (cond) {
    passed++
    console.log(`  ✓ ${name}`)
  } else {
    failed++
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

async function waitForHealth(ms = 90000) {
  const start = Date.now()
  while (Date.now() - start < ms) {
    try {
      const res = await fetch(`${BASE}/api/health`)
      if (res.ok) return
    } catch {
      /* retry */
    }
    await sleep(250)
  }
  throw new Error('API did not become healthy')
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64url')
}

async function main() {
  console.log('smoke-mcp-oauth')
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: root,
    env: {
      ...process.env,
      DATABASE_URL: '',
      APP_PIN: PIN,
      MCP_TOKEN: '',
      LM_API_PORT: String(PORT),
      PORT: String(PORT),
      LM_DB_SLOT: 'oauth-test',
      PUBLIC_BASE_URL: BASE,
      NODE_ENV: 'test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  let bootLog = ''
  child.stdout.on('data', (chunk) => {
    bootLog += chunk.toString()
  })
  child.stderr.on('data', (chunk) => {
    bootLog += chunk.toString()
  })

  try {
    await waitForHealth()

    const pr = await fetch(`${BASE}/.well-known/oauth-protected-resource/api/mcp`)
    const prJson = await pr.json()
    ok('protected resource metadata 200', pr.status === 200)
    ok('resource is /api/mcp', prJson.resource === `${BASE}/api/mcp`, JSON.stringify(prJson))
    ok('authorization_servers present', Array.isArray(prJson.authorization_servers) && prJson.authorization_servers[0] === BASE)

    const as = await fetch(`${BASE}/.well-known/oauth-authorization-server`)
    const asJson = await as.json()
    ok('authorization server metadata 200', as.status === 200)
    ok('issuer matches', asJson.issuer === BASE)
    ok('offline_access advertised', Array.isArray(asJson.scopes_supported) && asJson.scopes_supported.includes('offline_access'))
    ok('PKCE S256 advertised', Array.isArray(asJson.code_challenge_methods_supported) && asJson.code_challenge_methods_supported.includes('S256'))

    const oidc = await fetch(`${BASE}/.well-known/openid-configuration`)
    ok('openid-configuration alias 200', oidc.status === 200)

    const locked = await fetch(`${BASE}/api/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'smoke', version: '0' } },
      }),
    })
    ok('MCP without auth is 401', locked.status === 401)
    const www = locked.headers.get('www-authenticate') || ''
    // Clients look the URL up by this exact parameter name (RFC 9728), so checking for the URL alone is not enough.
    const challengeParam = 'resource_metadata'
    ok(
      'WWW-Authenticate points at resource metadata',
      www.includes(`${challengeParam}="${BASE}/.well-known/oauth-protected-resource/api/mcp"`),
      www,
    )

    const pinOk = await fetch(`${BASE}/api/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${PIN}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'initialize',
        params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'claude', version: '0' } },
      }),
    })
    ok('Claude-style Bearer PIN still unlocks MCP', pinOk.status === 200 || pinOk.status === 202, `status=${pinOk.status}`)

    const verifier = b64url(randomBytes(32))
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    const redirectUri = 'https://chatgpt.com/connector_platform_oauth_redirect'
    const clientId = 'https://chatgpt.com/oauth/codex/client.json'
    const state = 'smoke-state'

    const authPage = await fetch(
      `${BASE}/api/oauth/authorize?response_type=code&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&code_challenge=${challenge}&code_challenge_method=S256&resource=${encodeURIComponent(`${BASE}/api/mcp`)}&state=${state}&scope=mcp`,
    )
    ok('authorize GET shows PIN form', authPage.status === 200 && (await authPage.text()).includes('Connect Life Manager'))

    const form = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      resource: `${BASE}/api/mcp`,
      state,
      scope: 'mcp',
      pin: PIN,
    })
    const authPost = await fetch(`${BASE}/api/oauth/authorize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      redirect: 'manual',
    })
    ok('authorize POST redirects', authPost.status === 302, `status=${authPost.status}`)
    const location = authPost.headers.get('location') || ''
    const redirected = new URL(location)
    const code = redirected.searchParams.get('code')
    ok('authorization code returned', Boolean(code), location)
    ok('iss returned', redirected.searchParams.get('iss') === BASE)

    const tokenRes = await fetch(`${BASE}/api/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        client_id: clientId,
        code_verifier: verifier,
        resource: `${BASE}/api/mcp`,
      }),
    })
    const tokenJson = await tokenRes.json()
    ok('token exchange 200', tokenRes.status === 200, JSON.stringify(tokenJson))
    ok('access_token issued', typeof tokenJson.access_token === 'string' && tokenJson.access_token.split('.').length === 3)
    ok('refresh_token issued', typeof tokenJson.refresh_token === 'string')

    const oauthMcp = await fetch(`${BASE}/api/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${tokenJson.access_token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'initialize',
        params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'chatgpt', version: '0' } },
      }),
    })
    ok('OAuth access token unlocks MCP', oauthMcp.status === 200 || oauthMcp.status === 202, `status=${oauthMcp.status}`)

    const refreshRes = await fetch(`${BASE}/api/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        refresh_token: tokenJson.refresh_token,
        client_id: clientId,
        resource: `${BASE}/api/mcp`,
      }),
    })
    const refreshJson = await refreshRes.json()
    ok('refresh_token grant works', refreshRes.status === 200 && typeof refreshJson.access_token === 'string', JSON.stringify(refreshJson))
  } catch (err) {
    failed++
    console.error('  ✗ suite error —', err.message)
    if (bootLog) console.error(bootLog.slice(-2500))
  } finally {
    child.kill('SIGTERM')
    await sleep(300)
    try { child.kill('SIGKILL') } catch { /* */ }
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
}

main()
