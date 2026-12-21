import { encoder } from './output'

export const zipLimit = 3.5 * 2 ** 30
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0)
  return value
})

export class StoredZip {
  private parts: BlobPart[] = []
  private directory: BlobPart[] = []
  private offset = 0
  private directoryBytes = 0
  private entries = 0

  async add(path: string, contents: Iterable<BlobPart> | AsyncIterable<BlobPart>, signal: AbortSignal) {
    const name = encoder.encode(path)
    const payload: BlobPart[] = []
    let bytes = 0
    let crc = 0xffffffff
    let chunks = 0
    for await (const chunk of contents) {
      if (chunks++ % 16 === 0) await new Promise<void>((resolve) => setTimeout(resolve, 0))
      signal.throwIfAborted()
      const part = typeof chunk === 'string' ? encoder.encode(chunk) : chunk
      const data = part instanceof Blob ? new Uint8Array(await part.arrayBuffer())
        : ArrayBuffer.isView(part) ? new Uint8Array(part.buffer, part.byteOffset, part.byteLength) : new Uint8Array(part)
      bytes += data.byteLength
      if (this.offset + bytes + this.directoryBytes + name.length * 2 + 98 > zipLimit) {
        throw new Error('O ZIP ultrapassa o limite de 3,5 GiB. Reduza o escopo da exportação.')
      }
      for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8)
      payload.push(part)
    }
    const local = header(30, 0x04034b50)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0x800, true)
    local.setUint16(12, 33, true)
    local.setUint32(14, crc ^ 0xffffffff, true)
    local.setUint32(18, bytes, true)
    local.setUint32(22, bytes, true)
    local.setUint16(26, name.length, true)
    const central = header(46, 0x02014b50)
    central.setUint16(4, 20, true)
    central.setUint16(6, 20, true)
    new Uint8Array(central.buffer).set(new Uint8Array(local.buffer, 6, 22), 8)
    central.setUint32(42, this.offset, true)
    this.parts.push(local.buffer, name, new Blob(payload))
    this.directory.push(central.buffer, name)
    this.offset += 30 + name.length + bytes
    this.directoryBytes += 46 + name.length
    this.entries++
  }

  finish() {
    const footer = header(22, 0x06054b50)
    footer.setUint16(8, this.entries, true)
    footer.setUint16(10, this.entries, true)
    footer.setUint32(12, this.directoryBytes, true)
    footer.setUint32(16, this.offset, true)
    return new Blob([...this.parts, ...this.directory, footer.buffer], { type: 'application/zip' })
  }
}

function header(size: number, magic: number) {
  const view = new DataView(new ArrayBuffer(size))
  view.setUint32(0, magic, true)
  return view
}
