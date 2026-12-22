const uid = () => crypto.randomUUID()
export function newGroup(name) {
  return { id: uid(), name, panorama: false }
}
export function newScreen(group, name, x = 0) {
  return { id: uid(), group, name, x, y: 0, w: 1600, h: 900 }
}
export function newProduction() {
  const group = newGroup('Main')
  return {
    version: 1,
    groups: [group],
    screens: [newScreen(group.id, 'Rear wall')],
    clips: [],
    cues: [],
    music: '',
    source: group.id,
    transition: 0.8,
    fade: 1.5,
    levels: { music: 0.75, video: 0.75, master: 0.85 },
  }
}

export const mediaKinds = {
  video: ['mp4', 'webm', 'm4v', 'mov', 'ogv'],
  image: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'bmp'],
  audio: ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus'],
}
export function mediaKind(name) {
  const ext = name.split('.').pop().toLowerCase()
  return Object.keys(mediaKinds).find((k) => mediaKinds[k].includes(ext))
}

export function bounds(screens) {
  const x = Math.min(...screens.map((s) => s.x))
  const y = Math.min(...screens.map((s) => s.y))
  return {
    x,
    y,
    w: Math.max(...screens.map((s) => s.x + s.w)) - x,
    h: Math.max(...screens.map((s) => s.y + s.h)) - y,
  }
}

// Fit the source once across the group's canvas, then offset it into each screen.
export function placement(screen, area, width, height, fit) {
  const scale = Math[fit === 'contain' ? 'min' : 'max'](area.w / width, area.h / height)
  const w = width * scale,
    h = height * scale
  return {
    x: (area.x - screen.x + (area.w - w) / 2) / screen.w,
    y: (area.y - screen.y + (area.h - h) / 2) / screen.h,
    w: w / screen.w,
    h: h / screen.h,
  }
}

export function areaFor(production, screen) {
  const group = production.groups.find((g) => g.id === screen.group)
  return group.panorama
    ? bounds(production.screens.filter((s) => s.group === screen.group))
    : screen
}

export function validateProduction(p) {
  const valid = (ok) => {
    if (!ok) throw Error('Invalid stage layout or media list.')
  }
  const number = (n, min, max) => Number.isFinite(n) && n >= min && n <= max
  const key = (v) => typeof v === 'string' && /^[a-f0-9-]{36}$/.test(v)
  valid(
    p?.version === 1 &&
      Array.isArray(p.cues) &&
      Array.isArray(p.groups) &&
      Array.isArray(p.screens) &&
      Array.isArray(p.clips) &&
      p.groups.length &&
      p.screens.length,
  )
  const ids = new Set()
  for (const item of [...p.groups, ...p.screens, ...p.clips]) {
    valid(key(item?.id) && !ids.has(item.id) && typeof item.name === 'string' && item.name.trim())
    ids.add(item.id)
  }
  const group = (id) => p.groups.some((g) => g.id === id)
  for (const g of p.groups) valid(typeof g.panorama === 'boolean')
  for (const s of p.screens)
    valid(
      group(s.group) &&
        number(s.x, 0, 100000) &&
        number(s.y, 0, 100000) &&
        number(s.w, 1, 20000) &&
        number(s.h, 1, 20000),
    )
  for (const c of p.clips)
    valid(
      key(c.link) &&
        (c.startSong === undefined ||
          (c.kind === 'video' && typeof c.startSong === 'string' && !!c.startSong)) &&
        !/[\\/\0]/.test(c.name) &&
        !!c.kind &&
        c.kind === mediaKind(c.name) &&
        ['loop', 'hold', 'fade'].includes(c.ending) &&
        ['pause', 'continue'].includes(c.blackout) &&
        ['contain', 'cover'].includes(c.fit),
    )
  for (const c of p.cues)
    valid(
      typeof c.song === 'string' &&
        group(c.group) &&
        p.clips.some((clip) => clip.id === c.clip && clip.kind !== 'audio'),
    )
  valid(p.music === '' || p.clips.some((c) => c.id === p.music && c.kind === 'audio'))
  valid(p.source === '' || group(p.source))
  valid(number(p.transition, 0, 15) && number(p.fade, 0.05, 15))
  for (const channel of ['music', 'video', 'master']) valid(number(p.levels?.[channel], 0, 1))
  return p
}
