import source from './model.worker.js?raw'
import { readPack, manifests } from '../packs'
import type { Cue } from './words'

export type VoiceLanguage = 'auto' | 'zh' | 'en'
export async function recognizer(
  id: 'asr' | 'tts',
  signal: AbortSignal,
  language: VoiceLanguage = 'auto',
  strong = false,
) {
  const pack = await readPack(id, signal)
  const data = await pack.bytes('data'),
    wasm = await pack.bytes('wasm')
  const files = await Promise.all(manifests[id].parts.slice(2).map(({ key }) => pack.bytes(key)))
  signal.throwIfAborted()
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
  let worker: Worker
  try {
    worker = new Worker(url)
  } finally {
    URL.revokeObjectURL(url)
  }
  const close = () => {
    worker.terminate()
    signal.removeEventListener('abort', close)
  }
  signal.addEventListener('abort', close, { once: true })
  const call = <T>(payload: object, transfer: Transferable[], progress?: (n: number) => void) =>
    new Promise<T>((resolve, reject) => {
      let timer = 0
      const cleanup = () => {
        clearTimeout(timer)
        signal.removeEventListener('abort', abort)
      }
      const fail = (reason = 'speech') => {
        cleanup()
        close()
        reject(Error(reason))
      }
      const abort = () => fail('canceled')
      const watch = () => {
        clearTimeout(timer)
        timer = window.setTimeout(() => fail('timeout'), 150000)
      }
      if (signal.aborted) return abort()
      signal.addEventListener('abort', abort, { once: true })
      worker.onmessage = ({ data }) => {
        if (data.type === 'progress') {
          watch()
          progress?.(data.fraction)
          return
        }
        if (data.type === 'error') return fail()
        cleanup()
        resolve(data.value)
      }
      worker.onerror = worker.onmessageerror = () => fail()
      watch()
      try {
        worker.postMessage(payload, transfer)
      } catch {
        fail()
      }
    })
  await call({ id, language, strong, files, data, wasm, version: manifests[id].version }, [
    ...files,
    data,
    wasm,
  ])
  return {
    close,
    generate: (text: string, speed: number) => call<Float32Array>({ text, speed }, []),
    transcribe: (samples: Float32Array<ArrayBuffer>, offset: number, progress: (n: number) => void) =>
      call<Cue[]>({ samples, offset }, [samples.buffer], progress),
  }
}
