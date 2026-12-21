// All scenes use the same normalized clock, so pausing also freezes typing and drags.
function ramp(t, a, b) {
  return Math.min(1, Math.max(0, (t - a) / (b - a)))
}
function ease(t, a, b) {
  const n = ramp(t, a, b)
  return n * n * (3 - 2 * n)
}
function reveal(el, n, offset = 12) {
  el.style.opacity = n
  el.style.transform = 'translateY(' + (1 - n) * offset + '%)'
}
function typeLine(el, text, n) {
  const part = text.slice(0, Math.floor(text.length * n))
  if (el.textContent !== part) el.textContent = part
  el.classList.toggle('typing', n < 1)
}
function roll(el, line) {
  el.style.transform = 'translate3d(0,' + -line * 100 + '%,0)'
}
function scriptStrip(lines) {
  return (
    '<span class="ribbon">' +
    lines
      .map((line) =>
        line.startsWith('# ')
          ? '<span class="song-divider">' + line.slice(2) + '</span>'
          : line.startsWith('[')
            ? '<span class="part">' + line.slice(1, -1) + '</span>'
            : '<span>' + line + '</span>',
      )
      .join('') +
    '</span>'
  )
}

// Follow the lighting positions in the arena artwork, including its phone crop.
function concertLights(canvas) {
  const ctx = canvas.getContext('2d')
  const dust = Array.from({ length: 105 }, (_, i) => [
    (i * 0.618) % 1,
    (i * 0.373) % 1,
    0.5 + (i % 7) / 5,
  ])
  const resize = () => {
    const density = Math.min(devicePixelRatio, 900 / canvas.offsetWidth, 650 / canvas.offsetHeight)
    canvas.width = Math.round(canvas.offsetWidth * density)
    canvas.height = Math.round(canvas.offsetHeight * density)
  }
  new ResizeObserver(resize).observe(canvas)
  resize()
  return (time) => {
    const w = canvas.width,
      h = canvas.height
    ctx.clearRect(0, 0, w, h)
    const phone = innerWidth <= 680
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    if (phone) {
      ctx.translate(-0.07 * w, (h * 75) / 650)
      ctx.scale(1.14, 0.86)
    }
    for (const side of [0, 1]) {
      ctx.save()
      if (side) {
        ctx.translate(w, 0)
        ctx.scale(-1, 1)
      }
      for (const [x, y, phase] of [
        [0.077, 0.146, 0],
        [0.149, 0.272, 2],
        [0.032, 0.473, 4],
      ]) {
        ctx.save()
        ctx.translate(w * x, h * y)
        const angle = 0.27 + 0.22 * Math.sin(0.92 * time + phase + side * 0.8)
        ctx.rotate(-Math.atan((w / h) * angle))
        const length = h * 0.7,
          width = w * 0.13
        const beam = ctx.createLinearGradient(0, 0, 0, length)
        beam.addColorStop(0, '#d6ebff91')
        beam.addColorStop(0.22, '#638bff60')
        beam.addColorStop(1, '#4b74ff00')
        ctx.fillStyle = beam
        // Layer tapered cones to feather the edges without a full-canvas blur.
        ctx.globalAlpha = 0.052
        for (let j = 1; j <= 12; j++) {
          ctx.beginPath()
          ctx.moveTo(0, 0)
          ctx.lineTo((-width * j) / 12, length)
          ctx.lineTo((width * j) / 12, length)
          ctx.fill()
        }
        const r = w * 0.052
        const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
        glow.addColorStop(0, '#eafaff')
        glow.addColorStop(0.14, '#549affad')
        glow.addColorStop(1, '#285fff00')
        ctx.fillStyle = glow
        ctx.globalAlpha = 0.45 + 0.38 * Math.sin(time * 2 + phase)
        ctx.fillRect(-r, -r, r * 2, r * 2)
        ctx.restore()
      }
      ctx.restore()
    }
    ctx.fillStyle = '#c3deff'
    for (const [x, y, r] of dust) {
      const height = (y + time * 0.027 * r) % 1
      ctx.globalAlpha = (0.38 + 0.37 * Math.sin(32 * x + time * 1.9)) * Math.sin(height * Math.PI)
      ctx.beginPath()
      ctx.arc(
        (x + 0.008 * Math.sin(time + y * 12)) * w,
        (0.85 - height * 0.74) * h,
        (r * w) / 1650,
        0,
        2 * Math.PI,
      )
      ctx.fill()
    }
    ctx.restore()
  }
}

