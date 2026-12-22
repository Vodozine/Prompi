// Only the operator sends audio. All audience windows and preview players stay silent.
export function audioOutput(mixer, $, host, report) {
  const { context, channels } = mixer
  const master = channels.master
  const select = $('AudioOutput')
  const test = $('TestAudio')
  const devices = navigator.mediaDevices
  let connected = false
  let closed = false
  let switching = false
  let testing = false
  let ready = false
  let revision = 0

  function update() {
    select.disabled = switching || !ready
    select.classList.toggle('vs-warn', ready && !connected && !switching)
    select.title = select.selectedOptions[0]?.textContent || ''
    test.disabled =
      testing || switching || !connected || master.muted || !$('Level-master').valueAsNumber
  }
  function disconnect() {
    if (connected) master.meter.disconnect()
    connected = false
  }
  function unavailable() {
    disconnect()
    select.querySelector('option[value="unavailable"]')?.remove()
    const missing = new Option('Unavailable · choose output', 'unavailable')
    missing.disabled = true
    select.prepend(missing)
    select.value = missing.value
    report('Audio output unavailable. Choose another output to hear the mix.')
  }
  async function route(id) {
    if (id !== (context.sinkId ?? '')) await context.setSinkId(id)
    if (closed) return
    if (!connected) master.meter.connect(context.destination)
    connected = true
  }
  async function refresh() {
    if (closed || switching) return
    const request = ++revision
    let outputs = []
    try {
      outputs = (await devices.enumerateDevices()).filter((d) => d.kind === 'audiooutput')
    } catch {
      if (!closed) report('Could not list audio outputs.')
      if (connected) return
    }
    if (closed || request !== revision) return
    ready = true
    const id = host.audioOutput
    const system = outputs.find((d) => d.deviceId === 'default')
    select.replaceChildren(new Option(system?.label || 'System default', ''))
    if (context.setSinkId) {
      for (const d of outputs) {
        if (!d.deviceId || d.deviceId === 'default') continue
        select.add(new Option(d.label || 'Output ' + select.length, d.deviceId))
      }
    }
    select.value = id
    if (select.selectedIndex < 0) unavailable()
    else if (!connected || (context.sinkId ?? '') !== id) await choose(id)
    update()
  }
  async function choose(id) {
    ++revision
    switching = true
    update()
    try {
      await route(id)
      if (closed) return
      select.querySelector('option[value="unavailable"]')?.remove()
      if (id !== host.audioOutput) host.setAudioOutput(id)
    } catch {
      if (closed) return
      if (connected && (context.sinkId ?? '') === host.audioOutput) {
        select.value = host.audioOutput
        report('Could not switch audio outputs. The previous output is still in use.')
      } else unavailable()
    } finally {
      switching = false
      if (!closed) update()
    }
  }
  select.onchange = () => choose(select.value)
  test.onclick = async () => {
    testing = true
    update()
    try {
      await context.resume()
      if (closed || !connected || master.muted) return
      const tone = context.createOscillator()
      const envelope = context.createGain()
      const now = context.currentTime
      tone.frequency.value = 440
      envelope.gain.setValueAtTime(0, now)
      envelope.gain.linearRampToValueAtTime(0.06, now + 0.025)
      envelope.gain.linearRampToValueAtTime(0, now + 0.55)
      tone.connect(envelope).connect(master.gain)
      const ended = new Promise((resolve) => (tone.onended = resolve))
      tone.start(now)
      tone.stop(now + 0.55)
      await ended
    } catch {
      if (!closed) report('Could not play the test tone. Check your audio output.')
    } finally {
      testing = false
      if (!closed) update()
    }
  }
  devices.addEventListener('devicechange', refresh)
  context.addEventListener('sinkchange', refresh)
  refresh()
  return {
    update,
    refresh,
    destroy() {
      closed = true
      disconnect()
      devices.removeEventListener('devicechange', refresh)
      context.removeEventListener('sinkchange', refresh)
    },
  }
}
