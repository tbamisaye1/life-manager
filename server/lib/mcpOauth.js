/**
 * Minimal MCP OAuth 2.1 helpers for ChatGPT Plugins / custom MCP connectors.
 *
 * Claude and Codex keep using Authorization: Bearer <APP_PIN|MCP_TOKEN>.
 * ChatGPT cannot send a static Bearer header, so it runs authorization-code + PKCE
 * against this same origin, then presents a short-lived access JWT as Bearer.
 *
 * Tokens are HMAC-signed JWTs (no extra DB). Signing key is MCP_OAUTH_SECRET, or
 * a stable derivation of APP_PIN when that is set.
 */
import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const ACCESS_TTL_SEC = 60 * 60
const REFRESH_TTL_SEC = 60 * 60 * 24 * 30
const CODE_TTL_SEC = 60 * 5
const SCOPE = 'mcp'

export function mcpOauthEnabled() {
  return Boolean(process.env.APP_PIN || process.env.MCP_OAUTH_SECRET || process.env.MCP_TOKEN)
}

export function publicBaseUrl(req) {
  const fromEnv = process.env.PUBLIC_BASE_URL || process.env.APP_BASE_URL
  if (typeof fromEnv === 'string' && fromEnv.trim()) {
    return fromEnv.trim().replace(/\/$/, '')
  }
  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL
  if (typeof vercelProd === 'string' && vercelProd.trim()) {
    const host = vercelProd.replace(/^https?:\/\//, '').replace(/\/$/, '')
    return `https://${host}`
  }
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost'
  const proto = req.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https')
  return `${proto}://${host}`.replace(/\/$/, '')
}

export function mcpResourceUrl(req) {
  return `${publicBaseUrl(req)}/api/mcp`
}

export function resourceMetadataUrl(req) {
  return `${publicBaseUrl(req)}/.well-known/oauth-protected-resource/api/mcp`
}

export function wwwAuthenticateChallenge(req) {
  const meta = resourceMetadataUrl(req)
  return `Bearer FAKESECRET_g2h3i4j5k6l7m8n9o0p1="${meta}", scope="${SCOPE}"`
}

function oauthSecret() {
  const explicit = process.env.MCP_OAUTH_SECRET
  if (typeof explicit === 'string' && explicit.length > 0) return explicit
  const pin = process.env.APP_PIN
  if (typeof pin === 'string' && pin.length > 0) {
    return createHmac('sha256', 'life-manager-mcp-oauth-v1').update(pin).digest('hex')
  }
  const mcpToken = process.env.MCP_TOKEN
  if (typeof mcpToken === 'string' && mcpToken.length > 0) {
    return createHmac('sha256', 'life-manager-mcp-oauth-v1').update(mcpToken).digest('hex')
  }
  return createHmac('sha256', 'life-manager-mcp-oauth-v1').update('dev-only').digest('hex')
}

function b64url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input)
  return buf.toString('base64url')
}

function b64urlJson(obj) {
  return b64url(JSON.stringify(obj))
}

function signJwt(payload) {
  const header = b64urlJson({ alg: 'HS256', typ: 'JWT' })
  const body = b64urlJson(payload)
  const data = `${header}.${body}`
  const sig = createHmac('sha256', oauthSecret()).update(data).digest('base64url')
  return `${data}.${sig}`
}

function verifyJwt(token) {
  if (typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [header, body, sig] = parts
  const data = `${header}.${body}`
  const expected = createHmac('sha256', oauthSecret()).update(data).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
    if (typeof payload.exp === 'number' && payload.exp < Math.floor(Date.now() / 1000)) return null
    return payload
  } catch {
    return null
  }
}

export function verifyAccessToken(token, req) {
  const payload = verifyJwt(token)
  if (!payload || payload.typ !== 'access') return false
  const resource = mcpResourceUrl(req)
  if (payload.aud !== resource) return false
  if (payload.iss && payload.iss !== publicBaseUrl(req)) return false
  return true
}

export function protectedResourceMetadata(req) {
  const base = publicBaseUrl(req)
  const resource = mcpResourceUrl(req)
  return {
    resource,
    authorization_servers: [base],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ['header'],
    resource_documentation: `${base}/MCP.md`,
  }
}

