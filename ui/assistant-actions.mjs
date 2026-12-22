import { setlistText } from './model.mjs'
import { cue, heading } from './chapters.mjs'

export const formatSong = 'Format the current song with section cues'
export const draftShow = 'Turn my setlist into a Full Show draft'

export function showProposal(project) {
  if (!project) throw Error('Allow reading songs to make a Full Show draft.')
  return {
    action: 'show',
    fromSetlist: true,
    title: project.title,
    text: setlistText(project.songs),
    message: 'Assembled locally in setlist order. Review before replacing the draft.',
  }
}

export function selectedSong(project) {
  if (!project) throw Error('Allow reading songs to add section cues.')
  const song = project.songs[project.selected - 1]
  if (!song) throw Error('Select a song in Setlist to add section cues.')
  if (!song.text.trim()) throw Error('Add a text transcript to this song first.')
  return song
}

// Keep the original line endings and all lyrics. Only insert single-line cues.
export function cueProposal(song, number, cues, message) {
  if (!Array.isArray(cues)) throw Error('The model returned an invalid cue list.')
  const parts = song.text.split(/(\r\n?|\n)/)
  const rows = parts.filter((_, i) => i % 2 === 0)
  const newline = parts[1] ?? '\n'
  const insert = new Map()
  for (const item of cues) {
    const i = item?.line - 1
    const label = typeof item?.label === 'string' && item.label.trim()
    if (
      !Number.isInteger(item?.line) ||
      !rows[i]?.trim() ||
      insert.has(i) ||
      !label ||
      label.length > 60 ||
      /[\[\]\x00-\x1f\u2028\u2029]/.test(label) ||
      heading.test(rows[i]) ||
      cue.test(rows[i].trim())
    )
      throw Error('The model returned an invalid section cue.')
    let previous = i - 1
    while (previous >= 0 && !rows[previous].trim()) previous--
    if (!cue.test(rows[previous]?.trim() ?? '')) insert.set(i, '[' + label + ']' + newline)
  }
  if (!insert.size) return { action: 'answer', message: 'No new section cues suggested.' }
  for (const [i, marker] of insert) parts[2 * i] = marker + rows[i]
  return { action: 'edit', number, title: song.title, text: parts.join(''), message }
}

// Paragraph breaks are useful even if the provider fails. Don't guess musical roles.
export function paragraphCues(rows) {
  const cues = []
  for (const [i, row] of rows.entries()) {
    if (!row.trim() || rows[i - 1]?.trim() || cue.test(row.trim()) || heading.test(row)) continue
    cues.push({ line: i + 1, label: 'Section ' + (cues.length + 1) })
  }
  return cues.length > 1 ? cues : []
}
