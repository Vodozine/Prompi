const $ = (id) => document.getElementById(id)

function desktop(api) {
  const panel = $('preferences'),
    toggle = $('serverToggle'),
    network = $('network')
  let lastUrl,
    timer,
    busy = false,
    queued
  function showDevices(devices) {
    const list = $('pairedDevices')
    const snapshot = JSON.stringify(devices)
    if (list.dataset.snapshot === snapshot) return
    list.dataset.snapshot = snapshot
    list.replaceChildren()
    for (const { id, name, number, active } of devices) {
      const row = document.createElement('li')
      const label = name + ' #' + number
      const status = document.createElement('span')
      status.textContent = active ? 'Connected' : 'Idle'
      status.classList.toggle('online', active)
      const remove = document.createElement('button')
      remove.textContent = 'Remove'
      remove.setAttribute('aria-label', 'Remove ' + label)
      remove.onclick = () => refresh('remove', id)
      row.append(label, status, remove)
      list.append(row)
    }
  }
  async function refresh(action = 'status', value = network.value) {
    if (busy) {
      if (action !== 'status') queued = [action, value]
      return
    }
    busy = true
    if (action !== 'status') toggle.disabled = true
    try {
      const { options, address, url, count, devices = [] } = await api.remoteServer(action, value)
      showDevices(devices)
      const enabled = !!address
      const selected = address || network.value
      if (network.dataset.options !== JSON.stringify(options)) {
        network.dataset.options = JSON.stringify(options)
        network.replaceChildren(
          ...options.map((o) => new Option(o.name + ' · ' + o.address, o.address)),
        )
        if (options.some((o) => o.address === selected)) network.value = selected
      }
      network.hidden = options.length < 2
      network.disabled = enabled
      toggle.setAttribute('aria-checked', enabled)
      $('settings').classList.toggle('serving', enabled)
      $('settings').title = enabled ? 'Settings · Local server on' : 'Settings'
      toggle.textContent = enabled ? 'On' : 'Off'
      $('pairing').hidden = !enabled
      $('networkError').hidden = options.length > 0
      $('networkError').textContent = 'Connect to a private Wi-Fi or Ethernet network first.'
      $('deviceCount').textContent = count
        ? count + (count === 1 ? ' device paired' : ' devices paired')
        : 'Pair a device'
      $('pairHint').textContent = url
        ? 'Scan with your camera on the same Wi-Fi. Open the link in your browser. One scan, valid for 5 minutes.'
        : count
          ? 'Removed devices need a new code to reconnect.'
          : 'Generate a new code to connect a device.'
      $('invite').hidden = !!url
      $('invite').textContent = count ? 'Pair another device' : 'New QR code'
      $('pairCode').hidden = !url
      if (url && url !== lastUrl) {
        const { default: qr } = await import('./assets/qrcode.mjs')
        const code = qr(0, 'M')
        code.addData(url)
        code.make()
        $('pairCode').src = code.createDataURL(6)
      } else if (!url) $('pairCode').removeAttribute('src')
      lastUrl = url
    } catch (err) {
      $('networkError').hidden = false
      $('networkError').textContent = err.message
    } finally {
      busy = false
      toggle.disabled = !network.value && toggle.getAttribute('aria-checked') !== 'true'
      if (queued) {
        const next = queued
        queued = undefined
        refresh(...next)
      }
    }
  }
  toggle.onclick = () => refresh(toggle.getAttribute('aria-checked') === 'true' ? 'stop' : 'start')
  $('invite').onclick = () => refresh('invite')
  $('settings').addEventListener('click', () => {
    clearInterval(timer)
    refresh()
    timer = setInterval(() => refresh(), 1500)
  })
  panel.addEventListener('close', () => clearInterval(timer))
}