function startPreview(songs, icon, reduced) {
  const root = document.querySelector('#on-air')
  const button = document.querySelector('#motion-toggle')
  const overview = document.querySelector('#overview')
  const light = concertLights(document.querySelector('#rig'))
  // Match the two Full Show captures on either side of the first song change.
  const showLength = 133
  const speed = 36 / 60
  const boundary = songs[0].lines.length + 1
  const transition = [...songs[0].lines.slice(-9), '# ' + songs[1].title, ...songs[1].lines.slice(0, 9)]
  root.innerHTML =
    '<img class="handoff" src="images/handoff.png" alt="Paper Planes reaching the guide as the next song starts."><span class="hero-reader"><span class="paper-mask">' +
    scriptStrip(transition) +
    '</span><span class="sight"></span></span><span class="hero-seek"><span></span></span>' +
    '<span class="hero-time"></span>'
  const strip = root.querySelector('.ribbon'),
    bar = root.querySelector('.hero-seek span'),
    clock = root.querySelector('.hero-time')
  let visible = false,
    paused = reduced.matches,
    raf = 0,
    last = 0,
    time = 0,
    lit = -1
  function draw() {
    const line = (3 + time * speed) % 9
    const position = boundary - 4 + line
    root.classList.toggle('second-song', position >= boundary)
    roll(strip, 5 + line)
    bar.style.width = (position / showLength) * 100 + '%'
    clock.textContent = '0:' + Math.floor(position / speed)
    if (time - lit > 1 / 30) {
      light(time)
      lit = time
    }
  }
  function tick(now) {
    time += Math.min(80, now - last) / 1000
    last = now
    draw()
    raf = requestAnimationFrame(tick)
  }
  function update() {
    cancelAnimationFrame(raf)
    const run = visible && !paused && !document.hidden
    overview.classList.toggle('still', !run)
    button.innerHTML = icon(paused ? 'play' : 'pause')
    button.title = paused ? 'Play preview animation' : 'Pause preview animation'
    button.setAttribute('aria-label', button.title)
    if (run) {
      last = performance.now()
      raf = requestAnimationFrame(tick)
    }
  }
  button.onclick = () => {
    paused = !paused
    update()
  }
  reduced.addEventListener('change', () => {
    paused = reduced.matches
    update()
  })
  document.addEventListener('visibilitychange', update)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    update()
  }).observe(overview)
  draw()
  update()
}

