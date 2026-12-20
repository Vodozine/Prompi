export const imageFile = /\.(png|jpe?g|webp|gif|bmp|avif)$/i

export async function encode(canvas) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.95))
  if (!blob) throw Error('Page could not be rendered.')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

// Store a single static page using the same portable format as PDF imports.
export async function importImage(file, maxEdge = 4096) {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error('Could not decode ' + file.name + '. Choose a valid image.')
  })
  try {
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return { width: canvas.width, height: canvas.height, src: await encode(canvas) }
  } finally {
    bitmap.close()
  }
}
