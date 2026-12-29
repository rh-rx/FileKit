import { localData } from '../packs'
import type { MediaJob, JobOutput, Progress } from './model'

export async function studioExample(id: 'scan' | 'speech', signal: AbortSignal) {
  const pdf = id === 'scan',
    ext = pdf ? 'pdf' : 'wav',
    type = pdf ? 'application/pdf' : 'audio/wav'
  let blob = localData(id, type)
  if (!blob) {
    const path = import.meta.env.DEV
      ? '/docs/sample-' + id + '.' + ext
      : document.querySelector<HTMLMetaElement>('meta[name=filekit-' + id + ']')?.content
    if (!path) throw Error('sample')
    const response = await fetch(path, { signal, mode: 'same-origin' })
    if (!response.ok) throw Error('sample')
    blob = await response.blob()
  }
  return new File([blob], pdf ? 'FileKit-Scan.pdf' : 'FileKit-Meeting.wav', { type })
}
export function runMedia<T extends MediaJob>(
  job: T,
  signal: AbortSignal,
  onProgress: Progress = () => {},
): Promise<JobOutput<T>> {
  return new Promise((ok, fail) => {
    let worker: Worker | undefined,
      url = '',
      timer = 0
    function cleanup() {
      worker?.terminate()
      if (url) URL.revokeObjectURL(url)
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
    }
    const reject = (code: string) => {
      cleanup()
      fail(Error(code))
    }
    const abort = () => reject('canceled')
    const watch = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => reject('timeout'), 120000)
    }
    if (signal.aborted) return abort()
    signal.addEventListener('abort', abort, { once: true })
    try {
      const inline = localData('studio', 'text/javascript')
      if (inline) url = URL.createObjectURL(inline)
      const path = import.meta.env.DEV
        ? '/src/core/studio/studio.worker.ts'
        : url || document.querySelector<HTMLMetaElement>('meta[name=filekit-studio]')?.content
      if (!path) throw Error()
      worker = new Worker(path, { type: import.meta.env.DEV ? 'module' : 'classic' })
      worker.onmessage = ({ data }) => {
        if (data.type === 'progress') {
          watch()
          onProgress(data.stage, data.fraction)
          return
        }
        if (data.type === 'error') return reject(data.code)
        cleanup()
        ok(data.result)
      }
      worker.onerror = worker.onmessageerror = () => reject('worker')
      watch()
      worker.postMessage(job, job.action === 'mp3' ? [job.samples.buffer] : [])
    } catch {
      reject('worker')
    }
  })
}
