// A teletext screen: a grid of coloured characters, big letters from quarter blocks, and PNG and GIF files of it.
import { readFileSync, writeFileSync } from 'node:fs'
import { deflateSync, gunzipSync } from 'node:zlib'

export const [BLACK, RED, GREEN, YELLOW, BLUE, MAGENTA, CYAN, WHITE, GREY] = Array(9).keys()
export const HEAT = [9, 10, 11, 12, 13] // from no contributions to many
const RGB = ['000000', 'ff3b3b', '22e02c', 'fff22a', '2338e8', 'ff4cf0', '22eaf0', 'ffffff', '8a8a9a', '26262e', '0c5f22', '149433', '22cf3a', '9dff7a'].flatMap((h) => [...Buffer.from(h, 'hex')])

// 5 x 7 dots, one number per row, the top bit on the left.
const DOTS = {
  A: [14, 17, 17, 31, 17, 17, 17], D: [28, 18, 17, 17, 17, 18, 28], E: [31, 16, 16, 30, 16, 16, 31], H: [17, 17, 17, 31, 17, 17, 17],
  I: [7, 2, 2, 2, 2, 2, 7], L: [16, 16, 16, 16, 16, 16, 31], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14],
  R: [30, 17, 17, 30, 20, 18, 17], T: [31, 4, 4, 4, 4, 4, 4], W: [17, 17, 17, 21, 21, 21, 10],
  Y: [17, 17, 17, 10, 4, 4, 4],
}
const QUARTERS = ' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█'

export class Screen {
  constructor(w, h) { Object.assign(this, { w, h, cells: Array.from({ length: w * h }, () => [' ', WHITE, BLACK]) }) }
  put(row, col, ch, fg = WHITE, bg) {
    if (row < 0 || col < 0 || row >= this.h || col >= this.w) return
    const cell = this.cells[row * this.w + col]
    this.cells[row * this.w + col] = [ch, fg, bg ?? cell[2]]
  }
  fill(row, height, bg) { for (let r = row; r < row + height; r++) for (let c = 0; c < this.w; c++) this.put(r, c, ' ', WHITE, bg) }
  text(row, col, text, fg, bg) { [...text].forEach((ch, i) => this.put(row, col + i, ch, fg, bg)) }
  right(row, text, fg, bg) { this.text(row, this.w - 1 - text.length, text, fg, bg) }
  center(row, col, width, text, fg, bg) { this.text(row, col + ((width - text.length) >> 1), text, fg, bg) }
  big(row, col, word, fg, sx = 2, sy = 1, down = 0) {
    const mask = new Map()
    let x = 0
    for (const ch of word) {
      if (ch === ' ') { x += 3 * sx; continue }
      const width = ch === 'I' ? 3 : 5
      DOTS[ch].forEach((line, y) => { for (let b = 0; b < width; b++) if ((line >> (width - 1 - b)) & 1) for (let i = 0; i < sx; i++) for (let j = 0; j < sy; j++) {
        const px = x + b * sx + i, py = y * sy + j + down, key = (py >> 1) * 1000 + (px >> 1)
        mask.set(key, (mask.get(key) ?? 0) | (1 << ((px & 1) + (py & 1) * 2)))
      } })
      x += (width + 1) * sx
    }
    for (const [key, m] of mask) this.put(row + Math.floor(key / 1000), col + (key % 1000), QUARTERS[m], fg)
  }
}

// The letters come from a console font (PSF 2): a header, one bitmap per glyph, then the characters of each glyph.
const psf = gunzipSync(readFileSync(new URL('font.psf.gz', import.meta.url))), u = (i) => psf.readUInt32LE(i * 4)
const [START, COUNT, SIZE, GH, GW] = [u(2), u(4), u(5), u(6), u(7)], STRIDE = (GW + 7) >> 3, glyphs = new Map()
for (let i = 0, from = START + COUNT * SIZE, at = from; at < psf.length && i < COUNT; at++) {
  if (psf[at] !== 0xff) continue
  for (const ch of psf.subarray(from, at).toString('utf8').split('\ufffd')[0]) glyphs.has(ch) || glyphs.set(ch, i)
  from = at + 1
  i++
}