async function browser() {
  const style = document.createElement('link')
  style.rel = 'stylesheet'
  style.href = 'remote.css'
  document.head.append(style)
  const status = document.createElement('dialog')
  status.id = 'connection'
  document.body.append(status)
  let key = sessionStorage.getItem('prompi'),
    stopped = false
  function blocked(message) {
    status.textContent = message
    if ((stopped || !$('revertShow').disabled) && $('showText').value) {
      const copy = document.createElement('button')
      copy.textContent = 'View script to copy'
      copy.onclick = () => {
        const text = document.createElement('textarea')
        text.readOnly = true
        text.value = $('showText').value
        copy.replaceWith(text)
        text.select()
      }
      status.append(copy)
    }
    if (!status.open) status.showModal()
  }
  status.oncancel = (e) => e.preventDefault()
  blocked('Connecting to Prompi…')
  async function post(path, body) {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 10000)
    try {
      const result = await fetch(path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(key && { Authorization: 'Bearer ' + key }),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      if (result.status === 401) {
        stopped = true
        sessionStorage.removeItem('prompi')
        throw Error('Scan a new code in Prompi Settings on the computer.')
      }
      if (result.status === 413)
        throw Error('This change exceeds the remote transfer limit of 32 MB.')
      if (!result.ok) throw Error('Connection interrupted')
      return await result.json()
    } finally {
      clearTimeout(timeout)
    }
  }
  const code = location.hash.slice(1)
  const compact = Math.min(screen.width, screen.height) < 600
  history.replaceState(null, '', '/')
  try {
    if (code) {
      const pair = await post('/pair', { code, tablet: !compact })
      key = pair.key
      sessionStorage.setItem('pairNumber', pair.number)
      sessionStorage.setItem('prompi', key)
    }
    if (!key) return blocked('Scan the QR code in Prompi Settings on the computer.')
  } catch (e) {
    return blocked(stopped ? e.message : 'Could not pair. Check Wi-Fi and scan a fresh code.')
  }
  const layout = $('settings')
  layout.textContent = '#' + sessionStorage.getItem('pairNumber')
  function mode(phone) {
    document.body.classList.toggle('phone', phone)
    document.body.classList.remove('collapsed')
    if (!phone && innerWidth <= 650) document.body.classList.add('collapsed')
    layout.title = phone ? 'Full operator view' : 'Phone controls'
    layout.setAttribute('aria-label', layout.title + ' · Remote ' + layout.textContent)
    document.querySelector(phone ? 'header' : '.brand').append(layout)
  }
  mode(sessionStorage.layout ? sessionStorage.layout === 'phone' : compact)
  // Only one request at a time. Coalesce slider events and never replay a command after a network failure.
  let revision = -1,
    pending = {},
    timer,
    inFlight = false,
    receive,
    output,
    rendering = false
  function queue(change) {
    if (rendering || stopped || !receive || status.open) return
    Object.assign(pending, change)
    if (!inFlight) schedule(0)
  }
  function schedule(delay) {
    clearTimeout(timer)
    timer = setTimeout(poll, delay)
  }
  async function poll() {
    if (inFlight || stopped) return
    inFlight = true
    const changes = pending
    pending = {}
    let delay = 300
    try {
      const state = await post('/control', { revision, changes })
      if (state.error) {
        stopped = true
        blocked(state.error + ' Reload to sync with the computer.')
        return
      }
      revision = state.revision
      if (Object.keys(pending).length && !state.documents) return
      if (state.documents && Object.keys(pending).length) {
        stopped = true
        return blocked('The show changed on the computer. Reload to sync before continuing.')
      }
      rendering = true
      if (!receive) {
        window.prompi = {
          tablet: true,
          mac: false,
          queue,
          load: async () =>
            JSON.stringify({ ...state.documents, ...state.transport, prefs: state.prefs }),
          store: async () => {},
          awake: () => {},
          sync: async () => {},
          onLeave: () => {},
          onUpdateProgress: () => {},
          stage: (stage) => queue({ stage }),
          onOutput: (fn) => {
            output = fn
          },
          displays: async () => {},
          output: async (id) => queue({ output: id }),
          subscribe: (fn) => {
            receive = fn
          },
          export: async (title, content) => {
            const a = document.createElement('a')
            a.download = title + '.prompi'
            a.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
            a.click()
            setTimeout(() => URL.revokeObjectURL(a.href), 30000)
            return true
          },
        }
        await import('./app.mjs')
        layout.onclick = () => {
          const phone = !document.body.classList.contains('phone')
          sessionStorage.layout = phone ? 'phone' : 'tablet'
          mode(phone)
        }
        delete state.documents
      }
      if (!receive(state, output)) {
        stopped = true
        return blocked(
          'This show changed elsewhere while you were editing. Copy your draft before reloading.',
        )
      }
      status.close()
    } catch (err) {
      if (stopped) return blocked(err.message)
      if (Object.keys(changes).length || Object.keys(pending).length) {
        stopped = true
        return blocked(err.message + ' Reload to check the last change.')
      }
      blocked('Waiting for Prompi. Check Wi-Fi or scan a new code if the server restarted.')
      delay = 1200
    } finally {
      rendering = false
      inFlight = false
      if (!stopped) schedule(Object.keys(pending).length ? 0 : delay)
    }
  }
  await poll()
}
if (location.protocol === 'file:') {
  await import('./app.mjs')
  desktop(window.prompi)
} else await browser()
