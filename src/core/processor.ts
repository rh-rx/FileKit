import Processor from './processor.worker?worker&inline'
import { processImage } from './images'
import type { Job, Message, Reply } from './jobs'
import { download, type ResultFile } from './files'

export class Executor {
  private worker?: Worker
  private fail?: (error: Error) => void
  stopped = false

  async execute(job: Job, progress: (value: number) => void = () => {}): Promise<Reply> {
    if (this.stopped) throw new Error('stopped')
    if (!('OffscreenCanvas' in window) || !('createImageBitmap' in window)) {
      if (job.type === 'steps') {
        return await processImage(job.file, job.steps, job.index, job.goal)
      }
      if (job.type === 'imgpdf') throw new Error('canvas')
    }
    const worker = (this.worker ??= new Processor())
    return new Promise((resolve, reject) => {
      this.fail = reject
      worker.onmessage = ({ data }: MessageEvent<Message>) => {
        if (data.type === 'progress') {
          progress(data.progress)
          return
        }
        this.fail = undefined
        if (data.type === 'error') reject(new Error(data.error))
        else resolve(data.value)
      }
      worker.onerror = () => {
        this.worker?.terminate()
        this.worker = undefined
        reject(new Error('worker'))
      }
      worker.postMessage(job)
    })
  }
  stop() {
    this.stopped = true
    this.worker?.terminate()
    this.fail?.(new Error('stopped'))
  }
}

export async function saveResults(results: ResultFile[]) {
  if (results.length === 1) {
    download(results[0])
    return
  }
  if (results.length === 0) return
  if (results.reduce((v, r) => v + r.blob.size, 0) > 400 * 1024 ** 2) throw new Error('zipLimit')
  const executor = new Executor()
  try {
    const archive = await executor.execute({
      type: 'zip',
      results: results.map(({ name, blob }) => ({ name, blob })),
    })
    download(archive.results[0])
  } finally {
    executor.stop()
  }
}
