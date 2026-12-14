import cookie from '@fastify/cookie'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as oidc from 'openid-client'
import type { WebSocket } from 'ws'
import { Accounts, loginSeconds, sessionSeconds } from './accounts.js'

const sockets = new Map<string, Set<WebSocket>>()

export function bindSocket(req: FastifyRequest, socket: WebSocket) {
  const session = req.session
  if (!session) return
  const peers = sockets.get(session.digest) ?? new Set<WebSocket>()
  sockets.set(session.digest, peers)
  peers.add(socket)
  const timer = setTimeout(() => socket.close(4001, 'Session expirée'), Math.max(0, session.until - Date.now()))
  timer.unref()
  socket.once('close', () => {
    clearTimeout(timer)
    peers.delete(socket)
    if (!peers.size) sockets.delete(session.digest)
  })
}

const loopback = (host: string) => ['localhost', '127.0.0.1', '[::1]', '::1'].includes(host)

function origin(value: string) {
  const url = new URL(value)
  if (url.origin !== value.replace(/\/$/, '') || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback(url.hostname)))) {
    throw new Error('Origine OIDC invalide. Utilisez une origine HTTPS sans chemin.')
  }
  return url.origin
}

export function authConfig(host: string) {
  const env = process.env
  const mode = env.VULCAIN_AUTH
  const configured = env.VULCAIN_OIDC_ISSUER || env.VULCAIN_OIDC_CLIENT_ID || env.VULCAIN_OIDC_CLIENT_SECRET || env.VULCAIN_PUBLIC_URL
  if (!configured && (mode === 'local' || (!mode && loopback(host)))) return
  const secret = env.VULCAIN_OIDC_CLIENT_SECRET?.trim()
  const client = env.VULCAIN_OIDC_CLIENT_ID?.trim()
  if (mode !== 'oidc' || !env.VULCAIN_OIDC_ISSUER || !env.VULCAIN_PUBLIC_URL || !client || !secret) {
    throw new Error('Configuration de connexion incomplète. Configurez OIDC ou choisissez explicitement le mode local isolé.')
  }
  const issuer = origin(env.VULCAIN_OIDC_ISSUER)
  const site = origin(env.VULCAIN_PUBLIC_URL)
  if (issuer.startsWith('http:') && !site.startsWith('http:')) throw new Error('Émetteur HTTPS requis.')
  return { issuer, site, secret, client }
}

