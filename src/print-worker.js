import { Zip, ZipPassThrough, Zlib } from 'fflate'

// PNG is assembled from scanline blocks. Only the imported picture needs
// a canvas, never the potentially much larger destination.
const crcTable = new Uint32Array(256)
for (let i = 0; i < 256; i++) {
  let n = i
  for (let k = 0; k < 8; k++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0)
  crcTable[i] = n
}
function chunk(type, data = new Uint8Array()) {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  for (let i = 0; i < 4; i++) out[i + 4] = type.charCodeAt(i)
  out.set(data, 8)
  let crc = -1
  for (let i = 4; i < out.length - 4; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ out[i]) & 255]
  view.setUint32(out.length - 4, ~crc)
  return out
}
function pngHeader(push, w, h, ppm) {
  push(Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10))
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, w)
  view.setUint32(4, h)
  header[8] = 8
  header[9] = 6 // straight RGBA
  push(chunk('IHDR', header))
  push(chunk('sRGB', Uint8Array.of(0)))
  const density = new Uint8Array(9)
  const size = new DataView(density.buffer)
  size.setUint32(0, Math.round(ppm))
  size.setUint32(4, Math.round(ppm))
  density[8] = 1
  push(chunk('pHYs', density))
}
function deflater(push) {
  const emit = bytes => { if (bytes.length) push(chunk('IDAT', bytes)) }
  if (typeof CompressionStream === 'function') {
    const stream = new CompressionStream('deflate')
    const writer = stream.writable.getWriter()
    const draining = stream.readable.pipeTo(new WritableStream({ write: emit }))
    draining.catch(() => {}) // surfaced below by write or close
    return {
      write: bytes => writer.write(bytes),
      async close() { await writer.close(); await draining }
    }
  }
  const stream = new Zlib({ level: 3 }, emit)
  return { write: bytes => stream.push(bytes), close: () => stream.push(new Uint8Array(), true) }
}

function getImage(bitmap) {
  if (bitmap.data) return bitmap
  if (typeof OffscreenCanvas !== 'function') throw new Error('浏览器无法读取此图，请换用新版浏览器。')
  const { width, height } = bitmap
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  const image = ctx.getImageData(0, 0, width, height)
  canvas.width = canvas.height = 1
  return image
}

function rasterizer({ H, bitmap, width, length, plan }) {
  const { width: sw, height: sh, data: src } = getImage(bitmap)
  // H and -H describe the same projective transform. Choose a positive
  // denominator inside the source to clip the four edges as half-planes.
  const [a,b,c,d,e,f,g,h,k] = H
  const j0 = d*h-e*g, j1 = b*g-a*h, j2 = a*e-b*d
  const determinant = c*j0 + f*j1 + k*j2
  if (!determinant || [j2, j2+j0, j2+j1, j2+j1+j0].some(n => n*j2 <= 0)) {
    throw new Error('此角度下画面超出了地面，请调整观看位置后重试。')
  }
  const sign = Math.sign(determinant * j2)
  const dx = sign * width / plan.w
  const dy = sign * length / plan.h
  const ax = a*dx, ay = b*dy, ac = c*sign
  const bx = d*dx, by = e*dy, bc = f*sign
  const zx = g*dx, zy = h*dy, zc = k*sign
  const u0 = (Math.abs(ax)+Math.abs(ay)) * .5
  const v0 = (Math.abs(bx)+Math.abs(by)) * .5
  const u1 = (Math.abs(zx-ax)+Math.abs(zy-ay)) * .5
  const v1 = (Math.abs(zx-bx)+Math.abs(zy-by)) * .5
  const limit = Math.max(
    Math.max(Math.abs(ax),Math.abs(ax-zx))*sw + Math.max(Math.abs(bx),Math.abs(bx-zx))*sh,
    Math.max(Math.abs(ay),Math.abs(ay-zy))*sw + Math.max(Math.abs(by),Math.abs(by-zy))*sh
  ) / 1.2
  let R, G, B, A
  function sample(u, v) {
    const x = Math.max(0, Math.min(sw-1, u*sw - .5))
    const y = Math.max(0, Math.min(sh-1, v*sh - .5))
    const ix = x | 0, iy = y | 0
    const fx = x-ix, fy = y-iy
    const tl = (iy*sw+ix)*4, tr = ix+1 < sw ? tl+4 : tl
    const bl = iy+1 < sh ? tl+sw*4 : tl, br = bl+(tr-tl)
    // Weight in premultiplied alpha to avoid dark halos near cutouts.
    const p = (1-fx)*(1-fy)*src[tl+3], q = fx*(1-fy)*src[tr+3]
    const r = (1-fx)*fy*src[bl+3], s = fx*fy*src[br+3]
    A += p+q+r+s
    R += p*src[tl]   + q*src[tr]   + r*src[bl]   + s*src[br]
    G += p*src[tl+1] + q*src[tr+1] + r*src[bl+1] + s*src[br+1]
    B += p*src[tl+2] + q*src[tr+2] + r*src[bl+2] + s*src[br+2]
  }
  return (buf, offset, row, tile) => {
    buf[offset++] = 1 // PNG Sub filter
    let prevR = 0, prevG = 0, prevB = 0, prevA = 0
    const ry = row + .5
    const au = ay*ry+ac, bv = by*ry+bc, zz = zy*ry+zc
    // Always use global pixel centres (not repeated addition): even
    // near an edge the same overlapping pixel is bit-exact in each file.
    for (let x = tile.x + .5, end = tile.x + tile.w; x < end; x++) {
      const U = ax*x+au, V = bx*x+bv, Z = zx*x+zz
      let red = 0, green = 0, blue = 0, alpha = 0
      if (U >= -u0 && V >= -v0 && Z-U >= -u1 && Z-V >= -v1) {
        // A perfectly aligned edge is fully covered. Tolerate arithmetic
        // noise there so an unwarped 1:1 raster remains exactly unchanged.
        const edge = U < u0*.999999999 || V < v0*.999999999 ||
                     Z-U < u1*.999999999 || Z-V < v1*.999999999
        R = G = B = A = 0
        const u = U/Z, v = V/Z
        let nx = edge ? 4 : 1, ny = nx
        // Supersample only where the source is reduced or cropped. Bound
        // the footprint separately in each axis for oblique views.
        if (Z > 0 && Z < limit) {
          const fx = (Math.abs(ax-u*zx)*sw + Math.abs(bx-v*zx)*sh) / Z
          const fy = (Math.abs(ay-u*zy)*sw + Math.abs(by-v*zy)*sh) / Z
          if (fx > 1.2) nx = Math.min(8, Math.max(nx, Math.ceil(fx)))
          if (fy > 1.2) ny = Math.min(8, Math.max(ny, Math.ceil(fy)))
        }
        if (nx === 1 && ny === 1) {
          sample(u, v)
        } else {
          for (let sy = 0; sy < ny; sy++) {
            const py = (sy+.5)/ny-.5
            for (let sx = 0; sx < nx; sx++) {
              const px = (sx+.5)/nx-.5
              const m = U+ax*px+ay*py, n = V+bx*px+by*py, z = Z+zx*px+zy*py
              if (m >= 0 && n >= 0 && m < z && n < z) sample(m/z, n/z)
            }
          }
        }
        alpha = (A/(nx*ny) + .5) | 0
        if (alpha) {
          red = (R/A+.5) | 0
          green = (G/A+.5) | 0
          blue = (B/A+.5) | 0
        }
      }
      buf[offset++] = red-prevR
      buf[offset++] = green-prevG
      buf[offset++] = blue-prevB
      buf[offset++] = alpha-prevA
      prevR = red; prevG = green; prevB = blue; prevA = alpha
    }
  }
}

