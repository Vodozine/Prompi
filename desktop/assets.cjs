// Collect the shared brand artwork, font and glyphs for offline use.
const fs = require('node:fs')
const path = require('node:path')
const out = path.join(__dirname, '../ui/assets')
fs.mkdirSync(out, { recursive: true })
for (const name of ['logo.svg', 'wordmark.svg', 'icon.png'])
  fs.copyFileSync(path.join(__dirname, '../website/images', name), path.join(out, name))
const icons = `play pause skip-forward skip-back chevron-down chevron-up plus minus
  clapperboard film image volume-2 volume-x arrow-left arrow-right repeat square layout-grid hard-drive
  grip-vertical ellipsis pencil folder-open file-plus-2 folder-plus upload download sparkles paperclip send
  list-music keyboard maximize minimize flip-horizontal-2 type x trash-2 copy
  arrow-up arrow-down check gauge rotate-ccw panel-left sliders-horizontal
  audio-lines corner-down-right mouse-pointer-2 music-2 undo-2 monitor message-square-text eye-off eye`.split(
  /\s+/,
)
const symbols = icons.map((name) => {
  const svg = fs.readFileSync('node_modules/lucide-static/icons/' + name + '.svg', 'utf8')
  return (
    '<symbol id="' +
    name +
    '" viewBox="0 0 24 24">' +
    svg.split(/<svg[^>]*>/)[1].split('</svg>')[0] +
    '</symbol>'
  )
})
fs.writeFileSync(
  path.join(out, 'icons.svg'),
  '<svg xmlns="http://www.w3.org/2000/svg">' + symbols.join('\n') + '</svg>',
)
for (const [src, dest] of [
  ['lucide-static/LICENSE', 'Lucide-LICENSE.txt'],
  ['qrcode-generator/dist/qrcode.mjs', 'qrcode.mjs'],
  ['@fontsource-variable/inter/LICENSE', 'Inter-LICENSE.txt'],
  ['@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'inter.woff2'],
])
  fs.copyFileSync('node_modules/' + src, path.join(out, dest))

// Keep PDF processing offline, including fallback fonts and image decoders.
const pdf = path.join(out, 'pdf')
fs.mkdirSync(pdf, { recursive: true })
for (const name of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
  fs.copyFileSync('node_modules/pdfjs-dist/build/' + name, path.join(pdf, name))
}
for (const name of ['LICENSE', 'cmaps', 'iccs', 'standard_fonts', 'wasm']) {
  fs.cpSync('node_modules/pdfjs-dist/' + name, path.join(pdf, name), { recursive: true })
}