// The tour renders close-ups of individual actions. The original full-window
// captures remain available from every scene.
function workflowScene(host, step, songs, icon) {
  const scene = document.createElement('span')
  scene.className = 'scene'
  host.append(scene)
  const find = (s) => scene.querySelector(s)
  const group = (s) => Array.from(scene.querySelectorAll(s))
  const card = (content, style = '') => '<span class="pane ' + style + '">' + content + '</span>'
  const label = (glyph, text) => '<span class="scene-label">' + icon(glyph) + text + '</span>'
  const source = step.image
  const sections = source === 'sections'
  const titles = sections
    ? ['Verse 1', 'Verse 2', 'Chorus', 'Bridge', 'Chorus']
    : ['Northern Lights', 'Paper Planes', 'Slow Motion', 'Into the Blue', 'The Long Road']
  const lengths =
    source === 'chapters'
      ? ['0:50', '0:33', '0:33', '0:26', '0:26']
      : ['1:36', '1:11', '1:35', '0:45', '1:04']
  const tracks = titles
    .map(
      (title, i) =>
        '<span class="mock-track"><b>⠿</b><small>0' +
        (i + 1) +
        '</small>' +
        title +
        '<time>' +
          (sections ? (i === 0 ? 'Playing' : '↑  ↓') : lengths[i]) +
        '</time></span>',
    )
    .join('')
  const song = songs[0].lines
  const reader = (kind = '') =>
    '<span class="feed ' +
    kind +
    '"><span class="paper-mask">' +
    scriptStrip(song) +
    '</span><span class="sight"></span></span>'
  const pill = (text) => '<span class="scene-key">' + text + '</span>'
  const exportSet = step.name === 'Export'
  const caption = sections
    ? label('list-music', 'Sections · Northern Lights')
    : source === 'chapters'
      ? label('audio-lines', 'Full Show · Chapters')
      : label('list-music', 'Friday Night Live')
  const pointer =
    '<svg class="drag-hand" viewBox="0 0 36 40"><path d="M1 1 32 21 19 22 14 35Z" fill="white" stroke="#16203d" stroke-width="1.4"/></svg>'
  if (source === 'continuous') {
    scene.innerHTML = card(label('audio-lines', 'Continuous play') +
      '<span class="feed"><span class="paper-mask">' +
      scriptStrip([...song.slice(-6), '# ' + songs[1].title, ...songs[1].lines.slice(0,9)]) +
      '</span><span class="sight"></span></span>', 'continuous-demo')
    const strip = find('.ribbon')
    return t => roll(strip, 2 + 7 * t)
  }
  if (source === 'editor') {
    scene.innerHTML = card(label('file-text', 'Edit show') +
      '<span class="marker-tools">' + ['Song', 'Verse', 'Chorus', 'Bridge'].map(pill).join('') +
      '</span><span class="edit-title">Northern Lights</span><span class="edit-verse"></span>' +
      '<span>' + song[1] + '</span><span>' + song[2] + '</span><span class="edit-chorus"></span>' +
      '<span>' + song[13] + '</span>', 'edit-demo')
    const buttons = group('.scene-key')
    return t => {
      buttons.forEach((b,i)=>b.classList.toggle('held', t >= .12 + i*.26 && t < .36 + i*.26 && i < 3))
      find('.edit-title').textContent = t < .18 ? 'Northern Lights' : '# Northern Lights'
      find('.edit-verse').textContent = t < .44 ? '' : '[Verse 1]'
      find('.edit-chorus').textContent = t < .7 ? '' : '[Chorus]'
    }
  }
  if (source === 'files' && !exportSet) {
    scene.innerHTML =
      card(
        label('list-music', 'New setlist') +
          '<strong class="title-input"></strong>' +
          pill('Create setlist'),
        'new-set',
      ) + card(caption + tracks, 'fly-list')
    const rows = group('.mock-track')
    return (t) => {
      typeLine(find('.title-input'), 'Friday Night Live', ramp(t, 0.07, 0.34))
      find('.scene-key').classList.toggle('held', t > 0.36)
      reveal(find('.new-set'), 1 - ease(t, 0.41, 0.5), -40)
      reveal(find('.fly-list'), ease(t, 0.46, 0.6))
      rows.forEach((el, i) => reveal(el, ease(t, 0.55 + i * 0.063, 0.68 + i * 0.063), 90))
    }
  }
  if (source === 'write') {
    scene.innerHTML =
      card(
        label('music-2', 'New song') +
          '<strong class="song-input"></strong><span class="write-field"></span>' +
          pill('Add to setlist'),
        'write-song',
      ) + card(caption + tracks, 'fly-list')
    return (t) => {
      typeLine(find('.song-input'), 'Northern Lights', ramp(t, 0.02, 0.18))
      typeLine(find('.write-field'), song.slice(12, 16).join('\n'), ramp(t, 0.2, 0.74))
      find('.scene-key').classList.toggle('held', t > 0.75)
      reveal(find('.write-song'), 1 - ease(t, 0.8, 0.9), -30)
      reveal(find('.fly-list'), ease(t, 0.83, 0.95))
    }
  }
  if (source === 'live-edit') {
    scene.innerHTML =
      card(
        label('file-text', 'Live script') +
          '<span class="draft-line"></span><span class="draft-state"></span>' +
          pill('Apply live'),
        'operator draft',
      ) +
      '<span class="wire"></span><span class="packet"></span>' +
      card(label('monitor-play', 'Performer') + reader(), 'performer')
    const correction = 'When you call my name'
    const original = song[16]
    const lyric = group('.ribbon > span')[16]
    const strip = find('.ribbon')
    const draft = find('.draft-line')
    const status = find('.draft-state')
    const packet = find('.packet')
    const apply = find('.scene-key')
    let applied
    return (t) => {
      const sent = t >= 0.65
      const flight = ramp(t, 0.55, 0.65)
      const text = t < 0.18 ? original : correction
      const typing = t < 0.18 ? 1 - ramp(t, 0.06, 0.18) : ramp(t, 0.18, 0.45)
      const prefix = 'When you '.length / text.length
      typeLine(draft, text, prefix + typing * (1 - prefix))
      apply.classList.toggle('held', t >= 0.51 && t < 0.65)
      packet.style.left = 44 + flight * 11 + '%'
      packet.style.opacity = flight > 0 && flight < 1 ? 1 : 0
      if (sent !== applied) {
        applied = sent
        status.textContent = sent ? 'Live on both screens' : 'Private draft'
        status.classList.toggle('sent', sent)
        lyric.textContent = sent ? correction : original
        lyric.classList.toggle('corrected', sent)
      }
      roll(strip, 13.5 + 3 * t)
    }
  }
  if (['order', 'queue', 'chapters', 'sections'].includes(source)) {
    const queue = source === 'queue'
    scene.innerHTML =
      card(
        caption +
          tracks +
          '<span class="queue-pop">' +
          icon('skip-forward') +
          ' Play next</span>' +
          pointer,
        'fly-list',
      ) + '<span class="next-track"></span>'
    const rows = group('.mock-track')
    const from = sections ? 2 : 3
    const distance = from - 1
    const target = rows[from]
    const hand = find('.drag-hand')
    const numbers = group('.mock-track small')
    const next = find('.next-track')
    const pop = find('.queue-pop')
    let moved
    return (t) => {
      const lift = ease(t, 0.12, 0.22) - ease(t, 0.65, 0.78)
      const drag = ease(t, queue ? 0.47 : 0.24, 0.68)
      reveal(pop, queue ? ease(t, 0.12, 0.23) - ease(t, 0.41, 0.49) : 0)
      hand.style.opacity = ease(t, 0, 0.1) - ease(t, 0.67, 0.74)
      hand.style.left = (queue ? 68 + 12 * ease(t, 0.22, 0.36) : 10 + 3 * lift) + '%'
      hand.style.top =
        35 + 15.5 * distance * (1 - drag) + (queue ? 5 * ease(t, 0.18, 0.32) : 0) + '%'
      target.style.transform =
        'translate(' + lift * 4 + '%,' + -100 * distance * drag + '%) rotate(' + lift * -2 + 'deg)'
      target.classList.toggle('lifted', lift > 0.15)
      for (let i = 1; i < from; i++) {
        const delay = (distance - i) * 0.41
        rows[i].style.transform = 'translateY(' + 100 * ease(drag, delay, delay + 1 / distance) + '%)'
      }
      if (moved === (drag > 0.68)) return
      moved = drag > 0.68
      for (let i = 1; i <= from; i++) {
        const slot = moved ? (i === from ? 1 : i + 1) : i
        numbers[i].textContent = '0' + (slot + 1)
      }
      next.textContent = 'Up next  ·  ' + titles[moved ? from : 1]
    }
  }
  if (source === 'pdf' || source === 'convert') {
    const pages = [0, 12]
      .map(
        (i) =>
          '<span class="score"><b>' +
          song[i].slice(1, -1).toUpperCase() +
          '</b>' +
          song.slice(i + 1, i + 5).join('<br>') +
          '</span>',
      )
      .join('')
    scene.innerHTML = card(
      label('file-text', 'Northern Lights.pdf') +
        '<span class="score-window"><span class="sheets">' +
        pages +
        '</span><span class="score-line"></span></span>' +
        reader('converted') +
        '<span class="view-switch">PDF pages</span>',
      'pdf-demo',
    )
    return (t) => {
      const convert = source === 'convert',
        change = ease(t, 0.38, 0.6)
      find('.sheets').style.transform = 'translateY(' + -32 * (convert ? 0.4 : t) + '%)'
      if (convert) find('.score-window').style.opacity = 1 - ease(t, 0.32, 0.44)
      find('.sheets').style.filter = convert ? 'none' : 'invert(' + ease(t, 0.63, 0.78) + ')'
      reveal(find('.converted'), convert ? change : 0)
      roll(find('.ribbon'), Math.max(0, t - 0.58) * 7)
      find('.view-switch').textContent = convert && t > 0.4 ? 'Editable text' : 'PDF pages'
    }
  }
  if (source === 'pedals') {
    scene.innerHTML =
      card(
        label('sliders-horizontal', 'Solo pedals') +
          '<span class="mapping">' +
          pill('↑') +
          'Play / pause</span><span class="mapping">' +
          pill('↓') +
          'Next song</span><span class="input-signal"></span>',
        'mapping-box',
      ) + '<span class="pedal-board"><span></span><span></span></span>'
    return (t) => {
      const n = t < 0.12 ? -1 : t < 0.37 ? 0 : t < 0.63 ? 1 : 2
      group('.pedal-board span').forEach((p, i) => {
        const pressed = i === 0 ? (t > 0.12 && t < 0.24) || (t > 0.37 && t < 0.49) : t > 0.63 && t < 0.77
        p.classList.toggle('held', pressed)
        group('.mapping')[i].classList.toggle('listening', n >= 0 && i === Number(n === 2))
      })
      find('.input-signal').textContent = [
        'Waiting for a switch…',
        '↑   Northern Lights playing',
        '↑   Northern Lights paused',
        '↓   Paper Planes ready',
      ][n + 1]
    }
  }
  if (step.name === 'Backstage') {
    const messaging = ['compose', 'message'].includes(source)
    scene.innerHTML =
      card(label('monitor', 'Operator') + reader() + '<span class="command"></span>', 'operator') +
      '<span class="wire"></span><span class="packet"></span>' +
      card(
        label('monitor-play', 'Performer') +
          reader() +
          '<span class="note">One more chorus</span><span class="shade"></span>',
        'performer',
      )
    const strips = group('.ribbon'),
      command = find('.command')
    return (t) => {
      const connected = source === 'output' ? ease(t, 0.24, 0.43) : 1
      const blackout = source === 'blackout' ? ease(t, 0.23, 0.28) - ease(t, 0.66, 0.72) : 0
      const sent = source === 'message' ? 0.14 : 0.44
      const flight = ramp(t, sent, sent + 0.17)
      const note = messaging
        ? ease(t, sent + 0.16, sent + 0.23) * (source === 'message' ? 1 - ease(t, 0.81, 0.88) : 1)
        : 0
      const position = 12 + 5.5 * t
      strips.forEach((el) => roll(el, position))
      find('.shade').style.opacity = Math.max(1 - connected, blackout)
      find('.performer').style.borderColor = connected > 0.5 ? '#4295ff' : '#53546b'
      find('.packet').style.left = 44 + flight * 11 + '%'
      find('.packet').style.opacity = messaging && flight > 0 && flight < 1 ? 1 : 0
      reveal(find('.note'), note, 65)
      if (messaging)
        typeLine(
          command,
          source === 'message' && t > 0.86 ? 'Message' : 'One more chorus',
          source === 'message' ? 1 : ramp(t, 0.03, 0.4),
        )
      else if (source === 'optics') {
        const x = ease(t, 0.12, 0.18) - ease(t, 0.33, 0.39) + ease(t, 0.55, 0.61) - ease(t, 0.75, 0.81)
        const y = ease(t, 0.33, 0.39) - ease(t, 0.75, 0.81)
        const margin = Math.round(6 * ease(t, 0.81, 0.96))
        const pane = find('.performer .feed')
        pane.style.transform =
          'rotateY(' + 180 * x + 'deg) rotateX(' + 180 * y + 'deg) scale(' + (1 - margin / 50) + ')'
        pane.style.outline = '1px solid #92b5ff66'
        command.textContent = margin
          ? 'Safe area · ' + margin + '%'
          : y > 0.5
            ? x > 0.5
              ? 'Rotate 180°'
              : 'Flip vertically'
            : x > 0.5
              ? 'Mirror horizontally'
              : 'Normal'
      } else if (source === 'live') {
        const flip = ease(t, 0.26, 0.36) - ease(t, 0.72, 0.82)
        find('.performer .feed').style.transform = 'perspective(800px) rotateY(' + 180 * flip + 'deg)'
        command.textContent = flip > 0.5 ? 'Mirror on' : 'Mirror off'
      } else
        command.textContent =
          blackout > 0.5
            ? 'Restore lyrics'
            : source === 'blackout'
              ? 'Blackout'
              : connected > 0.5
                ? '●  Output Live'
                : 'Display 2'
      command.classList.toggle('held', (messaging && t > sent && note < 1) || blackout > 0.5)
    }
  }
  if (exportSet) {
    const save = source === 'files'
    scene.innerHTML =
      card(caption + tracks, 'fly-list') +
      card(
        label('file-text', 'Friday Night Live.prompi') +
          '<span class="save-track"><span></span></span><strong class="save-label"></strong>',
        'save-card',
      )
    return (t) => {
      const phase = ease(t, 0.23, 0.68)
      reveal(find('.fly-list'), save ? 1 - ease(t, 0.1, 0.32) : ease(t, 0.7, 0.9), -25)
      reveal(find('.save-card'), save ? ease(t, 0.16, 0.34) : 1 - ease(t, 0.7, 0.86), 30)
      find('.save-track span').style.width = 100 * phase + '%'
      find('.save-label').textContent =
        phase < 1
          ? save
            ? 'Exporting setlist…'
            : 'Opening setlist…'
          : save
            ? 'Setlist exported'
            : 'Ready to rehearse'
      group('.mock-track').forEach((el, i) =>
        reveal(el, save ? 1 : ease(t, 0.74 + i * 0.035, 0.84 + i * 0.035), 50),
      )
    }
  }
  // Playback, reading guide, manual stepping and solo stage mode.
  const stage = source === 'stage',
    guide = source === 'guide',
    speed = source === 'speed'
  scene.innerHTML = card(reader() + '<span class="action-strip"></span>', 'reading')
  const feed = find('.feed'),
    strip = find('.ribbon'),
    action = find('.action-strip')
  if (speed) action.innerHTML = '<span class="tempo"><span></span></span><span class="bpm"></span>'
  else if (guide)
    action.innerHTML = 'Reading line <span class="height-val"></span><span class="swatches">● ● ●</span>'
  else action.innerHTML = stage ? pill('F') + ' Stage Mode' : pill('↑') + pill('Space') + pill('↓')
  return (t) => {
    const amount = ease(t, 0.15, 0.63)
    let line = 12 + 4 * t
    if (speed) {
      line = 12 + 2 * t + 5 * Math.pow(t, 2)
      find('.bpm').textContent = Math.round(18 + 54 * amount) + ' lines/min'
      find('.tempo span').style.width = 16 + 65 * amount + '%'
    } else if (guide) {
      const y = Math.round(33 + 22 * amount)
      find('.height-val').textContent = y + '%'
      feed.style.setProperty('--sight', y + '%')
      feed.style.setProperty('--tint', t < 0.32 ? '#65afff' : t < 0.65 ? '#be8fff' : '#ffbe68')
      find('.sight').classList.toggle('outlined', t > 0.35)
    } else if (stage) {
      const open = ease(t, 0.1, 0.28)
      find('.reading').style.transform = 'scale(' + (1 + 0.19 * open) + ')'
      action.style.opacity = 1 - open
      feed.style.bottom = 17 * (1 - open) + '%'
    } else {
      const times = [0.1, 0.26, 0.4, 0.68]
      line =
        13 +
        times.reduce((v, a) => v + (a === 0.68 ? -1 : 1) * ease(t, a, a + 0.04), 0) +
        3 * ramp(t, 0.5, 0.99)
      group('.scene-key').forEach((key, i) =>
        key.classList.toggle(
          'held',
          i === 1
            ? t > 0.5
            : i === 0
              ? t > 0.68 && t < 0.77
              : times.slice(0, 3).some((a) => t > a && t < a + 0.08),
        ),
      )
    }
    roll(strip, line)
  }
}