function destination(target: unknown) {
  return typeof target === 'string' && /^(?:\/notes|\/(?:#(?:program|library|sequence\/[a-f0-9-]{36}\/(?:discussion|plan|course)))?)$/.test(target) ? target : '/'
}

export async function registerAuth(app: FastifyInstance, host: string) {
  const config = authConfig(host)
  app.get('/healthz', async () => ({ ok: true }))
  app.addHook('onRequest', async (req, reply) => {
    reply.header('x-content-type-options', 'nosniff').header('referrer-policy', 'no-referrer')
    if (req.routeOptions.url?.startsWith('/api/') || req.routeOptions.url?.startsWith('/auth/')) reply.header('cache-control', 'private, no-store')
  })
  if (!config) {
    app.get('/api/session', async () => ({ mode: 'local', user: null }))
    return
  }
  await app.register(cookie)
  const { issuer, client, secret, site } = config
  const accounts = new Accounts(issuer, client)
  app.addHook('onClose', async () => accounts.close())
  const secure = site.startsWith('https:')
  const sessionName = `${secure ? '__Host-' : ''}vulcain`
  const flowName = `${sessionName}-login`
  const options = { path: '/', httpOnly: true, secure, sameSite: 'lax' as const }
  const callback = `${site}/auth/callback`
  let cached: Promise<oidc.Configuration> | undefined
  const discover = () => cached ??= oidc.discovery(new URL(issuer), client, undefined, oidc.ClientSecretBasic(secret), {
    timeout: 10, execute: issuer.startsWith('http:') ? [oidc.allowInsecureRequests, oidc.enableNonRepudiationChecks] : [oidc.enableNonRepudiationChecks]
  }).catch(e => { cached = undefined; throw e })
  const logout = (req: FastifyRequest) => {
    const session = accounts.session(req.cookies[sessionName])
    if (!session) return
    accounts.logout(session)
    for (const socket of sockets.get(session.digest) ?? []) socket.close(4001, 'Déconnexion')
  }
  app.get('/api/health/ready', async (_req, reply) => {
    try {
      await discover()
      return { ready: true }
    } catch {
      return reply.code(503).send({ ready: false })
    }
  })
  app.get('/auth/login', async (req, reply) => {
    try {
      const provider = await discover()
      const verifier = oidc.randomPKCECodeVerifier()
      const state = oidc.randomState()
      const nonce = oidc.randomNonce()
      const target = destination((req.query as { returnTo?: string }).returnTo)
      const url = oidc.buildAuthorizationUrl(provider, {
        response_type: 'code', scope: 'openid profile email', redirect_uri: callback, state, nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier), code_challenge_method: 'S256'
      })
      const flow = accounts.begin({ state, nonce, verifier, destination: target })
      return reply.setCookie(flowName, flow, { ...options, maxAge: loginSeconds }).redirect(url.href)
    } catch {
      return reply.redirect('/?auth=unavailable')
    }
  })
  app.get('/auth/callback', async (req, reply) => {
    reply.clearCookie(flowName, options)
    const pending = accounts.consume(req.cookies[flowName] ?? '')
    if (!pending) return reply.redirect('/?auth=expired')
    try {
      const provider = await discover()
      const current = new URL(callback)
      current.search = new URL(req.url, site).search
      const tokens = await oidc.authorizationCodeGrant(provider, current, {
        pkceCodeVerifier: pending.verifier, expectedState: pending.state, expectedNonce: pending.nonce, idTokenExpected: true
      })
      const subject = tokens.claims()?.sub
      if (!subject) return reply.redirect('/?auth=failed')
      const profile = await oidc.fetchUserInfo(provider, tokens.access_token, subject)
      const name = profile.name || profile.preferred_username || 'Mon compte'
      const token = accounts.signIn(subject, name, profile.email)
      logout(req)
      return reply.setCookie(sessionName, token, { ...options, maxAge: sessionSeconds }).redirect(pending.destination, 303)
    } catch (err) {
      console.warn('[oidc] callback failed', err instanceof oidc.ClientError ? err.code : 'identity', err instanceof Error && err.cause instanceof Response ? err.cause.status : '')
      return reply.redirect('/?auth=failed')
    }
  })

  app.addHook('onRequest', async (req, reply) => {
    const route = req.routeOptions.url
    if (route === '/mcp') {
      req.accounts = accounts
      if (req.headers.origin && req.headers.origin !== site) return reply.code(403).send({ error: 'Origine refusée.' })
      return
    }
    if (route === '/api/health/ready' || (!route?.startsWith('/api/') && route !== '/auth/logout')) return
    const session = accounts.session(req.cookies[sessionName])
    if (route === '/api/session' && !session) return
    if (!session) return reply.code(401).send({ error: 'Reconnectez-vous à Vulcain.' })
    const write = req.ws || !['GET', 'HEAD'].includes(req.method)
    if ((write || req.headers.origin) && req.headers.origin !== site) return reply.code(403).send({ error: 'Origine refusée.' })
    const marker = req.headers['x-vulcain-session'] ?? (req.ws ? req.headers['sec-websocket-protocol'] : undefined)
    if ((write || marker) && marker !== session.marker) return reply.code(401).send({ error: 'Session modifiée. Rechargez la page.' })
    req.session = session
    req.accounts = accounts
    req.account = accounts.account(session.owner)
  })

  app.get('/api/session', async req => ({
    mode: 'oidc', user: req.account?.user ?? null, marker: req.session?.marker, until: req.session?.until
  }))
  app.post('/auth/logout', async (req, reply) => {
    logout(req)
    return reply.clearCookie(sessionName, options).clearCookie(flowName, options).send({ ok: true, signOut: `${issuer}/logout` })
  })
  app.get('/api/agent-keys', async req => ({ keys: accounts.keys(req.session!.owner) }))
  app.post('/api/agent-keys', async (req, reply) => {
    const name = (req.body as { name?: string })?.name
    if (typeof name !== 'string' || !name.trim() || name.length > 60) return reply.code(400).send({ error: 'Nom requis (60 caractères maximum).' })
    const owner = req.session!.owner
    if (accounts.keys(owner).length >= 10) return reply.code(409).send({ error: 'Révoquez une clé avant d’en créer une autre.' })
    return accounts.issue(owner, name.trim())
  })
  app.delete('/api/agent-keys/:id', async req => {
    accounts.revoke(req.session!.owner, (req.params as { id: string }).id)
    return { ok: true }
  })
}
