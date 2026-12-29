import { zipSync } from 'fflate'
import { uniqueName, type ResultFile } from './files'

export async function packageZip(results: ResultFile[]): Promise<ResultFile> {
  const names = new Set<string>()
  const flat: Record<string, Uint8Array> = Object.create(null)
  for (const entry of results) {
    flat[uniqueName(entry.name, names)] = new Uint8Array(await entry.blob.arrayBuffer())
  }
  const zipped = zipSync(flat, { level: 0 })
  return { name: 'FileKit.zip', blob: new Blob([new Uint8Array(zipped)], { type: 'application/zip' }) }
}

async function identical(a: File, b: File) {
  const block = 1024 * 1024
  for (let offset = 0; offset < a.size; offset += block) {
    const [x, y] = await Promise.all(
      [a, b].map(async (f) => new Uint8Array(await f.slice(offset, offset + block).arrayBuffer())),
    )
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false
  }
  return true
}
export async function findDuplicates(files: File[], progress: (value: number) => void) {
  const counts = new Map<number, number>()
  for (const f of files) counts.set(f.size, (counts.get(f.size) ?? 0) + 1)
  const byHash = new Map<string, number[][]>()
  for (const [index, file] of files.entries()) {
    if (counts.get(file.size)! > 1) {
      const digest =
        globalThis.crypto?.subtle && file.size < 64 * 1024 ** 2
          ? new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())).join('.')
          : ''
      const key = file.size + '-' + digest
      const groups = byHash.get(key) ?? []
      let found = false
      for (const group of groups) {
        if (await identical(files[group[0]], file)) {
          group.push(index)
          found = true
          break
        }
      }
      if (!found) groups.push([index])
      byHash.set(key, groups)
    }
    progress((index + 1) / files.length)
  }
  return Array.from(byHash.values())
    .flat()
    .filter((group) => group.length > 1)
}
