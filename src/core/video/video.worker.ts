import { inspectMovie, mediaKind, mediaInput } from './inspect'
import { remuxMovie } from './remux'
import { issueOf, type Progress, type VideoJob, type VideoReply } from './model'

const send = (reply: VideoReply) => self.postMessage(reply)
const progress: Progress = (stage, fraction) => send({ type: 'progress', stage, fraction })
async function work(job: VideoJob) {
  if (job.action === 'detect') {
    const flags: (boolean | 'audio')[] = []
    for (const file of job.files) flags.push(await mediaKind(file))
    return flags
  }
  const source = mediaInput(job.file)
  try {
    const info = await inspectMovie(source, job.file, job.limits, progress)
    if (job.action === 'inspect') return info
    return await remuxMovie(source, info, job.plan, progress)
  } finally {
    source.dispose()
  }
}
self.onmessage = async ({ data }: MessageEvent<VideoJob>) => {
  try {
    send({ type: 'done', result: await work(data) })
  } catch (error) {
    send({ type: 'error', code: issueOf(error, data.action === 'export' ? 'verification' : 'invalid') })
  }
}
