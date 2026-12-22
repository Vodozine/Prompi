import { readSet } from './model.mjs'
import { formatSong, draftShow } from './assistant-actions.mjs'
import { importImage, imageFile } from './images.mjs'
const $ = (id) => document.getElementById(id)
const errorText = (e) => e.message.replace(/^Error invoking remote method .*?: Error: /, '')
function element(parent, tag, text, css = '') {
  const node = document.createElement(tag)
  node.textContent = text
  node.className = css
  parent.append(node)
  return node
}
async function attachment(file, signal) {
  signal.throwIfAborted()
  const name = file.name
  if (imageFile.test(name)) return { name, images: [(await importImage(file, 1800)).src] }
  if (/\.pdf$/i.test(name)) {
    const { importPDF } = await import('./pdf.mjs')
    const { pages, text } = await importPDF(
      file,
      (_, n) => {
        if (n > 30) throw Error('Attach up to 30 pages at a time.')
      },
      signal,
    )
    return text ? { name, text } : { name, images: pages.map((page) => page.src) }
  }
  if (!/\.(prompi|txt|text|lrc|md|chordpro|cho|csv)$/i.test(name))
    throw Error('Choose text, a Prompi file, a PDF or an image.')
  const text = await file.text()
  if (!/\.prompi$/i.test(name)) return { name, text }
  const set = readSet(JSON.parse(text))
  return {
    name,
    text: JSON.stringify({
      title: set.title,
      songs: set.songs.map(({ title, text }) => ({ title, text })),
    }),
  }
}