function outputStream() {
  let parts = [], size = 0, total = 0
  function flush() {
    if (!size) return
    self.postMessage({ part: new Blob(parts) })
    parts = []
    size = 0
  }
  function emit(bytes) {
    total += bytes.length
    if (total > 1.2 * 1024 ** 3) throw new Error('文件超过 1.2 GB，请调低打印精度。')
    parts.push(bytes)
    size += bytes.length
    if (size >= 2 ** 21) flush()
  }
  return { emit, flush }
}
function safeName(value) {
  return (String(value || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim().slice(0, 140) || '地面图')
}
async function run(job) {
  const { plan, zipped, extras, name } = job
  self.postMessage({ progress: 0, message: '正在读取原图' })
  const renderRow = rasterizer(job)
  const out = outputStream()
  const zip = zipped && new Zip((error, bytes) => {
    if (error) throw error
    out.emit(bytes)
  })
  const count = plan.tiles.length
  let pixels = 0, last = -1e6
  for (const tile of plan.tiles) {
    const { w, h, index } = tile
    const number = String(index).padStart(Math.max(2, String(count).length), '0')
    const label = count > 1 ? '正在生成第 ' + index + ' / ' + count + ' 幅' : '正在生成喷绘图'
    const file = zipped && new ZipPassThrough(number + '_' + safeName(name) + '.png')
    if (file) zip.add(file)
    const push = zipped ? (bytes, end = false) => file.push(bytes, end) : out.emit
    pngHeader(push, w, h, plan.ppm)
    const compressor = deflater(push)
    const stride = 1+4*w, block = Math.max(1, Math.floor(524288/stride))
    for (let y = 0; y < h; y += block) {
      const rows = Math.min(block, h-y)
      const data = new Uint8Array(rows * stride)
      for (let i = 0; i < rows; i++) renderRow(data, i*stride, y+i, tile)
      await compressor.write(data)
      pixels += rows*w
      const now = performance.now()
      if (now-last >= 80 || y+rows === h) {
        self.postMessage({ progress: .99*pixels/plan.totalPixels, message: label })
        last = now
      }
    }
    await compressor.close()
    push(chunk('IEND'), true)
  }
  if (zipped) {
    for (const [filename, bytes] of Object.entries(extras || {})) {
      const file = new ZipPassThrough(safeName(filename))
      zip.add(file)
      file.push(bytes, true)
    }
    zip.end()
  }
  out.flush()
  self.postMessage({ done: true, progress: 1, message: '文件已生成' })
}
self.onmessage = ({ data }) => run(data).catch(err => {
  const message = err?.message || ''
  self.postMessage({ error: /[\u4e00-\u9fff]/.test(message) ? message : '导出失败，请调低打印精度或缩小原图后重试。' })
})
