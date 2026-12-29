import {
  VideoError,
  videoLimits,
  type JobResult,
  type VideoJob,
  type Progress,
  type VideoReply,
} from './model'

export function deviceLimits() {
  const nav = navigator as Navigator & { userAgentData?: { mobile: boolean }; deviceMemory?: number }
  const portable =
    nav.userAgentData?.mobile ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent) ||
    (nav.maxTouchPoints > 1 && /Mac/.test(nav.platform)) ||
    (nav.deviceMemory ?? 8) <= 2
  return videoLimits(portable)
}

function localAsset(key: 'video' | 'sample') {
  const tag = document.querySelector<HTMLMetaElement>('meta[name=filekit-' + key + ']')
  if (!tag?.content) throw new VideoError(key === 'video' ? 'worker' : 'sample')
  const url = new URL(tag.content, document.baseURI)
  if (url.origin !== location.origin) throw new VideoError('worker')
  return url.href
}
function embedded(key: string, type: string) {
  const code = document.getElementById('filekit-' + key)?.textContent
  if (!code) return
  const binary = atob(code)
  const data = new Uint8Array(binary.length)
  for (let i = 0; i < data.length; i++) data[i] = binary.charCodeAt(i)
  return new Blob([data], { type })
}
export async function exampleVideo(signal: AbortSignal) {
  let blob = embedded('sample', 'video/mp4')
  if (!blob) {
    const url = import.meta.env.DEV ? '/docs/sample-video.mp4' : localAsset('sample')
    const response = await fetch(url, { signal, mode: 'same-origin' })
    if (!response.ok) throw new VideoError('sample')
    blob = await response.blob()
  }
  return new File([blob], 'Alpine-lake.mp4', { type: 'video/mp4' })
}

// One short-lived worker per job. Termination also releases demuxer caches,
// incomplete output buffers, and the standalone worker's object URL.
export function runVideo<T extends VideoJob>(
  job: T,
  signal: AbortSignal,
  onProgress: Progress = () => {},
): Promise<JobResult<T>> {
  return new Promise((resolve, reject) => {
    let worker: Worker | undefined, url: string | undefined
    let timer = 0
    const cleanup = () => {
      worker?.terminate()
      if (url) URL.revokeObjectURL(url)
      signal.removeEventListener('abort', abort)
      clearTimeout(timer)
    }
    const fail = (e: VideoError) => {
      cleanup()
      reject(e)
    }
    function abort() {
      fail(new VideoError('canceled'))
    }
    if (signal.aborted) return abort()
    signal.addEventListener('abort', abort, { once: true })
    function watch() {
      clearTimeout(timer)
      timer = window.setTimeout(
        () => fail(new VideoError('timeout')),
        job.action === 'detect' ? 15000 : 60000,
      )
    }
    try {
      const inline = embedded('video', 'text/javascript')
      if (inline) url = URL.createObjectURL(inline)
      if (import.meta.env.DEV) {
        const path = '/src/core/video/video.worker.ts'
        worker = new Worker(path, { type: 'module' })
      } else worker = new Worker(url ?? localAsset('video'))
      watch()
      worker.onmessage = ({ data }: MessageEvent<VideoReply>) => {
        if (data.type === 'progress') {
          watch()
          onProgress(data.stage, data.fraction)
          return
        }
        if (data.type === 'error') return fail(new VideoError(data.code))
        cleanup()
        resolve(data.result as JobResult<T>)
      }
      worker.onerror = worker.onmessageerror = () => fail(new VideoError('worker'))
      worker.postMessage(job)
    } catch {
      fail(new VideoError('worker'))
    }
  })
}
