const http = require('node:http')
const os = require('node:os')
const { readFile } = require('node:fs/promises')
const path = require('node:path')
const { randomBytes } = require('node:crypto')

const token = () => randomBytes(32).toString('base64url')
// Display hints only. A browser's name never grants access.
function deviceName(agent = '', tablet) {
  if (/iPad/i.test(agent) || (tablet && /Macintosh/i.test(agent))) return 'iPad'
  if (/iPhone|iPod/i.test(agent)) return 'iPhone'
  if (/Android/i.test(agent)) return tablet ? 'Android tablet' : 'Android phone'
  return tablet ? 'Tablet' : 'Phone'
}
const maxBytes = 32 * 1024 * 1024
const files = new Set([
  'index.html',
  'style.css',
  'remote.css',
  'remote.mjs',
  'app.mjs',
  'model.mjs',
  'waves.svg',
  'reader.mjs',
  'markers.mjs',
  'song-jump.mjs',
  'chapters.mjs',
  'images.mjs',
  'pdf.mjs',
  'assets/logo.svg',
  'assets/wordmark.svg',
  'assets/icon.png',
  'assets/inter.woff2',
  'assets/icons.svg',
])
const types = {
  html: 'text/html',
  css: 'text/css',
  mjs: 'text/javascript',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
  png: 'image/png',
  wasm: 'application/wasm',
}
function networks() {
  const rows = []
  for (const [name, adapters] of Object.entries(os.networkInterfaces())) {
    for (const { address, family, internal } of adapters ?? []) {
      if (
        family === 'IPv4' &&
        !internal &&
        /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)
      )
        rows.push({ name, address })
    }
  }
  return rows.sort(
    (a, b) =>
      Number(/wi-?fi|ethernet|^en\d/i.test(b.name)) - Number(/wi-?fi|ethernet|^en\d/i.test(a.name)),
  )
}

async function body(req, limit) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw Error('Too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString())
}

// Each server lifetime has its own invitations, browser sessions and pending replies.
function createRemote(send, interfaces = networks) {
  let instance,
    serial = 0
  function stop() {
    const old = instance
    instance = undefined
    if (!old) return
    old.server.close()
    old.server.closeAllConnections()
    for (const complete of old.pending.values()) complete(null)
  }
  function reply(id, result) {
    instance?.pending.get(id)?.(result)
  }
  async function serve(session, req, res) {
    const { clients, host, pending } = session
    const done = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(data ?? {}))
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'",
    )
    if (instance !== session || !host || req.headers.host !== host) return done(403)
    if (req.method === 'GET') {
      const file = req.url === '/' ? 'index.html' : req.url.slice(1)
      if (
        !files.has(file) &&
        !/^assets\/pdf\/(?:[a-z_]+\/)?[\w.-]+\.(?:mjs|wasm|bcmap|pfb|ttf|icc)$/.test(file)
      )
        return done(404)
      const data = await readFile(path.join(__dirname, '../ui', file))
      res.writeHead(200, {
        'Content-Type': types[path.extname(file).slice(1)] || 'application/octet-stream',
      })
      return res.end(data)
    }
    if (
      req.method !== 'POST' ||
      req.headers.origin !== 'http://' + host ||
      req.headers['content-type'] !== 'application/json'
    )
      return done(403)
    if (req.url === '/pair') {
      const { code, tablet } = await body(req, 512)
      if (
        instance !== session ||
        !session.code ||
        session.code !== code ||
        Date.now() >= session.until
      )
        return done(401)
      session.code = null
      const key = token()
      clients.set(key, {
        id: ++serial,
        name: deviceName(req.headers['user-agent'], tablet === true),
        number: ++session.paired,
        lastSeen: Date.now(),
      })
      return done(200, { key, number: session.paired })
    }
    const key = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
    const client = clients.get(key)
    if (req.url !== '/control' || !client) return done(401)
    if (Number(req.headers['content-length']) > maxBytes) return done(413)
    const data = await body(req, maxBytes)
    if (!clients.has(key)) return done(401)
    if (instance !== session || pending.size >= 32) return done(503)
    client.lastSeen = Date.now()
    const id = ++serial
    const result = await new Promise((resolve) => {
      const timer = setTimeout(() => reply(id, null), 6000)
      pending.set(id, (value) => {
        clearTimeout(timer)
        pending.delete(id)
        resolve(value)
      })
      send(id, data)
    })
    if (!clients.has(key)) return done(401)
    done(result ? 200 : 503, result)
  }
  async function settings(action, value) {
    if (action === 'stop') stop()
    const options = interfaces()
    if (action === 'start') {
      const address = value
      if (instance || !options.some((o) => o.address === address))
        throw Error('Choose a local network.')
      const session = { clients: new Map(), paired: 0, pending: new Map(), address }
      const server = http.createServer(
        { requestTimeout: 15000, headersTimeout: 10000 },
        (req, res) => {
          serve(session, req, res).catch(() => {
            if (!res.headersSent) res.writeHead(400)
            res.end()
          })
        },
      )
      server.maxConnections = 48
      instance = session
      session.server = server
      await new Promise((resolve, reject) => {
        server.on('error', (err) => {
          if (instance === session) stop()
          reject(err)
        })
        server.listen(0, address, () => {
          session.host = address + ':' + server.address().port
          resolve()
        })
      })
    }
    const current = instance
    if (!current?.host) return { options }
    if (action === 'remove') {
      for (const [key, client] of current.clients) {
        if (client.id === value) current.clients.delete(key)
      }
    }
    if (action === 'start' || action === 'invite') {
      current.code = token()
      current.until = Date.now() + 300000
    }
    const invite = current.code && Date.now() < current.until
    return {
      options,
      address: current.address,
      count: current.clients.size,
      devices: Array.from(current.clients.values(), ({ id, name, number, lastSeen }) => ({
        id,
        name,
        number,
        active: Date.now() - lastSeen < 10000,
      })),
      url: invite ? 'http://' + current.host + '/#' + current.code : null,
    }
  }
  return { settings, stop, reply }
}
module.exports = { createRemote }