export function setupAssistant({ api, icon, project, apply }) {
  $('assistantSettings').innerHTML = `
    <h3>Assistant</h3>
    <p>Connect a provider to show the assistant in the toolbar. Your computer protects saved credentials.</p>
    <div class="provider"><strong>ChatGPT</strong>
      <p>Use an eligible ChatGPT plan. You’ll sign in through your browser.</p>
      <div class="row"><button id="connectGPT" class="primary">Continue with ChatGPT</button>
      <button id="newGPT" hidden>Different account</button>
      <button id="disconnectGPT" hidden>Sign out</button></div>
    </div>
    <div class="provider"><strong>Grok</strong>
      <p id="grokInfo"></p>
      <div id="grokOptions">
      <div class="row">
      <button id="grokOAuth" class="primary">Continue with Grok</button>
      <button id="useKey" aria-controls="keyEntry" aria-expanded="false">Use API key</button>
      </div>
      <div id="keyEntry" hidden>
      <p>API usage may incur charges.</p>
      <div class="row"><input type="password" id="xaiKey" autocomplete="off" aria-label="xAI API key" placeholder="xAI API key">
      <button id="connectGrok" class="primary">Connect</button>
      <button id="keyConsole">Get key</button></div>
      </div></div>
      <div id="grokApproval" role="status" hidden>
        <strong id="grokCode"></strong>
        <span>Check this code in your browser before approving access. Keep it private.</span>
      </div>
      <button id="disconnectGrok" hidden>Disconnect Grok</button>
    </div>
    <div class="row"><span role="status" id="accountNote"></span><button id="cancelLogin" hidden>Cancel</button></div>
    <p>Only the desktop operator can open chat. Closing it clears the conversation, cancels requests and disables tools.</p>`
  $('format').insertAdjacentHTML(
    'beforebegin',
    `<button id="assistantButton" hidden title="Show assistant" aria-label="Show assistant" popovertarget="assistantPanel">${icon('sparkles')}</button>`,
  )
  document.body.insertAdjacentHTML(
    'beforeend',
    `
    <section id="assistantPanel" popover="auto" aria-label="Show assistant">
      <div class="row aiTop">${icon('sparkles')}<strong>Assistant</strong>
        <select id="aiModel" aria-label="Assistant model"></select>
        <button id="aiClose" title="Close and stop assistant" aria-label="Close assistant">${icon('x')}</button>
      </div>
      <div id="aiLog" aria-live="polite"></div>
      <div id="aiFiles"></div>
      <form id="aiForm">
        <textarea id="aiPrompt" rows="3" maxlength="20000" aria-label="Message" placeholder="Ask about your show or attach lyrics…"></textarea>
        <input type="file" id="aiAttach" hidden multiple accept=".txt,.text,.md,.csv,.cho,.chordpro,.lrc,.prompi,.pdf,.png,.jpg,.jpeg,.webp,.gif,.avif,.bmp">
        <div class="row">
          <button type="button" id="attachButton" title="Attach files" aria-label="Attach files">${icon('paperclip')}</button>
          <button type="button" id="lookup">Find lyrics</button>
          <button type="submit" id="aiSend" class="primary">${icon('send')} Send</button>
        </div>
      </form>
      <label id="shareLabel"><input id="shareProject" type="checkbox" checked> Allow reading songs &amp; show draft</label>
    </section>`,
  )
  const panel = $('assistantPanel'),
    log = $('aiLog'),
    model = $('aiModel'),
    prompt = $('aiPrompt')
  const note = $('accountNote')
  let current,
    files = [],
    busy = false
  function draw(state) {
    $('connectGPT').hidden = !!state.chatgpt
    $('newGPT').hidden = !state.registered || !!state.chatgpt
    $('disconnectGPT').hidden = !state.chatgpt
    $('grokOptions').hidden = !!state.grok
    $('keyEntry').hidden = true
    $('useKey').setAttribute('aria-expanded', 'false')
    $('grokInfo').textContent = state.grok
      ? state.grokOAuth
        ? 'Signed in with Grok.'
        : 'Connected with an xAI API key.'
      : 'Use an eligible subscription. The browser may show Grok Build, the shared sign-in client used by Prompi.'
    $('disconnectGrok').textContent = state.grokOAuth ? 'Sign out of Grok' : 'Disconnect Grok'
    $('disconnectGrok').hidden = !state.grok
    model.replaceChildren()
    for (const [provider, name] of [
      ['chatgpt', 'ChatGPT'],
      ['grok', 'Grok'],
    ]) {
      for (const id of state[provider] || []) {
        const option = new Option(name + ' · ' + id, id)
        option.dataset.provider = provider
        model.add(option)
      }
    }
    $('assistantButton').hidden = !model.length
  }
  async function manage(action, value) {
    const connecting = ['chatgpt', 'newAccount', 'grok', 'grokOAuth'].includes(action)
    const buttons = $('assistantSettings').querySelectorAll('.provider button')
    for (const b of buttons) b.disabled = true
    $('cancelLogin').hidden = !connecting
    note.textContent = connecting
      ? action === 'grokOAuth'
        ? 'Requesting a Grok sign-in code…'
        : action === 'grok'
          ? 'Verifying key…'
          : 'Complete sign-in in your browser…'
      : ''
    try {
      const result = await api.accounts(action, value)
      if (result) draw(result)
      note.textContent = connecting ? 'Connected. Open the sparkle button in the toolbar.' : ''
    } catch (e) {
      note.textContent = errorText(e)
      if (action === 'disconnect') draw(await api.accounts('status'))
    } finally {
      $('grokApproval').hidden = true
      $('grokCode').textContent = ''
      $('cancelLogin').hidden = true
      for (const b of buttons) b.disabled = false
    }
  }
  $('connectGPT').onclick = () => manage('chatgpt')
  $('newGPT').onclick = () => manage('newAccount')
  $('disconnectGPT').onclick = () => manage('disconnect', 'chatgpt')
  $('disconnectGrok').onclick = () => manage('disconnect', 'grok')
  $('useKey').onclick = () => {
    const entry = $('keyEntry')
    entry.hidden = !entry.hidden
    $('useKey').setAttribute('aria-expanded', String(!entry.hidden))
    if (!entry.hidden) $('xaiKey').focus()
    else $('xaiKey').value = ''
  }
  $('grokOAuth').onclick = () => {
    if (!$('keyEntry').hidden) $('useKey').click()
    manage('grokOAuth')
  }
  api.onGrokCode((code) => {
    if ($('cancelLogin').hidden || !$('preferences').open) return
    $('grokCode').textContent = code
    $('grokApproval').hidden = false
    note.textContent = 'Waiting for Grok approval…'
    $('cancelLogin').scrollIntoView({ block: 'nearest' })
  })
  $('keyConsole').onclick = () => manage('console')
  $('connectGrok').onclick = () => {
    const value = $('xaiKey').value
    $('xaiKey').value = ''
    manage('grok', value)
  }
  $('cancelLogin').onclick = () => api.accounts('cancel')
  $('preferences').addEventListener('close', () => {
    $('xaiKey').value = ''
    if (!$('cancelLogin').hidden) api.accounts('cancel')
  })
  manage('status')
  function message(text, css = '') {
    const node = element(log, 'div', text, 'aiEntry ' + css)
    log.scrollTop = log.scrollHeight
    return node
  }
  function setBusy(value) {
    busy = value
    for (const id of ['aiSend', 'attachButton', 'lookup']) $(id).disabled = value
  }
  function stop() {
    current?.abort()
    current = null
    api.assistant('close')
    setBusy(false)
    log.replaceChildren()
    files = []
    $('aiFiles').replaceChildren()
    $('aiAttach').value = prompt.value = ''
  }
  function start() {
    const controller = (current = new AbortController())
    const provider = model.selectedOptions[0].dataset.provider
    controller.ready = api.assistant('open', { provider, model: model.value }).catch((e) => {
      if (current === controller) message(errorText(e))
    })
    const intro = message('What would you like to work on?', 'intro')
    element(
      intro,
      'p',
      'The Full Show shortcut runs locally if sent unchanged without files. Other messages and files go to the provider. Project access includes private show text. Find lyrics searches LRCLIB.',
    )
    for (const text of [formatSong, draftShow]) {
      element(intro, 'button', text).onclick = () => {
        prompt.value = text
        prompt.focus()
      }
    }
    requestAnimationFrame(() => {
      if (current === controller) prompt.focus()
    })
  }
  panel.onbeforetoggle = (e) => (e.newState === 'open' ? start() : stop())
  $('aiClose').onclick = () => panel.hidePopover()
  model.onchange = $('shareProject').onchange = () => {
    stop()
    start()
  }
  $('attachButton').onclick = () => $('aiAttach').click()
  function fileList() {
    const list = $('aiFiles')
    list.replaceChildren()
    for (const file of files)
      element(list, 'button', file.name + ' ×').onclick = () => {
        files = files.filter((f) => f !== file)
        fileList()
      }
  }
  function attach(list) {
    const next = [...files, ...list]
    if (next.length > 5 || next.reduce((n, f) => n + f.size, 0) > 12 * 1024 * 1024)
      return message('Attach up to five files totaling 12 MB.')
    files = next
    fileList()
  }
  $('aiAttach').onchange = (e) => {
    attach(e.target.files)
    e.target.value = ''
  }
  panel.ondrop = (e) => {
    e.stopPropagation()
    e.preventDefault()
    if (current && !busy) attach(e.dataTransfer.files)
  }
  function review(result, base, online = false) {
    const details = element(log, 'details', '', 'proposal')
    const target =
      result.action === 'edit' ? 'Replace ' + base.songs[result.number - 1].title + ' · ' : ''
    element(
      details,
      'summary',
      target + [result.title, result.artist, result.album].filter(Boolean).join(' · '),
    )
    element(details, 'pre', result.text)
    details.open = !online
    const controls = element(details, 'div', '', 'row')
    const actions = {
      add: 'Add to setlist',
      edit: 'Replace song',
      show: 'Replace show draft',
      append: 'Append to draft',
    }
    for (const action of result.action === 'add' ? ['add', 'append'] : [result.action]) {
      element(controls, 'button', actions[action]).onclick = () => {
        if (!current || !panel.matches(':popover-open') || !details.isConnected) return
        try {
          const done = apply({ ...result, action }, base)
          controls.remove()
          message(done)
        } catch (e) {
          message(errorText(e))
        }
      }
    }
  }
  async function send(search = false) {
    const controller = current
    if (!controller || busy) return
    const query = prompt.value.trim()
    if (!query && (search || !files.length)) return prompt.focus()
    const text = query || 'Help import the attached files.'
    const chosen = search ? [] : files
    const base = project()
    setBusy(true)
    message([text, ...chosen.map((f) => f.name)].join('\n'), 'mine')
    prompt.value = ''
    const waiting = message(search ? 'Searching LRCLIB…' : 'Working…', 'working')
    try {
      const id = await controller.ready
      const attachments = []
      for (const file of chosen) attachments.push(await attachment(file, controller.signal))
      controller.signal.throwIfAborted()
      if (JSON.stringify(attachments).length > 16000000)
        throw Error('Send a smaller selection of pages.')
      const result = search
        ? await api.assistant('lyrics', { id, query })
        : await api.assistant('chat', {
            id,
            prompt: text,
            attachments,
            project: $('shareProject').checked ? base : null,
          })
      if (current !== controller) return
      if (search) {
        message(
          result.length
            ? 'LRCLIB · Review a match and import lyrics you have permission to use.'
            : 'No lyrics found. Try a song title and artist.',
        )
        for (const match of result) review(match, base, true)
      } else {
        files = []
        fileList()
        if (result.message) message(result.message)
        if (result.action === 'lyrics') {
          message('Review this query, then choose Find lyrics to search LRCLIB.')
          prompt.value = result.query
        } else if (result.action !== 'answer') review(result, base)
      }
    } catch (e) {
      if (current === controller) {
        message(errorText(e))
        if (!prompt.value) prompt.value = text
      }
    } finally {
      waiting.remove()
      if (current === controller) {
        setBusy(false)
        log.scrollTop = log.scrollHeight
        prompt.focus()
      }
    }
  }
  $('aiForm').onsubmit = (e) => {
    e.preventDefault()
    send()
  }
  $('lookup').onclick = () => send(true)
  prompt.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      send()
    }
  }
  return { close: () => panel.hidePopover() }
}
