const { createServer } = require('node:http')
const { setTimeout: wait } = require('node:timers/promises')
const { createHash, randomBytes, randomUUID } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const issuer = 'https://auth.openai.com'
const resource = 'https://api.openai.com/v1'
const grok = 'https://api.grok.com/v1'
const grokSubscription = 'https://cli-chat-proxy.grok.com/v1'
// Shared public Grok Build device client. No client secret or CLI credentials.
const grokClient = 'b1a00492-073a-47ea-816f-4c329264a828'
const permission = 'chatgpt.tokens.use.direct'
const secret = () => randomBytes(32).toString('base64url')

async function form(endpoint, values, signal, xai = false) {
  const base = xai ? 'https://auth.x.ai/oauth2/' : issuer + '/api/accounts/oauth/'
  const res = await fetch(base + endpoint, {
    method: 'POST',
    redirect: 'error',
    signal,
    body: new URLSearchParams(values),
  })
  if (xai && !res.ok) {
    const { error } = await res.json().catch(() => ({}))
    if (values.device_code && ['authorization_pending', 'slow_down'].includes(error))
      return { error }
    if (error === 'access_denied') throw Error('Grok sign-in was declined.')
    if (error === 'expired_token') throw Error('The Grok code expired. Sign in again.')
    throw Error('Grok authorization failed. Reconnect in Settings.')
  }
  if (!res.ok) throw Error('ChatGPT authorization failed. Reconnect in Settings.')
  if (endpoint !== 'revoke') return res.json()
}

async function authorizeGrok(open, showCode, signal) {
  const device = await form(
    'device/code',
    {
      client_id: grokClient,
      scope: 'openid offline_access grok-cli:access api:access',
    },
    signal,
    true,
  )
  const url = URL.parse(device.verification_uri_complete || device.verification_uri)
  if (
    !url ||
    !['https://accounts.x.ai', 'https://auth.x.ai'].includes(url.origin) ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    !device.device_code ||
    !device.user_code ||
    !(device.expires_in > 0)
  )
    throw Error('Grok returned invalid sign-in details.')
  signal.throwIfAborted()
  signal = AbortSignal.any([
    signal,
    AbortSignal.timeout(Math.min(300000, device.expires_in * 1000)),
  ])
  showCode(device.user_code)
  await open(url.href)
  let delay = Math.max(1, Number(device.interval) || 5) * 1000
  for (;;) {
    await wait(delay, undefined, { signal })
    const tokens = await form(
      'token',
      {
        client_id: grokClient,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        device_code: device.device_code,
      },
      signal,
      true,
    )
    if (!tokens.error) return session(tokens, { client: grokClient, oauth: true })
    if (tokens.error === 'slow_down') delay += 5000
    else if (tokens.error !== 'authorization_pending') throw Error('Grok sign-in failed.')
  }
}

