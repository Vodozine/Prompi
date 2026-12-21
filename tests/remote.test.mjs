import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRemote } from '../desktop/remote.cjs'
import { validateChanges } from '../ui/remote-host.mjs'
import { demo } from '../ui/model.mjs'

test('Local remote requires an invitation, limits requests to its origin and releases the port', async (t) => {
  const address = '127.0.0.1'
  const server = createRemote(
    (id, body) => server.reply(id, { ok: body.changes.playing }),
    () => [{ address, name: 'test' }],
  )
  t.after(() => server.stop())
  assert.equal((await server.settings()).url, undefined)
  await assert.rejects(server.settings('start', '0.0.0.0'))
  const { url } = await server.settings('start', address)
  const { origin, hash } = new URL(url)
  const post = (endpoint, data, token, source = origin) =>
    fetch(origin + endpoint, {
      method: 'POST',
      headers: {
        Origin: source,
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    })
  const home = await fetch(origin)
  assert.ok(home.ok)
  assert.ok(!(await home.text()).includes(hash.slice(1)))
  for (const path of [
    '/remote-host.mjs',
    '/main.cjs',
    '/session.json',
    '/assets/qrcode.mjs',
    '/package.json',
  ])
    assert.equal((await fetch(origin + path)).status, 404)
  const body = { changes: { playing: true } }
  assert.equal((await post('/control', body)).status, 401)
  const invite = { code: hash.slice(1) }
  assert.equal((await post('/pair', invite, null, 'https://example.com')).status, 403)
  assert.equal((await post('/pair', { code: 'other' })).status, 401)
  const { key } = await (await post('/pair', invite)).json()
  assert.ok(key)
  assert.equal((await post('/pair', invite)).status, 401)
  assert.equal((await server.settings()).count, 1)
  assert.equal((await server.settings()).url, null)
  assert.equal((await post('/control', body, key, 'null')).status, 403)
  assert.deepEqual(await (await post('/control', body, key)).json(), { ok: true })
  const next = await server.settings('invite')
  assert.ok(next.url && next.url !== url)
  assert.ok(!JSON.stringify(next).includes(key))
  const second = await (
    await post('/pair', { code: new URL(next.url).hash.slice(1), tablet: true })
  ).json()
  const { devices } = await server.settings()
  assert.deepEqual(
    devices.map((d) => d.number),
    [1, 2],
  )
  assert.equal((await server.settings('remove', devices[0].id)).count, 1)
  assert.equal((await post('/control', body, key)).status, 401)
  assert.equal((await post('/control', body, second.key)).status, 200)
  assert.equal((await server.settings('remove', devices[0].id)).count, 1)
  assert.equal((await server.settings('remove', devices[1].id)).count, 0)
  assert.ok((await server.settings('invite')).url)
  await server.settings('stop')
  await assert.rejects(fetch(origin))
  const restarted = await server.settings('start', address)
  const fresh = new URL(restarted.url).origin
  assert.equal(
    (
      await fetch(fresh + '/control', {
        method: 'POST',
        headers: {
          Origin: fresh,
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + key,
        },
        body: '{}',
      })
    ).status,
    401,
  )
})

test('Remote updates allow only playback, visual settings and validated show data', () => {
  assert.deepEqual(
    validateChanges(
      {
        playing: true,
        position: 4,
        speed: 999,
        stage: 'yes',
        update: 'install',
        store: 'raw',
        prefs: { size: 42, arrowColor: 'red', midi: true, safeArea: 1000, flip: true },
      },
      1,
    ),
    {
      playing: true,
      position: 4,
      prefs: { size: 42, flip: true },
    },
  )
  const data = { documents: { set: demo() }, index: 0 }
  assert.equal(validateChanges(data, 0).documents.set.songs[0].title, 'Northern Lights')
  assert.throws(() => validateChanges({ ...data, index: 999 }, 0))
  data.documents.set.banner = 'https://example.com/image'
  assert.throws(() => validateChanges(data, 0))
})
