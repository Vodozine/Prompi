import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPair, exportJWK, SignJWT } from 'jose'
import { createHash } from 'node:crypto'
import { accounts, authorize } from '../desktop/accounts.cjs'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createAssistant } from '../desktop/assistant.cjs'

test('Browser login validates callback state, PKCE, account and granted scope', async (t) => {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const key = await exportJWK(publicKey)
  const local = globalThis.fetch
  const issuer = 'https://auth.openai.com'
  const client = 'test_client'
  let params
  let scope = 'openid chatgpt.tokens.use.direct'
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url) === issuer + '/.well-known/jwks.json') return Response.json({ keys: [key] })
    assert.equal(String(url), issuer + '/api/accounts/oauth/token')
    const { body } = options
    assert.equal(body.get('client_id'), client)
    assert.equal(body.get('redirect_uri'), params.get('redirect_uri'))
    assert.equal(
      createHash('sha256').update(body.get('code_verifier')).digest('base64url'),
      params.get('code_challenge'),
    )
    const id_token = await new SignJWT({ nonce: params.get('nonce') })
      .setSubject('user')
      .setIssuer(issuer)
      .setAudience(client)
      .setProtectedHeader({ alg: 'RS256' })
      .setExpirationTime('5m')
      .sign(privateKey)
    return Response.json({ scope, access_token: 'test-token', expires_in: 3600, id_token })
  })
  const open = async (link) => {
    params = new URL(link).searchParams
    const redirect = params.get('redirect_uri')
    assert.equal(new URL(redirect).hostname, '127.0.0.1')
    assert.equal((await local(redirect + '?state=wrong')).status, 400)
    const response = await local(
      redirect + '?code=test&state=' + params.get('state') + '&client_id=' + client,
    )
    assert.ok(response.ok)
  }
  const signIn = (prior) => authorize(open, 'test-host', prior, AbortSignal.timeout(5000))
  assert.equal((await signIn()).sub, 'user')
  await assert.rejects(signIn({ client, sub: 'other' }), /verification/)
  scope = 'openid'
  await assert.rejects(signIn(), /grant model access/)
})
test('Grok device login validates the browser destination, polls, refreshes and revokes', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'prompi-grok-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const options = {
    directory,
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (value) => Buffer.from(value),
      decryptString: (buf) => buf.toString(),
    },
    open: async (url) => assert.equal(url, 'https://accounts.x.ai/device'),
    showCode: (code) => assert.equal(code, 'ABCD'),
  }
  const base = 'https://cli-chat-proxy.grok.com/v1'
  const auth = 'https://auth.x.ai/oauth2/'
  let verification_uri = 'https://accounts.x.ai.example.org/device'
  let polls = 0,
    revoked = false
  t.mock.method(globalThis, 'fetch', async (url, { body, headers, redirect }) => {
    assert.equal(redirect, 'error')
    if (url === base + '/models') {
      assert.equal(headers.Authorization, 'Bearer initial')
      return Response.json({ data: [{ id: 'grok-4.7' }, { id: 'grok-imagine-image' }] })
    }
    assert.ok(body.get('client_id'))
    if (url === auth + 'device/code')
      return Response.json({
        verification_uri,
        device_code: 'private',
        user_code: 'ABCD',
        interval: 1,
        expires_in: 600,
      })
    if (url === auth + 'revoke') {
      assert.equal(body.get('token'), 'rotated')
      revoked = true
      return new Response(null, { status: 204 })
    }
    assert.equal(url, auth + 'token')
    if (body.get('grant_type') === 'refresh_token') {
      assert.equal(body.get('refresh_token'), 'refresh')
      assert.equal(body.has('resource'), false)
      return Response.json({ access_token: 'renewed', refresh_token: 'rotated', expires_in: 3600 })
    }
    assert.equal(body.get('grant_type'), 'urn:ietf:params:oauth:grant-type:device_code')
    assert.equal(body.get('device_code'), 'private')
    if (!polls++) return Response.json({ error: 'authorization_pending' }, { status: 400 })
    return Response.json({
      access_token: 'initial',
      refresh_token: 'refresh',
      scope: 'api:access',
      expires_in: 30,
    })
  })
  const a = accounts(options)
  await assert.rejects(a.manage('grokOAuth'), /invalid sign-in/)
  verification_uri = 'https://accounts.x.ai/device'
  const state = await a.manage('grokOAuth')
  assert.deepEqual(state.grok, ['grok-4.7'])
  assert.ok(state.grokOAuth)
  assert.doesNotMatch(JSON.stringify(state), /initial|refresh|private/)
  const b = accounts(options)
  await b.manage('status')
  const renewed = await b.credentials('grok', 'grok-4.7', AbortSignal.timeout(1000))
  assert.deepEqual(renewed, { base, token: 'renewed' })
  assert.equal((await b.manage('disconnect', 'grok')).grok, undefined)
  assert.ok(revoked)
})
test('Assistant accepts only the current session, restricts reads and rejects stale calls', async (t) => {
  const assistant = createAssistant({
    status: () => ({ chatgpt: ['demo'] }),
    credentials: () => ({ base: 'https://api.openai.com/v1', token: 'test' }),
  })
  const start = () => assistant.handle('open', { provider: 'chatgpt', model: 'demo' })
  const first = await start()
  const id = await start()
  await assert.rejects(assistant.handle('lyrics', { id: first, query: 'x' }), /closed/)
  let count = 0
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const request = JSON.parse(init.body)
    assert.equal(request.stream, true)
    assert.equal(request.store, false)
    if (count) assert.match(init.body, /access is turned off/)
    const text = count++ ? 'No project data.' : JSON.stringify({ action: 'read', target: 'show' })
    return new Response(
      'data: ' +
        JSON.stringify({ type: 'response.output_text.delta', delta: text }) +
        '\n\ndata: {"type":"response.completed"}\n\n',
    )
  })
  const result = await assistant.handle('chat', { id, prompt: 'Read the show', attachments: [] })
  assert.equal(result.message, 'No project data.')
  assistant.close()
  await assert.rejects(assistant.handle('chat', { id }), /closed/)
})
