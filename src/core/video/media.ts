import { inspectImage } from '../images'
import { VideoError, type CoverFormat, type MovieResult } from './model'

export function checkSignal(signal: AbortSignal) {
  if (signal.aborted) throw new VideoError('canceled')
}
export function releaseMedia(video?: HTMLVideoElement | null) {
  if (!video) return
  video.pause()
  video.removeAttribute('src')
  video.load()
}

function waitFor(
  video: HTMLVideoElement,
  event: 'loadeddata' | 'seeked',
  signal: AbortSignal,
  action: () => void,
) {
  return new Promise<void>((resolve, reject) => {
    let timer = 0
    const cleanup = () => {
      window.clearTimeout(timer)
      video.removeEventListener(event, ready)
      video.removeEventListener('error', failed)
      video.removeEventListener('encrypted', encrypted)
      signal.removeEventListener('abort', abort)
    }
    function fail(reason: VideoError) {
      cleanup()
      reject(reason)
    }
    const failed = () => fail(new VideoError('decode'))
    const encrypted = () => fail(new VideoError('encrypted'))
    const abort = () => fail(new VideoError('canceled'))
    function ready() {
      if (
        !video.videoWidth ||
        !video.videoHeight ||
        video.readyState < 2 ||
        video.error ||
        !Number.isFinite(video.duration)
      )
        return failed()
      cleanup()
      resolve()
    }
    if (signal.aborted) return abort()
    timer = window.setTimeout(failed, 15000)
    video.addEventListener(event, ready)
    video.addEventListener('error', failed)
    video.addEventListener('encrypted', encrypted)
    signal.addEventListener('abort', abort, { once: true })
    try {
      action()
    } catch {
      failed()
    }
  })
}

function draw(video: HTMLVideoElement, width: number, height: number) {
  if (video.readyState < 2 || video.seeking || !video.videoWidth || !video.videoHeight || video.error)
    throw new VideoError('decode')
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new VideoError('capture')
  ctx.drawImage(video, 0, 0, width, height)
  return canvas
}

export async function loadPicture(video: HTMLVideoElement, url: string, signal: AbortSignal) {
  await waitFor(video, 'loadeddata', signal, () => {
    video.playsInline = true
    video.preload = 'auto'
    video.src = url
    video.load()
  })
  checkSignal(signal)
  // Force a canvas readback as well as checking that the decoder has a picture.
  // A legitimate all-black frame is a valid result.
  draw(video, 8, 8).getContext('2d')!.getImageData(0, 0, 8, 8)
}

export async function seekPicture(video: HTMLVideoElement, time: number, signal: AbortSignal) {
  checkSignal(signal)
  const at = Math.max(0, Math.min(time, video.duration - 0.0001))
  if (Math.abs(video.currentTime - at) < 0.00001 && video.readyState >= 2 && !video.seeking) return
  await waitFor(video, 'seeked', signal, () => {
    video.currentTime = at
  })
  checkSignal(signal)
  if (Math.abs(video.currentTime - at) > 0.05) throw new VideoError('decode')
}

export async function captureFrame(
  video: HTMLVideoElement,
  time: number,
  format: CoverFormat,
  signal: AbortSignal,
) {
  video.pause()
  await seekPicture(video, time, signal)
  const width = video.videoWidth,
    height = video.videoHeight
  const canvas = draw(video, width, height)
  try {
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/' + format, 0.94))
    checkSignal(signal)
    if (!blob) throw new VideoError('capture')
    const facts = await inspectImage(blob)
    checkSignal(signal)
    if (
      facts.format !== format ||
      facts.height !== height ||
      facts.width !== width ||
      facts.bytes === 0
    )
      throw new VideoError('verification')
    return { blob, width, height }
  } finally {
    canvas.width = canvas.height = 0
  }
}

export async function sampleOutput(
  result: MovieResult,
  signal: AbortSignal,
  report: (fraction: number) => void,
) {
  const video = document.createElement('video')
  video.muted = true
  const url = URL.createObjectURL(result.blob)
  try {
    await loadPicture(video, url, signal)
    if (
      video.videoWidth !== result.width ||
      video.videoHeight !== result.height ||
      Math.abs(video.duration - result.duration) > 0.06
    )
      throw new VideoError('verification')
    const frames = [0, result.duration / 2, Math.max(0, result.duration - 0.02)]
    for (const [index, at] of frames.entries()) {
      await seekPicture(video, at, signal)
      draw(video, 32, 18).getContext('2d')!.getImageData(0, 0, 32, 18)
      report((index + 1) / frames.length)
    }
  } finally {
    releaseMedia(video)
    URL.revokeObjectURL(url)
  }
}

// A separate muted decoder leaves the user's playback position untouched.
// This is optional decoration. Failed seeks never prevent use of the timeline.
export async function paintTimeline(
  canvas: HTMLCanvasElement,
  url: string,
  duration: number,
  signal: AbortSignal,
) {
  const video = document.createElement('video')
  video.muted = true
  const context = canvas.getContext('2d')
  if (!context) return
  const count = 10,
    cell = 142,
    height = 80
  canvas.width = count * cell
  canvas.height = height
  try {
    await loadPicture(video, url, signal)
    const scale = Math.max(cell / video.videoWidth, height / video.videoHeight)
    const w = cell / scale,
      h = height / scale
    for (let i = 0; i < count; i++) {
      await seekPicture(video, ((i + 0.5) * duration) / count, signal)
      context.drawImage(
        video,
        (video.videoWidth - w) / 2,
        (video.videoHeight - h) / 2,
        w,
        h,
        i * cell,
        0,
        cell,
        height,
      )
    }
    canvas.dataset.ready = 'true'
  } finally {
    releaseMedia(video)
  }
}
