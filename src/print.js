import workerSource from './print-worker.js?raw'

// All lengths are metres. Adjacent panels share actual columns of the same
// full-size raster, including when a pixel centre falls on a fractional mm.
export function planPrint({ width, length, dpi, roll = 0, overlap = 0 }) {
  const ppm = dpi / 0.0254
  const w = Math.round(width * ppm)
  const h = Math.round(length * ppm)
  const result = { w, h, ppm, tiles: [], overlapPx: 0, totalPixels: 0 }
  const fail = error => ({ ...result, error, tiles: [] })
  if (![width, length, dpi, roll, overlap].every(Number.isFinite) ||
      width <= 0 || length <= 0 || dpi < 1 || dpi > 2400 || w < 1 || h < 1) {
    return fail('请检查画面尺寸和打印精度。')
  }
  if (w > 150000 || h > 150000 || w * h > 680e6) {
    return fail('画面过大，请调低打印精度或缩小铺装尺寸。')
  }
  if (roll < 0 || (roll > 0 && (overlap < 0 || overlap >= roll))) {
    return fail('请检查卷材宽度，重叠宽度须小于卷材宽度。')
  }
  if (roll > 0 && roll < width - 1e-10) {
    const common = Math.round(overlap * w / width)
    const advance = (roll - overlap) * w / width
    if (advance < 1 || (overlap > 0 && common === 0)) {
      return fail('当前精度下无法分幅，请调整卷材宽度、重叠量或打印精度。')
    }
    result.overlapPx = common
    // Round absolute boundaries, not a repeated panel size. This avoids
    // cumulative drift and a spurious strip for exact fits like 3 m / 1.5 m.
    const count = Math.max(2, Math.ceil((width - overlap) / (roll - overlap) - 1e-9))
    if (count > 128) return fail('分幅超过 128 幅，请增大卷材宽度或减少重叠。')
    const step = Math.min(advance, (w - common - 1) / (count - 1))
    for (let i = 0; i < count; i++) {
      const x = Math.round(i * step)
      const right = i === count - 1 ? w : Math.round((i + 1) * step) + common
      if (right - x <= common || right > w) {
        return fail('分幅太窄，请调整卷材宽度或打印精度。')
      }
      result.tiles.push({ index: i + 1, x, y: 0, w: right - x, h })
    }
  } else {
    result.tiles.push({ index: 1, x: 0, y: 0, w, h })
  }
  for (const t of result.tiles) {
    // Installation dimensions are physical, independent of integer image
    // rounding. Use these sizes for print instructions, not an inferred DPI.
    t.xM = (t.index - 1) * (roll - overlap)
    t.widthM = result.tiles.length === 1 ? width : Math.min(roll, width - t.xM)
    t.lengthM = length
    result.totalPixels += t.w * h
  }
  if (result.totalPixels > 680e6) {
    return fail('分幅后文件过大，请减少重叠或调低打印精度。')
  }
  return result
}

// Only small immutable Blob parts survive on the UI thread. Terminating
// the dedicated worker cancels rendering even in the middle of a long row.
export function startPrint({ width, length, dpi, roll = 0, overlap = 0, H, bitmap, name, extras, onProgress }) {
  const plan = planPrint({ width, length, dpi, roll, overlap })
  const zipped = roll > 0 || !!extras
  let worker, url, rejectJob, finished = false
  const parts = []
  const cleanup = () => {
    finished = true
    worker?.terminate()
    if (url) URL.revokeObjectURL(url)
    parts.length = 0
    bitmap?.close?.()
  }
  const fail = error => {
    if (finished) return
    cleanup()
    rejectJob(error)
  }
  const promise = new Promise((resolve, reject) => {
    rejectJob = reject
    if (plan.error) return fail(new Error(plan.error))
    if (!bitmap?.width || !bitmap.height || H?.length !== 9 || !Array.from(H).every(Number.isFinite)) {
      return fail(new Error('请先载入有效的图片并检查观看位置。'))
    }
    try {
      url = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
      worker = new Worker(url)
      worker.onerror = worker.onmessageerror = () => fail(new Error('无法生成文件，请在新版浏览器中重试或调低打印精度。'))
      worker.onmessage = ({ data }) => {
        if (finished) return
        if (data.error) return fail(new Error(data.error))
        if (data.part) parts.push(data.part)
        if (data.progress !== undefined) onProgress?.(data.progress, data.message)
        if (data.done && !finished) {
          try {
            const out = new Blob(parts, { type: zipped ? 'application/zip' : 'image/png' })
            cleanup()
            resolve(out)
          } catch {
            fail(new Error('浏览器空间不足，请调低打印精度后重试。'))
          }
        }
      }
      const transfer = bitmap.data ? bitmap.data.buffer : bitmap
      worker.postMessage({ plan, width, length, H, bitmap, name, zipped, extras }, [transfer])
    } catch {
      fail(new Error('无法启动打印任务，请使用新版浏览器并重新载入图片。'))
    }
  })
  return { promise, cancel: () => fail(new DOMException('已取消导出', 'AbortError')) }
}
