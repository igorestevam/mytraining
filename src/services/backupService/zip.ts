import { deflateSync, inflateSync } from 'fflate';

/**
 * Contêiner ZIP mínimo, pensado para a memória limitada do iPhone:
 *  - Escrita: entradas "stored" (sem recompressão) referenciam o Blob original do vídeo,
 *    portanto o arquivo final é montado com `new Blob([...partes])` sem copiar os vídeos
 *    para a memória do JavaScript. O JSON é comprimido com DEFLATE (fflate).
 *  - Leitura: lê apenas o diretório central e devolve fatias (`Blob.slice`) de cada entrada,
 *    sem carregar o ZIP inteiro.
 * Não suporta ZIP64 (limite de 4 GB por arquivo de backup), o que é verificado antes da exportação.
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32Update(crc: number, data: Uint8Array): number {
  let c = crc ^ 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** CRC-32 de um Blob lido em blocos (memória limitada). */
export async function crc32OfBlob(blob: Blob, chunkSize = 4 * 1024 * 1024): Promise<number> {
  let crc = 0;
  for (let offset = 0; offset < blob.size; offset += chunkSize) {
    const buf = new Uint8Array(await blob.slice(offset, offset + chunkSize).arrayBuffer());
    crc = crc32Update(crc, buf);
  }
  return crc;
}

export const ZIP_MAX_BYTES = 0xffffffff - 1024 * 1024;

export interface ZipInputEntry {
  name: string;
  data: Blob | Uint8Array;
  /** true para comprimir (JSON). Vídeos são armazenados sem recompressão. */
  compress?: boolean;
}

const enc = new TextEncoder();

function dosDateTime(d: Date): { time: number; date: number } {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

function u8(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return new Uint8Array(bytes) as Uint8Array<ArrayBuffer>;
}

export async function createZip(entries: ZipInputEntry[], modified = new Date()): Promise<Blob> {
  const parts: BlobPart[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const { time, date } = dosDateTime(modified);

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    let payload: Blob | Uint8Array;
    let method = 0;
    let crc: number;
    let uncompressedSize: number;

    if (entry.data instanceof Uint8Array) {
      crc = crc32Update(0, entry.data);
      uncompressedSize = entry.data.length;
      if (entry.compress) {
        payload = deflateSync(entry.data, { level: 6 });
        method = 8;
      } else {
        payload = entry.data;
      }
    } else {
      crc = await crc32OfBlob(entry.data);
      uncompressedSize = entry.data.size;
      payload = entry.data;
    }
    const compressedSize = payload instanceof Blob ? payload.size : payload.length;

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8
    local.setUint16(8, method, true);
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, compressedSize, true);
    local.setUint32(22, uncompressedSize, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    parts.push(local.buffer, u8(nameBytes), payload instanceof Blob ? payload : u8(payload));

    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, method, true);
    cd.setUint16(12, time, true);
    cd.setUint16(14, date, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, compressedSize, true);
    cd.setUint32(24, uncompressedSize, true);
    cd.setUint16(28, nameBytes.length, true);
    cd.setUint32(42, offset, true);
    const cdBytes = new Uint8Array(46 + nameBytes.length);
    cdBytes.set(new Uint8Array(cd.buffer), 0);
    cdBytes.set(nameBytes, 46);
    central.push(cdBytes);

    offset += 30 + nameBytes.length + compressedSize;
    if (offset > ZIP_MAX_BYTES) throw new Error('O backup excede o tamanho máximo suportado (4 GB).');
  }

  const cdSize = central.reduce((a, c) => a + c.length, 0);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(8, entries.length, true);
  eocd.setUint16(10, entries.length, true);
  eocd.setUint32(12, cdSize, true);
  eocd.setUint32(16, offset, true);
  parts.push(...central.map(u8), eocd.buffer);
  return new Blob(parts, { type: 'application/zip' });
}

export interface ZipEntryInfo {
  name: string;
  method: number;
  crc: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

export class ZipFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ZipFormatError';
  }
}

const dec = new TextDecoder('utf-8', { fatal: false });

export async function readZipDirectory(file: Blob): Promise<ZipEntryInfo[]> {
  if (file.size < 22) throw new ZipFormatError('Arquivo ZIP inválido ou corrompido.');
  const tailSize = Math.min(file.size, 65_557);
  const tail = new DataView(await file.slice(file.size - tailSize).arrayBuffer());
  let eocdPos = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) throw new ZipFormatError('Arquivo ZIP inválido ou corrompido.');
  const count = tail.getUint16(eocdPos + 10, true);
  const cdSize = tail.getUint32(eocdPos + 12, true);
  const cdOffset = tail.getUint32(eocdPos + 16, true);
  if (cdOffset + cdSize > file.size) throw new ZipFormatError('Arquivo ZIP truncado.');
  if (count > 10_000) throw new ZipFormatError('O ZIP contém arquivos demais.');
  const cd = new DataView(await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer());
  const entries: ZipEntryInfo[] = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > cd.byteLength || cd.getUint32(p, true) !== 0x02014b50) {
      throw new ZipFormatError('Diretório do ZIP corrompido.');
    }
    const method = cd.getUint16(p + 10, true);
    const crc = cd.getUint32(p + 16, true);
    const compressedSize = cd.getUint32(p + 20, true);
    const uncompressedSize = cd.getUint32(p + 24, true);
    const nameLen = cd.getUint16(p + 28, true);
    const extraLen = cd.getUint16(p + 30, true);
    const commentLen = cd.getUint16(p + 32, true);
    const localHeaderOffset = cd.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));
    entries.push({ name, method, crc, compressedSize, uncompressedSize, localHeaderOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function dataStart(file: Blob, entry: ZipEntryInfo): Promise<number> {
  const h = new DataView(await file.slice(entry.localHeaderOffset, entry.localHeaderOffset + 30).arrayBuffer());
  if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw new ZipFormatError('Entrada do ZIP corrompida.');
  return entry.localHeaderOffset + 30 + h.getUint16(26, true) + h.getUint16(28, true);
}

/** Fatia de uma entrada "stored" (sem copiar para a memória). */
export async function getStoredEntryBlob(file: Blob, entry: ZipEntryInfo, type = ''): Promise<Blob> {
  if (entry.method !== 0) throw new ZipFormatError(`Método de compressão não suportado para ${entry.name}.`);
  const start = await dataStart(file, entry);
  if (start + entry.compressedSize > file.size) throw new ZipFormatError('Entrada do ZIP truncada.');
  return file.slice(start, start + entry.compressedSize, type);
}

/** Lê uma entrada pequena (JSON) para a memória, descomprimindo se necessário. */
export async function readEntryBytes(file: Blob, entry: ZipEntryInfo, maxBytes = 64 * 1024 * 1024): Promise<Uint8Array> {
  if (entry.uncompressedSize > maxBytes) throw new ZipFormatError(`${entry.name} é grande demais.`);
  const start = await dataStart(file, entry);
  const raw = new Uint8Array(await file.slice(start, start + entry.compressedSize).arrayBuffer());
  let out: Uint8Array;
  if (entry.method === 0) out = raw;
  else if (entry.method === 8) out = inflateSync(raw, { out: new Uint8Array(entry.uncompressedSize) });
  else throw new ZipFormatError(`Método de compressão não suportado para ${entry.name}.`);
  if (crc32Update(0, out) !== entry.crc) throw new ZipFormatError(`${entry.name} está corrompido (CRC inválido).`);
  return out;
}