export function authorizationServerMetadata(req) {
  const base = publicBaseUrl(req)
  return {
    issuer: base,
    authorization_endpoint: `${base}/api/oauth/authorize`,
    token_endpoint: `${base}/api/oauth/token`,
    registration_endpoint: `${base}/api/oauth/register`,
    // offline_access advertises refresh tokens for ChatGPT long-lived connectors.
    scopes_supported: [SCOPE, 'offline_access'],
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    revocation_endpoint_auth_methods_supported: ['none'],
  }
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const ba = Buffer.from(a)
  const bb = Buffer.from(b)
  if (ba.length !== bb.length) return false
  return timingSafeEqual(ba, bb)
}

export function pinMatches(submitted) {
  const pin = process.env.APP_PIN
  if (typeof pin === 'string' && pin.length > 0) {
    if (safeEqual(String(submitted || ''), pin)) return true
  }
  const mcpToken = process.env.MCP_TOKEN
  if (typeof mcpToken === 'string' && mcpToken.length > 0) {
    if (safeEqual(String(submitted || ''), mcpToken)) return true
  }
  // Local demo with no PIN: allow empty unlock so OAuth can still be tested.
  if (!pin && !mcpToken) return true
  return false
}

function isAllowedChatGptRedirect(uri) {
  try {
    const u = new URL(uri)
    if (u.protocol !== 'https:') return false
    if (u.hostname !== 'chatgpt.com' && u.hostname !== 'chat.openai.com') return false
    return (
      u.pathname === '/connector_platform_oauth_redirect' ||
      u.pathname.startsWith('/connector/oauth/')
    )
  } catch {
    return false
  }
}

function isLoopbackRedirect(uri) {
  try {
    const u = new URL(uri)
    return (
      (u.hostname === '127.0.0.1' || u.hostname === 'localhost') &&
      (u.protocol === 'http:' || u.protocol === 'https:')
    )
  } catch {
    return false
  }
}

