// A synthetic TIFF GPS directory pointer. The GPS directory is empty, with no coordinates.
export function taggedJpeg(image: Buffer, bigEndian = false) {
  const tiff = Buffer.alloc(32)
  tiff.write(bigEndian ? 'MM' : 'II')
  const write16 = (at: number, value: number) =>
    bigEndian ? tiff.writeUInt16BE(value, at) : tiff.writeUInt16LE(value, at)
  const write32 = (at: number, value: number) =>
    bigEndian ? tiff.writeUInt32BE(value, at) : tiff.writeUInt32LE(value, at)
  write16(2, 42)
  write32(4, 8)
  write16(8, 1)
  write16(10, 0x8825)
  write16(12, 4)
  write32(14, 1)
  write32(18, 26)
  const app = Buffer.from([0xff, 0xe1, 0, 2 + 6 + tiff.length])
  return Buffer.concat([image.subarray(0, 2), app, Buffer.from('Exif\0\0'), tiff, image.subarray(2)])
}
export const legacySteps = [
  { kind: 'compress', value: { mode: 'size', kb: 8, quality: 82, format: 'jpeg', shrink: true } },
  { kind: 'convert', value: { format: 'png', quality: 90 } },
] as const