// Colour numbers, one per pixel. `pad` adds lines above and below, `zoom` keeps the dots sharp on a dense display.
export function pixels(s, { zoom = 2, pad = 0 } = {}) {
  const W = s.w * GW * zoom, H = (s.h * GH + 2 * pad) * zoom, px = new Uint8Array(W * H).fill(s.cells[0][2])
  s.cells.forEach(([ch, fg, bg], n) => {
    if (!glyphs.has(ch) && ch !== '■') throw new Error(`No glyph for ${ch}`)
    const at = START + (glyphs.get(ch) ?? 0) * SIZE, left = (n % s.w) * GW * zoom, top = (Math.floor(n / s.w) * GH + pad) * zoom
    for (let y = 0; y < GH * zoom; y++) for (let x = 0; x < GW * zoom; x++) {
      const gx = Math.floor(x / zoom), gy = Math.floor(y / zoom)
      const lit = ch === '■' ? gx > 0 && gx < 13 && gy > 1 && gy < 26 : psf[at + gy * STRIDE + (gx >> 3)] & (0x80 >> (gx & 7))
      px[(top + y) * W + left + x] = lit ? fg : bg
    }
  })
  return { W, H, px }
}

const CRC = Array.from({ length: 256 }, (_, k) => { for (let i = 0; i < 8; i++) k = k & 1 ? 0xedb88320 ^ (k >>> 1) : k >>> 1; return k >>> 0 })
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length)
  body.copy(out, 4)
  out.writeUInt32BE((body.reduce((c, v) => CRC[(c ^ v) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0, 8 + data.length)
  return out
}

export function png(path, { W, H, px }) {
  const head = Buffer.alloc(13), raw = Buffer.alloc((W + 1) * H)
  head.writeUInt32BE(W)
  head.writeUInt32BE(H, 4)
  head[8] = 8 // bits per pixel
  head[9] = 3 // colours from a palette
  for (let y = 0; y < H; y++) raw.set(px.subarray(y * W, y * W + W), y * (W + 1) + 1)
  writeFileSync(path, Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('PLTE', Buffer.from(RGB)), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]))
}

function lzw(px) {
  const out = []
  let bits = 0, count = 0, dict, next, wide
  const put = (code) => { bits |= code << count; count += wide; while (count >= 8) { out.push(bits & 255); bits >>>= 8; count -= 8 } }
  const reset = () => { dict = new Map(); next = 18; wide = 5 }
  reset()
  put(16)
  let cur = px[0]
  for (let i = 1; i < px.length; i++) {
    const key = cur * 16 + px[i], hit = dict.get(key)
    if (hit !== undefined) { cur = hit; continue }
    put(cur)
    if (next === 4096) { put(16); reset() } else { if (next === 1 << wide) wide++; dict.set(key, next++) }
    cur = px[i]
  }
  put(cur)
  put(17)
  if (count) out.push(bits & 255)
  const parts = [Buffer.from([4])]
  for (let i = 0; i < out.length; i += 255) parts.push(Buffer.from([Math.min(255, out.length - i)]), Buffer.from(out.slice(i, i + 255)))
  return Buffer.concat([...parts, Buffer.from([0])])
}

// Frames are { W, H, px, delay }, the delay in hundredths of a second. Each one stores only the box that changed.
export function gif(path, frames) {
  const { W, H } = frames[0], word = (v) => [v & 255, v >> 8]
  const parts = [Buffer.from('GIF89a'), Buffer.from([...word(W), ...word(H), 0xb3, 0, 0, ...RGB, ...Array(48 - RGB.length).fill(0), 0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0])]
  let before = null
  for (const { px, delay } of frames) {
    let x0 = W, y0 = H, x1 = 0, y1 = 0
    for (let i = 0; i < px.length; i++) if (!before || px[i] !== before[i]) { const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    if (x0 > x1) x0 = y0 = 0
    const w = x1 - x0 + 1, h = y1 - y0 + 1, box = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) box.set(px.subarray((y0 + y) * W + x0, (y0 + y) * W + x0 + w), y * w)
    parts.push(Buffer.from([0x21, 0xf9, 4, 4, ...word(delay), 0, 0, 0x2c, ...word(x0), ...word(y0), ...word(w), ...word(h), 0]), lzw(box))
    before = px
  }
  writeFileSync(path, Buffer.concat([...parts, Buffer.from([0x3b])]))
}