async function loadCimd(clientId) {
  if (typeof clientId !== 'string' || !clientId.startsWith('https://')) return null
  const res = await fetch(clientId, {
    headers: { Accept: 'application/json' },
    redirect: 'follow',
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) {
    const err = new Error(`Could not fetch client metadata (${res.status})`)
    err.status = 400
    err.code = 'invalid_client'
    throw err
  }
  return res.json()
}

function decodeDcrClientId(clientId) {
  if (typeof clientId !== 'string' || !clientId.startsWith('lm_dcr.')) return null
  const token = clientId.slice('lm_dcr.'.length)
  const payload = verifyJwt(token)
  if (!payload || payload.typ !== 'dcr_client') return null
  return payload
}

export async function assertClientRedirect(clientId, redirectUri) {
  if (!clientId || !redirectUri) {
    const err = new Error('client_id and redirect_uri are required')
    err.status = 400
    err.code = 'invalid_request'
    throw err
  }

  if (isAllowedChatGptRedirect(redirectUri) || isLoopbackRedirect(redirectUri)) {
    // Still prefer CIMD when available, but do not block known ChatGPT / loopback redirects.
    return { client_id: clientId, redirect_uri: redirectUri }
  }

  if (clientId.startsWith('https://')) {
    const meta = await loadCimd(clientId)
    const uris = Array.isArray(meta?.redirect_uris) ? meta.redirect_uris : []
    if (!uris.includes(redirectUri)) {
      const err = new Error('redirect_uri is not registered for this client')
      err.status = 400
      err.code = 'invalid_request'
      throw err
    }
    return { client_id: clientId, redirect_uri: redirectUri, meta }
  }

  const dcr = decodeDcrClientId(clientId)
  if (dcr) {
    const uris = Array.isArray(dcr.redirect_uris) ? dcr.redirect_uris : []
    if (!uris.includes(redirectUri)) {
      const err = new Error('redirect_uri is not registered for this client')
      err.status = 400
      err.code = 'invalid_request'
      throw err
    }
    return { client_id: clientId, redirect_uri: redirectUri }
  }

  const err = new Error('Unknown client_id')
  err.status = 400
  err.code = 'invalid_client'
  throw err
}

export function createAuthorizationCode({
  clientId,
  redirectUri,
  codeChallenge,
  codeChallengeMethod,
  resource,
  scope,
  req,
}) {
  const now = Math.floor(Date.now() / 1000)
  return signJwt({
    typ: 'auth_code',
    iss: publicBaseUrl(req),
    aud: resource || mcpResourceUrl(req),
    client_id: clientId,
    redirect_uri: redirectUri,
    code_challenge: codeChallenge,
    code_challenge_method: codeChallengeMethod || 'S256',
    scope: scope || SCOPE,
    jti: randomBytes(16).toString('hex'),
    iat: now,
    exp: now + CODE_TTL_SEC,
  })
}

function verifyPkce(codeVerifier, challenge, method) {
  if (method !== 'S256') return false
  if (typeof codeVerifier !== 'string' || codeVerifier.length < 43) return false
  const computed = createHash('sha256').update(codeVerifier).digest('base64url')
  return safeEqual(computed, challenge)
}

function issueTokenPair({ clientId, resource, scope, req }) {
  const now = Math.floor(Date.now() / 1000)
  const base = publicBaseUrl(req)
  const access_token = signJwt({
    typ: 'access',
    iss: base,
    aud: resource,
    client_id: clientId,
    scope: scope || SCOPE,
    iat: now,
    exp: now + ACCESS_TTL_SEC,
  })
  const refresh_token = signJwt({
    typ: 'refresh',
    iss: base,
    aud: resource,
    client_id: clientId,
    scope: scope || SCOPE,
    iat: now,
    exp: now + REFRESH_TTL_SEC,
  })
  return {
    access_token,
    token_type: 'Bearer',
    expires_in: ACCESS_TTL_SEC,
    refresh_token,
    scope: scope || SCOPE,
  }
}

export function exchangeAuthorizationCode(body, req) {
  const {
    code,
    redirect_uri: redirectUri,
    client_id: clientId,
    code_verifier: codeVerifier,
    resource,
  } = body || {}

  const payload = verifyJwt(code)
  if (!payload || payload.typ !== 'auth_code') {
    const err = new Error('Invalid or expired authorization code')
    err.status = 400
    err.code = 'invalid_grant'
    throw err
  }
  if (payload.client_id !== clientId) {
    const err = new Error('client_id mismatch')
    err.status = 400
    err.code = 'invalid_grant'
    throw err
  }
  if (payload.redirect_uri !== redirectUri) {
    const err = new Error('redirect_uri mismatch')
    err.status = 400
    err.code = 'invalid_grant'
    throw err
  }
  if (!verifyPkce(codeVerifier, payload.code_challenge, payload.code_challenge_method)) {
    const err = new Error('PKCE verification failed')
    err.status = 400
    err.code = 'invalid_grant'
    throw err
  }

  const expectedResource = payload.aud || mcpResourceUrl(req)
  if (resource && resource !== expectedResource) {
    const err = new Error('resource mismatch')
    err.status = 400
    err.code = 'invalid_target'
    throw err
  }

  return issueTokenPair({
    clientId,
    resource: expectedResource,
    scope: payload.scope,
    req,
  })
}

export function exchangeRefreshToken(body, req) {
  const { refresh_token: refreshToken, client_id: clientId, resource } = body || {}
  const payload = verifyJwt(refreshToken)
  if (!payload || payload.typ !== 'refresh') {
    const err = new Error('Invalid or expired refresh token')
    err.status = 400
    err.code = 'invalid_grant'
    throw err
  }
  if (clientId && payload.client_id !== clientId) {
    const err = new Error('client_id mismatch')
    err.status = 400
    err.code = 'invalid_grant'
    throw err
  }
  const expectedResource = payload.aud || mcpResourceUrl(req)
  if (resource && resource !== expectedResource) {
    const err = new Error('resource mismatch')
    err.status = 400
    err.code = 'invalid_target'
    throw err
  }
  return issueTokenPair({
    clientId: payload.client_id,
    resource: expectedResource,
    scope: payload.scope,
    req,
  })
}

export function registerClient(body, req) {
  const redirectUris = Array.isArray(body?.redirect_uris) ? body.redirect_uris.filter(Boolean) : []
  if (redirectUris.length === 0) {
    const err = new Error('redirect_uris is required')
    err.status = 400
    err.code = 'invalid_client_metadata'
    throw err
  }
  for (const uri of redirectUris) {
    if (!isAllowedChatGptRedirect(uri) && !isLoopbackRedirect(uri)) {
      try {
        const u = new URL(uri)
        if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad')
      } catch {
        const err = new Error(`Invalid redirect_uri: ${uri}`)
        err.status = 400
        err.code = 'invalid_redirect_uri'
        throw err
      }
    }
  }

  const now = Math.floor(Date.now() / 1000)
  const token = signJwt({
    typ: 'dcr_client',
    iss: publicBaseUrl(req),
    redirect_uris: redirectUris,
    client_name: body?.client_name || 'MCP Client',
    token_endpoint_auth_method: 'none',
    iat: now,
    // Long-lived registration artifact (still rotatable by changing MCP_OAUTH_SECRET / APP_PIN).
    exp: now + 60 * 60 * 24 * 365 * 5,
  })

  return {
    client_id: `lm_dcr.${token}`,
    client_id_issued_at: now,
    client_name: body?.client_name || 'MCP Client',
    redirect_uris: redirectUris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    code_challenge_methods: ['S256'],
  }
}

export function authorizeHtml({ error, clientId, redirectUri, state, resource, codeChallenge, codeChallengeMethod, scope, responseType }) {
  const errBlock = error
    ? `<p style="color:#b91c1c;margin:0 0 1rem">${escapeHtml(error)}</p>`
    : ''
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Life Manager — Connect MCP</title>
  <style>
    :root { color-scheme: light; }
    body { font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif; margin: 0; background: #f4f4f5; color: #18181b; }
    main { max-width: 28rem; margin: 4rem auto; padding: 1.5rem; background: #fff; border: 1px solid #e4e4e7; border-radius: 12px; }
    h1 { font-size: 1.25rem; margin: 0 0 0.5rem; }
    p { line-height: 1.45; color: #3f3f46; }
    label { display: block; font-size: 0.875rem; font-weight: 600; margin-bottom: 0.35rem; }
    input[type=password], input[type=text] { width: 100%; box-sizing: border-box; padding: 0.65rem 0.75rem; border: 1px solid #d4d4d8; border-radius: 8px; font-size: 1rem; }
    button { margin-top: 1rem; width: 100%; padding: 0.7rem 1rem; border: 0; border-radius: 8px; background: #18181b; color: #fff; font-weight: 600; cursor: pointer; }
    button:hover { background: #27272a; }
    .meta { font-size: 0.8rem; color: #71717a; margin-top: 1rem; word-break: break-all; }
  </style>
</head>
<body>
  <main>
    <h1>Connect Life Manager</h1>
    <p>Enter your Life Manager passcode to let ChatGPT (or another MCP client) use your tasks and gym tools.</p>
    ${errBlock}
    <form method="post" action="/api/oauth/authorize">
      <input type="hidden" name="client_id" value="${escapeHtml(clientId || '')}" />
      <input type="hidden" name="redirect_uri" value="${escapeHtml(redirectUri || '')}" />
      <input type="hidden" name="state" value="${escapeHtml(state || '')}" />
      <input type="hidden" name="resource" value="${escapeHtml(resource || '')}" />
      <input type="hidden" name="scope" value="${escapeHtml(scope || SCOPE)}" />
      <input type="hidden" name="response_type" value="${escapeHtml(responseType || 'code')}" />
      <input type="hidden" name="code_challenge" value="${escapeHtml(codeChallenge || '')}" />
      <input type="hidden" name="code_challenge_method" value="${escapeHtml(codeChallengeMethod || 'S256')}" />
      <label for="pin">Passcode</label>
      <input id="pin" name="pin" type="password" autocomplete="current-password" required autofocus />
      <button type="submit">Allow access</button>
    </form>
    <p class="meta">This does not change Claude Bearer / PIN connectors. It only issues an OAuth token for this client.</p>
  </main>
</body>
</html>`
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}
