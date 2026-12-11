/**
 * OAuth 2.1 endpoints for ChatGPT custom MCP plugins.
 * Mounted publicly (PIN-exempt). Claude Bearer auth is unchanged on /api/mcp.
 *
 * Discovery URLs are advertised as /.well-known/... ; on Vercel those rewrite to
 * /api/.well-known/... so both path prefixes are registered.
 */
import { Router } from 'express'
import {
  assertClientRedirect,
  authorizationServerMetadata,
  authorizeHtml,
  createAuthorizationCode,
  exchangeAuthorizationCode,
  exchangeRefreshToken,
  mcpResourceUrl,
  pinMatches,
  protectedResourceMetadata,
  publicBaseUrl,
  registerClient,
} from '../lib/mcpOauth.js'

const router = Router()

function oauthError(res, status, code, message) {
  return res.status(status).json({ error: code, error_description: message })
}

function authFields(src = {}) {
  return {
    clientId: src.client_id,
    redirectUri: src.redirect_uri,
    state: src.state,
    resource: src.resource,
    scope: src.scope,
    responseType: src.response_type || 'code',
    codeChallenge: src.code_challenge,
    codeChallengeMethod: src.code_challenge_method || 'S256',
  }
}

function mountDiscovery(path, handler) {
  router.get(path, handler)
  router.get(`/api${path}`, handler)
}

const sendProtectedResource = (req, res) => {
  res.json(protectedResourceMetadata(req))
}

const sendAuthorizationServer = (req, res) => {
  res.json(authorizationServerMetadata(req))
}

mountDiscovery('/.well-known/oauth-protected-resource', sendProtectedResource)
mountDiscovery('/.well-known/oauth-protected-resource/api/mcp', sendProtectedResource)
mountDiscovery('/.well-known/oauth-authorization-server', sendAuthorizationServer)
mountDiscovery('/.well-known/openid-configuration', sendAuthorizationServer)

router.get('/api/oauth/authorize', async (req, res) => {
  const fields = authFields(req.query)
  try {
    if (fields.responseType !== 'code') {
      return res.status(400).type('html').send(authorizeHtml({ error: 'response_type must be code', ...fields }))
    }
    if (!fields.codeChallenge || fields.codeChallengeMethod !== 'S256') {
      return res
        .status(400)
        .type('html')
        .send(authorizeHtml({ error: 'PKCE S256 code_challenge is required', ...fields }))
    }
    await assertClientRedirect(fields.clientId, fields.redirectUri)
    res.type('html').send(
      authorizeHtml({
        ...fields,
        resource: fields.resource || mcpResourceUrl(req),
      }),
    )
  } catch (err) {
    res
      .status(err.status || 400)
      .type('html')
      .send(authorizeHtml({ error: err.message || 'Authorization request failed', ...fields }))
  }
})

router.post('/api/oauth/authorize', async (req, res) => {
  const fields = authFields(req.body || {})
  const pin = req.body?.pin
  try {
    if (fields.responseType !== 'code') {
      return res.status(400).type('html').send(authorizeHtml({ error: 'response_type must be code', ...fields }))
    }
    if (!fields.codeChallenge || fields.codeChallengeMethod !== 'S256') {
      return res.status(400).type('html').send(authorizeHtml({ error: 'PKCE S256 is required', ...fields }))
    }
    await assertClientRedirect(fields.clientId, fields.redirectUri)
    if (!pinMatches(pin)) {
      return res
        .status(401)
        .type('html')
        .send(authorizeHtml({ error: 'Incorrect passcode', ...fields, resource: fields.resource || mcpResourceUrl(req) }))
    }

    const resource = fields.resource || mcpResourceUrl(req)
    const code = createAuthorizationCode({
      clientId: fields.clientId,
      redirectUri: fields.redirectUri,
      codeChallenge: fields.codeChallenge,
      codeChallengeMethod: fields.codeChallengeMethod,
      resource,
      scope: fields.scope || 'mcp',
      req,
    })

    const target = new URL(fields.redirectUri)
    target.searchParams.set('code', code)
    target.searchParams.set('iss', publicBaseUrl(req))
    if (fields.state) target.searchParams.set('state', fields.state)
    return res.redirect(302, target.toString())
  } catch (err) {
    return res
      .status(err.status || 400)
      .type('html')
      .send(authorizeHtml({ error: err.message || 'Authorization failed', ...fields }))
  }
})

router.post('/api/oauth/token', async (req, res) => {
  const body = req.body || {}
  try {
    if (body.grant_type === 'authorization_code') {
      return res.json(exchangeAuthorizationCode(body, req))
    }
    if (body.grant_type === 'refresh_token') {
      return res.json(exchangeRefreshToken(body, req))
    }
    return oauthError(res, 400, 'unsupported_grant_type', 'Use authorization_code or refresh_token')
  } catch (err) {
    return oauthError(res, err.status || 400, err.code || 'invalid_request', err.message || 'Token request failed')
  }
})

router.post('/api/oauth/register', async (req, res) => {
  try {
    return res.status(201).json(registerClient(req.body || {}, req))
  } catch (err) {
    return oauthError(res, err.status || 400, err.code || 'invalid_client_metadata', err.message || 'Registration failed')
  }
})

export default router
