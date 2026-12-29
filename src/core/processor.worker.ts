import { processImage } from './images'
import { createPdf, splitPdf } from './pdf'
import { findDuplicates, packageZip } from './batch'
import type { Job, Message, Reply } from './jobs'

const send = (message: Message) => self.postMessage(message)
function progress(value: number) {
  send({ type: 'progress', progress: value })
}
async function work(job: Job): Promise<Reply> {
  switch (job.type) {
    case 'steps':
      return await processImage(job.file, job.steps, job.index, job.goal)
    case 'imgpdf':
    case 'merge':
      return { results: [await createPdf(job.type, job.files, job.config, progress)] }
    case 'split':
      return { results: await splitPdf(job.file, job.config, progress) }
    case 'zip':
      return { results: [await packageZip(job.results)] }
    case 'duplicates':
      return { groups: await findDuplicates(job.files, progress), results: [] }
  }
}
self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    send({ type: 'done', value: await work(data) })
  } catch (error) {
    send({ type: 'error', error: error instanceof Error ? error.message : 'unknown' })
  }
}
