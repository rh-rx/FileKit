// FileKit modification to the released Matcha/Vocos voice. Both upstream model
// files are Apache-2.0. The exact sherpa archive is pinned by scripts/packs.mjs.
import { createHash } from 'node:crypto'

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
export const voiceVersion = '2.0.4-f15-shuffle1'

// Traverse the three levels of protobuf needed for the two pinned ONNX models.
// Skip embedded graph operations, strings, lookup data and all other tensors.
function* fields(data, start, end) {
  let i = start
  function integer() {
    let value = 0
    for (let n = 0; n < 10 && i < end; n++) {
      const b = data[i++]
      value += (b & 127) * 2 ** (7 * n)
      if (b < 128) return value
    }
    throw Error('Invalid ONNX field')
  }
  while (i < end) {
    const key = integer(),
      tag = key >>> 3,
      wire = key & 7
    if (!tag) throw Error('Invalid protobuf tag')
    if (wire === 0) {
      yield { tag, value: integer() }
      continue
    }
    const size = wire === 2 ? integer() : wire === 1 ? 8 : wire === 5 ? 4 : -1
    if (size < 0 || i + size > end) throw Error('Unexpected ONNX field length')
    yield { tag, start: i, end: i + size }
    i += size
  }
}
function roundLargeWeights(data, start, end) {
  let modified = 0
  for (const graph of fields(data, start, end)) {
    if (graph.tag !== 7) continue // ModelProto.graph
    for (const tensor of fields(data, graph.start, graph.end)) {
      if (tensor.tag !== 5) continue // GraphProto.initializer
      const entries = [...fields(data, tensor.start, tensor.end)]
      if (entries.find((f) => f.tag === 2)?.value !== 1) continue // FLOAT
      const raw = entries.find((f) => f.tag === 9)
      if (!raw || raw.end - raw.start < 32768) continue
      if ((raw.end - raw.start) % 4) throw Error('Misaligned float tensor')
      const view = new DataView(data.buffer, data.byteOffset + raw.start, raw.end - raw.start)
      for (let i = 0; i < view.byteLength; i += 4) {
        const bits = view.getUint32(i, true)
        // Keep the full exponent and 15 fraction bits. Round ties to even.
        const rounded = (bits + 127 + ((bits >>> 8) & 1)) & 0xffffff00
        if ((rounded & 0x7f800000) === 0x7f800000) throw Error('Non-finite model parameter')
        view.setUint32(i, rounded, true)
      }
      modified += view.byteLength
    }
  }
  return modified
}

export function compactVoice(data) {
  if (digest(data) !== 'c88f8ec4eda56e7489fbdc6b53db32017d3f952955e93e4de1e57d9b02572869')
    throw Error('Review model file map before updating the pinned speech release')
  // Start/end offsets from the vendor Emscripten package metadata.
  const matcha = roundLargeWeights(data, 1464428, 77181510)
  const vocos = roundLargeWeights(data, 77355768, 131238616)
  if (matcha !== 74111488 || vocos !== 53579776) throw Error('Unexpected model tensors')
  // Group equal significance bytes before gzip. Each 64 KiB block can be
  // restored independently in the speech worker with one small scratch buffer.
  const block = new Uint8Array(65536)
  for (let base = 0; base + block.length <= data.length; base += block.length) {
    block.set(data.subarray(base, base + block.length))
    for (let n = 0; n < 16384; n++) {
      data[base + n] = block[n * 4]
      data[base + n + 16384] = block[n * 4 + 1]
      data[base + n + 32768] = block[n * 4 + 2]
      data[base + n + 49152] = block[n * 4 + 3]
    }
  }
  if (digest(data) !== '75b8067bb2a35b97e3d8f2825c4884abbc1a048b487340e6b1cb7a50c60a208a')
    throw Error('Unexpected compact voice bytes')
  return data
}
