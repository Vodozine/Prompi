import { getDocument, GlobalWorkerOptions } from './assets/pdf/pdf.min.mjs'

const assets = new URL('./assets/pdf/', import.meta.url).href
GlobalWorkerOptions.workerSrc = assets + 'pdf.worker.min.mjs'

function pageText(items) {
  const rows = []
  let row = '',
    baseline,
    right
  for (const item of items) {
    if (item.str == null) continue
    const [, , , , x, y] = item.transform
    const tolerance = Math.max(1, item.height * 0.45)
    if (row && Math.abs(y - baseline) > tolerance) {
      rows.push(row.trim())
      row = ''
    }
    if (row && x - right > tolerance / 3 && !row.endsWith(' ')) row += ' '
    row += item.str
    right = x + item.width
    baseline = y
    if (item.hasEOL) {
      if (row.trim()) rows.push(row.trim())
      row = ''
    }
  }
  if (row.trim()) rows.push(row.trim())
  return rows.join('\n')
}

// Remove only empty white rows at page boundaries, leaving a small gutter.
function trimPage(canvas, ctx) {
  const { width, height } = canvas
  const pixels = ctx.getImageData(0, 0, width, height).data
  function white(y) {
    const end = (y + 1) * width * 4
    for (let i = y * width * 4; i < end; i += 4) {
      if (pixels[i] < 250 || pixels[i + 1] < 250 || pixels[i + 2] < 250) return false
    }
    return true
  }
  let top = 0,
    bottom = height
  while (top < bottom && white(top)) top++
  if (top === bottom) return canvas
  while (bottom > top && white(bottom - 1)) bottom--
  const gap = Math.ceil(width / 48)
  top = Math.max(0, top - gap)
  bottom = Math.min(height, bottom + gap)
  if (!top && bottom === height) return canvas
  const cropped = document.createElement('canvas')
  cropped.width = width
  cropped.height = bottom - top
  cropped.getContext('2d').drawImage(canvas, 0, -top)
  return cropped
}

async function encode(canvas) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.95))
  if (!blob) throw Error('Page could not be rendered.')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export async function importPDF(file, progress) {
  const task = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    standardFontDataUrl: assets + 'standard_fonts/',
    cMapUrl: assets + 'cmaps/',
    wasmUrl: assets + 'wasm/',
    iccUrl: assets + 'iccs/',
    useWorkerFetch: false,
  })
  const pages = [],
    text = []
  try {
    const pdf = await task.promise
    for (let n = 1; n <= pdf.numPages; n++) {
      progress(n, pdf.numPages)
      const page = await pdf.getPage(n)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: Math.min(2048 / base.width, 4096 / base.height) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
      await page.render({ canvasContext: ctx, viewport }).promise
      const cropped = trimPage(canvas, ctx)
      pages.push({ width: cropped.width, height: cropped.height, src: await encode(cropped) })
      canvas.width = cropped.width = 0
      const content = await page.getTextContent().catch(() => null)
      text.push(content ? pageText(content.items) : '')
      page.cleanup()
    }
    // A partial transcript could silently skip an entire scanned page on stage.
    return { pages, text: text.every(Boolean) ? text.join('\n\n') : '' }
  } catch (err) {
    if (err.name === 'PasswordException') throw Error('Unlock the PDF before importing it.')
    throw err
  } finally {
    await task.destroy()
  }
}
