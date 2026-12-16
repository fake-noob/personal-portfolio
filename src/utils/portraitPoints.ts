/**
 * Sample a portrait image into a point cloud for the intro particle portrait.
 *
 * The image is drawn into an offscreen 256×256 canvas with the same
 * cover/top crop as the `<img className="object-cover object-top">` it
 * replaces. Points are then rejection-sampled from the pixels, weighted by
 * luminance so the face and the teal rim light are dense while dark clothing
 * and background stay sparse. Colours are the sampled pixel colours (the
 * photo's teal rim light carries over untouched).
 */

export interface PortraitPoints {
  count: number
  /** 3 floats per point, normalized [-0.5, 0.5] on X/Y (y up), z = 0 */
  positions: Float32Array
  /** 3 floats per point, rgb 0..1 */
  colors: Float32Array
}

const SAMPLE = 256

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function samplePortraitPoints(
  img: HTMLImageElement,
  target = 30_000,
): PortraitPoints {
  const canvas = document.createElement('canvas')
  canvas.width = SAMPLE
  canvas.height = SAMPLE
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('2D canvas unavailable')

  const iw = img.naturalWidth || img.width
  const ih = img.naturalHeight || img.height
  if (!iw || !ih) throw new Error('Image has no pixels')

  // cover crop, anchored to the top (mirrors object-cover object-top)
  const scale = Math.max(SAMPLE / iw, SAMPLE / ih)
  const sw = SAMPLE / scale
  const sh = SAMPLE / scale
  const sx = (iw - sw) / 2
  const sy = 0
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, SAMPLE, SAMPLE)
  const data = ctx.getImageData(0, 0, SAMPLE, SAMPLE).data

  const rand = mulberry32(0x9e3779b9)
  const positions = new Float32Array(target * 3)
  const colors = new Float32Array(target * 3)
  let n = 0
  const maxAttempts = target * 40

  for (let attempt = 0; attempt < maxAttempts && n < target; attempt++) {
    const px = (rand() * SAMPLE) | 0
    const py = (rand() * SAMPLE) | 0
    const o = (py * SAMPLE + px) * 4
    const a = data[o + 3] / 255
    if (a < 0.1) continue
    const r = data[o] / 255
    const g = data[o + 1] / 255
    const b = data[o + 2] / 255
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    // luminance weighting: bright areas dense, dark areas sparse
    const keep = 0.12 + 0.88 * Math.pow(lum, 1.15)
    if (rand() > keep) continue

    positions[n * 3] = px / SAMPLE - 0.5
    positions[n * 3 + 1] = 0.5 - py / SAMPLE
    positions[n * 3 + 2] = 0
    colors[n * 3] = r
    colors[n * 3 + 1] = g
    colors[n * 3 + 2] = b
    n++
  }

  return {
    count: n,
    positions: positions.subarray(0, n * 3),
    colors: colors.subarray(0, n * 3),
  }
}