// The callback only accepts this attempt's state on a temporary IPv4 loopback listener.
async function authorize(open, host, prior, signal) {
  const state = secret(),
    nonce = secret(),
    verifier = secret()
  let redirect
  const server = createServer()
  try {
    const grant = await new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(Error('Sign-in cancelled or timed out.')), {
        once: true,
      })
      server.on('error', reject)
      server.on('request', (req, res) => {
        if (!req.url.startsWith('/auth/callback?')) return res.writeHead(400).end()
        const url = new URL(issuer + req.url)
        if (
          req.method !== 'GET' ||
          req.headers.host !== new URL(redirect).host ||
          url.pathname !== '/auth/callback' ||
          url.searchParams.get('state') !== state
        )
          return res.writeHead(400).end()
        res.writeHead(200, {
          'Content-Type': 'text/plain',
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
        })
        res.end('Return to Prompi to check sign-in. You can close this tab.')
        resolve(url.searchParams)
      })
      server.listen(0, '127.0.0.1', () => {
        redirect = 'http://127.0.0.1:' + server.address().port + '/auth/callback'
        const params = new URLSearchParams({
          client_id: prior?.client || 'dynamic_agent_client',
          ...(prior ? {} : { agent_name_hint: 'Prompi' }),
          ext_agent_host_id: host,
          redirect_uri: redirect,
          response_type: 'code',
          resource,
          scope: 'openid profile email offline_access resource.invoke ' + permission,
          nonce,
          state,
          code_challenge_method: 'S256',
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        })
        open(issuer + '/api/accounts/authorize?' + params).catch(reject)
      })
    })
    server.close()
    const client = grant.get('client_id') || prior?.client
    if (
      !grant.get('code') ||
      grant.has('error') ||
      !client ||
      client === 'dynamic_agent_client' ||
      (prior && prior.client !== client)
    )
      throw Error('Sign-in was declined or incomplete.')
    const tokens = await form(
      'token',
      {
        grant_type: 'authorization_code',
        client_id: client,
        resource,
        code: grant.get('code'),
        code_verifier: verifier,
        redirect_uri: redirect,
      },
      signal,
    )
    const { createRemoteJWKSet, jwtVerify } = await import('jose')
    const keys = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json'))
    const { payload } = await jwtVerify(tokens.id_token, keys, {
      issuer,
      audience: client,
      requiredClaims: ['exp', 'sub', 'nonce'],
    })
    if (payload.nonce !== nonce || (prior && prior.sub !== payload.sub))
      throw Error('Account verification failed.')
    return session(tokens, { client, sub: payload.sub })
  } finally {
    server.close()
    server.closeAllConnections()
  }
}
function session(tokens, prior) {
  const scope = tokens.scope ?? prior.scope
  const allowed = prior.oauth
    ? !scope || scope.split(' ').includes('api:access')
    : scope?.split(' ').includes(permission)
  if (!allowed || !tokens.access_token || !(tokens.expires_in > 0))
    throw Error(
      prior.oauth
        ? 'Grok did not grant model access.'
        : 'This ChatGPT account did not grant model access.',
    )
  return {
    ...prior,
    scope,
    token: tokens.access_token,
    refresh: tokens.refresh_token || prior.refresh,
    expires: Date.now() + tokens.expires_in * 1000,
  }
}
async function catalog(base, token, signal) {
  const response = await fetch(base + '/models', {
    headers: { Authorization: 'Bearer ' + token },
    signal,
    redirect: 'error',
  })
  if (!response.ok && base === grokSubscription)
    throw Error('Grok could not verify subscription access. Check your plan or use an API key.')
  if (!response.ok) throw Error('Could not verify model access. Check the account or API key.')
  const result = await response.json()
  const { models, data } = result
  const choices =
    base !== resource
      ? (Array.isArray(result) ? result : (data ?? models ?? []))
          .map((m) => m.id ?? m.model ?? m)
          .filter(
            (id) =>
              typeof id === 'string' &&
              /^grok-/i.test(id) &&
              !/image|video|imagine|voice|audio|realtime|tts|embed|multi-agent/i.test(id),
          )
          .sort()
          .reverse()
      : models.filter((m) => m.visibility === 'list').map((m) => m.slug)
  if (!choices.length) throw Error('No chat models are available for this account.')
  return choices
}
function accounts({ directory, safeStorage, open, showCode }) {
  const file = path.join(directory, 'assistant.bin')
  let data = {},
    login
  function store(next) {
    if (
      !safeStorage.isEncryptionAvailable() ||
      (process.platform === 'linux' && safeStorage.getSelectedStorageBackend?.() === 'basic_text')
    )
      throw Error('Unlock the operating system credential store first.')
    const encrypted = safeStorage.encryptString(JSON.stringify(next))
    fs.writeFileSync(file + '.tmp', encrypted, { mode: 0o600 })
    fs.renameSync(file + '.tmp', file)
    data = next
  }
  function load() {
    if (fs.existsSync(file)) data = JSON.parse(safeStorage.decryptString(fs.readFileSync(file)))
  }
  function status() {
    return {
      chatgpt: data.chatgpt?.models,
      grok: data.grok?.models,
      grokOAuth: !!data.grok?.oauth,
      registered: !!data.registration,
    }
  }
  async function manage(action, value) {
    if (action === 'cancel') {
      login?.abort()
      return
    }
    if (action === 'console') return open('https://console.x.ai/')
    if (login) throw Error('Finish the pending connection first.')
    load()
    if (action === 'status') return status()
    login = new AbortController()
    const signal = AbortSignal.any([
      login.signal,
      AbortSignal.timeout(action === 'grokOAuth' ? 300000 : 180000),
    ])
    try {
      if (action === 'chatgpt' || action === 'newAccount') {
        if (!data.host) store({ ...data, host: 'urn:uuid:' + randomUUID() })
        const account = await authorize(
          open,
          data.host,
          action === 'chatgpt' ? data.registration : null,
          signal,
        )
        account.models = await catalog(resource, account.token, signal)
        signal.throwIfAborted()
        store({
          ...data,
          chatgpt: account,
          registration: { client: account.client, sub: account.sub },
        })
      } else if (action === 'grokOAuth') {
        const account = await authorizeGrok(open, showCode, signal)
        account.models = await catalog(grokSubscription, account.token, signal)
        signal.throwIfAborted()
        store({ ...data, grok: account })
      } else if (action === 'grok') {
        const token = value.trim()
        if (!token || /\s/.test(token)) throw Error('Enter your xAI API key.')
        const models = await catalog(grok, token, signal)
        signal.throwIfAborted()
        store({ ...data, grok: { token, models } })
      } else if (action === 'disconnect' && ['grok', 'chatgpt'].includes(value)) {
        const old = data[value]
        store({ ...data, [value]: undefined })
        if (old?.refresh || old?.oauth)
          await form(
            'revoke',
            {
              client_id: old.client,
              token: old.refresh || old.token,
              token_type_hint: old.refresh ? 'refresh_token' : 'access_token',
            },
            AbortSignal.timeout(8000),
            old.oauth,
          ).catch(() => {
            throw Error('Signed out locally. Could not revoke the session online.')
          })
      }
      return status()
    } catch (error) {
      if (action === 'grokOAuth' && (signal.aborted || error.name === 'AbortError'))
        throw Error(
          login.signal.aborted ? 'Grok sign-in cancelled.' : 'Grok sign-in timed out. Try again.',
        )
      throw error
    } finally {
      login = null
    }
  }
  async function credentials(provider, model, signal) {
    const account = data[provider]
    if (!['chatgpt', 'grok'].includes(provider) || !account?.models.includes(model))
      throw Error('Connect a model in Settings.')
    if ((provider === 'chatgpt' || account.oauth) && account.expires < Date.now() + 60000) {
      if (!account.refresh)
        throw Error(
          account.oauth ? 'Reconnect Grok in Settings.' : 'Reconnect ChatGPT in Settings.',
        )
      const tokens = await form(
        'token',
        {
          grant_type: 'refresh_token',
          ...(account.oauth ? {} : { resource }),
          client_id: account.client,
          refresh_token: account.refresh,
        },
        signal,
        account.oauth,
      )
      signal.throwIfAborted()
      store({ ...data, [provider]: session(tokens, account) })
    }
    const base = provider === 'chatgpt' ? resource : account.oauth ? grokSubscription : grok
    return { base, token: data[provider].token }
  }
  return { manage, status, credentials, cancel: () => login?.abort() }
}
module.exports = { accounts, authorize }
