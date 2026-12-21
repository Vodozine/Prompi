import { readSet } from './model.mjs'

const bounds = {
  guide: [15, 70],
  size: [24, 120],
  safeArea: [0, 10],
  arrowSize: [10, 60],
  bandHeight: [50, 200],
  intensity: [1, 60],
  thickness: [1, 8],
}
const toggles = [
  'mirror',
  'flip',
  'centered',
  'darkPaper',
  'invertImage',
  'showGuide',
  'highlight',
  'arrows',
  'arrowsOnly',
]
function visualSettings(input) {
  const prefs = {}
  for (const [key, [lo, hi]] of Object.entries(bounds)) {
    const n = input[key]
    if (Number.isFinite(n) && n >= lo && n <= hi) prefs[key] = n
  }
  for (const key of toggles) if (typeof input[key] === 'boolean') prefs[key] = input[key]
  for (const key of ['arrowColor', 'guideColor'])
    if (typeof input[key] === 'string' && /^#[\da-f]{6}$/i.test(input[key])) prefs[key] = input[key]
  if (['none', 'lines', 'box', 'round', 'dash'].includes(input.border)) prefs.border = input.border
  return prefs
}

// This is the only boundary between paired browsers and the operator's state.
// Never accept a renderer API name, a file path, a binding or raw HTML.
export function validateChanges(input, songCount) {
  const change = {}
  if (input.documents) {
    const set = readSet(input.documents.set)
    const show = input.documents.show && readSet(input.documents.show)
    if (set.mode || (show && show.mode !== 'show')) throw Error('Invalid show')
    change.documents = { set, show: show?.songs[0] }
    songCount = set.songs.length
    if (!Number.isInteger(input.index)) throw Error('Missing selection')
  }
  if ('index' in input) {
    if (
      !Number.isInteger(input.index) ||
      input.index < (songCount ? 0 : -1) ||
      input.index >= songCount
    )
      throw Error('Invalid selection')
    change.index = input.index
  }
  if (input.prefs) change.prefs = visualSettings(input.prefs)
  for (const key of ['playing', 'stage', 'black', 'fullShow', 'continuous'])
    if (typeof input[key] === 'boolean') change[key] = input[key]
  if (Number.isFinite(input.position)) change.position = Math.max(0, input.position)
  if (Number.isFinite(input.speed) && input.speed >= 4 && input.speed <= 90)
    change.speed = input.speed
  if (typeof input.message === 'string') {
    change.message = input.message.slice(0, 250)
    change.seconds = [0, 5, 10, 20].includes(input.seconds) ? input.seconds : 10
  }
  if (input.output === null || Number.isInteger(input.output)) change.output = input.output
  return change
}
