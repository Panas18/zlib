import { deflate, deflateRaw, gzip, inflate, inflateRaw, ungzip } from 'pako';

export type CompressionFormat = 'zlib' | 'deflate-raw' | 'gzip';
export type DecompressFormat = 'auto' | CompressionFormat;
export type EncodedFormat = 'base64' | 'base64url' | 'hex' | 'bytes';
export type CompressionLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export interface ZlibHeaderInfo {
  formatDetected: CompressionFormat;
  headerBytesHex: string;
  trailerBytesHex: string;
  headerByteCount: number;
  trailerByteCount: number;
  payloadByteCount: number;
  details: { label: string; value: string }[];
}

export interface CompressionMetrics {
  originalBytes: number;
  originalChars: number;
  compressedBytes: number;
  savedBytes: number;
  spaceSavingsPercent: number; // (1 - compressed / original) * 100
  compressionRatio: number; // original / compressed (e.g., 2.85 means 2.85:1)
  sizePercentOfOriginal: number; // (compressed / original) * 100
  durationMs: number;
}

export interface CompressResult {
  bytes: Uint8Array;
  base64: string;
  base64url: string;
  hex: string;
  bytesString: string;
  metrics: CompressionMetrics;
  headerInfo: ZlibHeaderInfo;
}

export interface DecompressResult {
  text: string;
  detectedFormat: CompressionFormat;
  inputBytes: number;
  outputBytes: number;
  outputChars: number;
  expansionRatio: number;
  spaceSavingsPercent: number;
  durationMs: number;
  headerInfo: ZlibHeaderInfo;
}

export interface LevelBenchmarkRow {
  level: CompressionLevel;
  label: string;
  compressedBytes: number;
  spaceSavingsPercent: number;
  compressionRatio: number;
  durationMs: number;
  deltaFromDefault: number;
}

export interface SamplePreset {
  id: string;
  name: string;
  summary: string;
  text: string;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: false });

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function bytesToHex(bytes: Uint8Array, spaced = true): string {
  const parts: string[] = new Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    parts[i] = bytes[i].toString(16).padStart(2, '0');
  }
  return spaced ? parts.join(' ') : parts.join('');
}

export function bytesToArrayString(bytes: Uint8Array): string {
  return `[${Array.from(bytes).join(', ')}]`;
}

export function formatEncodedOutput(bytes: Uint8Array, encoding: EncodedFormat): string {
  switch (encoding) {
    case 'base64':
      return bytesToBase64(bytes);
    case 'base64url':
      return bytesToBase64Url(bytes);
    case 'hex':
      return bytesToHex(bytes, true);
    case 'bytes':
      return bytesToArrayString(bytes);
  }
}

export function parseEncodedInput(raw: string, encoding: EncodedFormat): Uint8Array {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Enter a compressed payload to decompress.');
  }

  if (encoding === 'base64' || encoding === 'base64url') {
    let normalized = trimmed.replace(/\s+/g, '');
    if (encoding === 'base64url' || normalized.includes('-') || normalized.includes('_')) {
      normalized = normalized.replace(/-/g, '+').replace(/_/g, '/');
    }
    const remainder = normalized.length % 4;
    if (remainder === 1) {
      throw new Error('Invalid Base64 string length.');
    }
    if (remainder > 1) {
      normalized = normalized.padEnd(normalized.length + (4 - remainder), '=');
    }
    try {
      const binary = atob(normalized);
      const out = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        out[i] = binary.charCodeAt(i);
      }
      return out;
    } catch {
      throw new Error('Invalid Base64 characters. Check for stray symbols or truncated padding.');
    }
  }

  if (encoding === 'hex') {
    const cleaned = trimmed.replace(/0x/gi, '').replace(/[\s,:-]+/g, '');
    if (cleaned.length === 0 || cleaned.length % 2 !== 0) {
      throw new Error('Hexadecimal input must contain an even number of hex digits.');
    }
    if (!/^[0-9a-fA-F]+$/.test(cleaned)) {
      throw new Error('Invalid hexadecimal characters. Only 0-9 and A-F are allowed.');
    }
    const out = new Uint8Array(cleaned.length / 2);
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }

  // 'bytes' format: "[120, 156, ...]" or "120 156 ..."
  const cleaned = trimmed.replace(/^\[|\]$/g, '').trim();
  if (!cleaned) {
    throw new Error('Byte array input is empty.');
  }
  const tokens = cleaned.split(/[\s,]+/).filter(Boolean);
  const out = new Uint8Array(tokens.length);
  for (let i = 0; i < tokens.length; i++) {
    const num = Number(tokens[i]);
    if (!Number.isInteger(num) || num < 0 || num > 255) {
      throw new Error(`Invalid byte value "${tokens[i]}" at index ${i}. Values must be 0–255.`);
    }
    out[i] = num;
  }
  return out;
}

export function inspectHeader(bytes: Uint8Array, format: CompressionFormat): ZlibHeaderInfo {
  if (format === 'zlib' && bytes.length >= 6) {
    const cmf = bytes[0];
    const flg = bytes[1];
    const cm = cmf & 0x0f;
    const cinfo = (cmf >> 4) & 0x0f;
    const windowSize = Math.pow(2, cinfo + 8);
    const fdict = (flg >> 5) & 0x01;
    const flevel = (flg >> 6) & 0x03;
    const flevelLabels = ['Fastest (0–1)', 'Fast (2–5)', 'Default (6)', 'Maximum (7–9)'];
    const headerCheckValid = ((cmf << 8) | flg) % 31 === 0;
    const trailer = bytes.slice(-4);
    const adlerHex = bytesToHex(trailer, false).toUpperCase();

    return {
      formatDetected: 'zlib',
      headerBytesHex: bytesToHex(bytes.slice(0, 2), true).toUpperCase(),
      trailerBytesHex: bytesToHex(trailer, true).toUpperCase(),
      headerByteCount: 2,
      trailerByteCount: 4,
      payloadByteCount: Math.max(0, bytes.length - 6),
      details: [
        { label: 'CMF / FLG', value: `0x${cmf.toString(16).padStart(2, '0').toUpperCase()} 0x${flg.toString(16).padStart(2, '0').toUpperCase()}` },
        { label: 'Method', value: cm === 8 ? 'Deflate (CM=8)' : `Unknown (CM=${cm})` },
        { label: 'Window Size', value: `${windowSize.toLocaleString()} bytes (CINFO=${cinfo})` },
        { label: 'FLEVEL Hint', value: flevelLabels[flevel] ?? String(flevel) },
        { label: 'FDICT / Header Check', value: `${fdict ? 'Preset Dict' : 'No Dict'} · ${headerCheckValid ? 'Valid mod 31' : 'Invalid'}` },
        { label: 'Adler-32 Checksum', value: `0x${adlerHex}` },
      ],
    };
  }

  if (format === 'gzip' && bytes.length >= 18) {
    const id1 = bytes[0];
    const id2 = bytes[1];
    const cm = bytes[2];
    const flg = bytes[3];
    const os = bytes[9];
    const trailer = bytes.slice(-8);
    const crc32Hex = bytesToHex(trailer.slice(0, 4).reverse(), false).toUpperCase();
    const isize =
      trailer[4] | (trailer[5] << 8) | (trailer[6] << 16) | ((trailer[7] << 24) >>> 0);

    return {
      formatDetected: 'gzip',
      headerBytesHex: bytesToHex(bytes.slice(0, 10), true).toUpperCase(),
      trailerBytesHex: bytesToHex(trailer, true).toUpperCase(),
      headerByteCount: 10,
      trailerByteCount: 8,
      payloadByteCount: Math.max(0, bytes.length - 18),
      details: [
        { label: 'Magic ID', value: `0x${id1.toString(16).toUpperCase()} 0x${id2.toString(16).toUpperCase()}` },
        { label: 'Method / Flags', value: `CM=${cm} · FLG=0x${flg.toString(16).padStart(2, '0').toUpperCase()}` },
        { label: 'OS Byte', value: `0x${os.toString(16).padStart(2, '0').toUpperCase()}` },
        { label: 'CRC-32', value: `0x${crc32Hex}` },
        { label: 'ISIZE (mod 2^32)', value: `${(isize >>> 0).toLocaleString()} bytes` },
      ],
    };
  }

  return {
    formatDetected: format,
    headerBytesHex: 'None',
    trailerBytesHex: 'None',
    headerByteCount: 0,
    trailerByteCount: 0,
    payloadByteCount: bytes.length,
    details: [
      { label: 'Container', value: 'Raw Deflate stream (RFC 1951)' },
      { label: 'Header / Trailer', value: '0 bytes overhead (no wrapper or checksum)' },
    ],
  };
}

export function detectContainerFormat(bytes: Uint8Array): CompressionFormat {
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    return 'gzip';
  }
  if (bytes.length >= 6) {
    const cmf = bytes[0];
    const flg = bytes[1];
    const cm = cmf & 0x0f;
    const cinfo = (cmf >> 4) & 0x0f;
    if (cm === 8 && cinfo <= 7 && ((cmf << 8) | flg) % 31 === 0) {
      return 'zlib';
    }
  }
  return 'deflate-raw';
}

export function compressText(
  text: string,
  format: CompressionFormat,
  level: CompressionLevel
): CompressResult {
  const inputBytes = textEncoder.encode(text);
  const start = performance.now();

  let compressed: Uint8Array;
  if (format === 'zlib') {
    compressed = deflate(inputBytes, { level });
  } else if (format === 'gzip') {
    compressed = gzip(inputBytes, { level });
  } else {
    compressed = deflateRaw(inputBytes, { level });
  }

  const durationMs = Math.max(0.01, performance.now() - start);
  const originalBytes = inputBytes.length;
  const compressedBytes = compressed.length;
  const savedBytes = originalBytes - compressedBytes;
  const spaceSavingsPercent =
    originalBytes > 0 ? (savedBytes / originalBytes) * 100 : 0;
  const compressionRatio =
    compressedBytes > 0 && originalBytes > 0 ? originalBytes / compressedBytes : 0;
  const sizePercentOfOriginal =
    originalBytes > 0 ? (compressedBytes / originalBytes) * 100 : 0;

  return {
    bytes: compressed,
    base64: bytesToBase64(compressed),
    base64url: bytesToBase64Url(compressed),
    hex: bytesToHex(compressed, true),
    bytesString: bytesToArrayString(compressed),
    metrics: {
      originalBytes,
      originalChars: text.length,
      compressedBytes,
      savedBytes,
      spaceSavingsPercent,
      compressionRatio,
      sizePercentOfOriginal,
      durationMs,
    },
    headerInfo: inspectHeader(compressed, format),
  };
}

export function decompressPayload(
  rawInput: string,
  inputEncoding: EncodedFormat,
  format: DecompressFormat
): DecompressResult {
  const bytes = parseEncodedInput(rawInput, inputEncoding);
  return decompressBytes(bytes, format);
}

export function decompressBytes(
  bytes: Uint8Array,
  format: DecompressFormat
): DecompressResult {
  const resolvedFormat: CompressionFormat =
    format === 'auto' ? detectContainerFormat(bytes) : format;

  const start = performance.now();
  let outputBytes: Uint8Array;

  try {
    if (resolvedFormat === 'zlib') {
      outputBytes = inflate(bytes);
    } else if (resolvedFormat === 'gzip') {
      outputBytes = ungzip(bytes);
    } else {
      outputBytes = inflateRaw(bytes);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (format === 'auto') {
      // Fallback attempt in case raw deflate happened to mimic a zlib header
      try {
        outputBytes = inflateRaw(bytes);
        const durationMs = Math.max(0.01, performance.now() - start);
        const text = textDecoder.decode(outputBytes);
        const spaceSavingsPercent =
          outputBytes.length > 0
            ? ((outputBytes.length - bytes.length) / outputBytes.length) * 100
            : 0;
        return {
          text,
          detectedFormat: 'deflate-raw',
          inputBytes: bytes.length,
          outputBytes: outputBytes.length,
          outputChars: text.length,
          expansionRatio: bytes.length > 0 ? outputBytes.length / bytes.length : 0,
          spaceSavingsPercent,
          durationMs,
          headerInfo: inspectHeader(bytes, 'deflate-raw'),
        };
      } catch {
        throw new Error(`Decompression failed (${resolvedFormat}): ${message || 'Corrupted or truncated stream.'}`);
      }
    }
    throw new Error(`Decompression failed (${resolvedFormat}): ${message || 'Corrupted or invalid stream.'}`);
  }

  const durationMs = Math.max(0.01, performance.now() - start);
  const text = textDecoder.decode(outputBytes);
  const spaceSavingsPercent =
    outputBytes.length > 0
      ? ((outputBytes.length - bytes.length) / outputBytes.length) * 100
      : 0;

  return {
    text,
    detectedFormat: resolvedFormat,
    inputBytes: bytes.length,
    outputBytes: outputBytes.length,
    outputChars: text.length,
    expansionRatio: bytes.length > 0 ? outputBytes.length / bytes.length : 0,
    spaceSavingsPercent,
    durationMs,
    headerInfo: inspectHeader(bytes, resolvedFormat),
  };
}

const BENCHMARK_LEVELS: { level: CompressionLevel; label: string }[] = [
  { level: 0, label: '0 · No compression (store)' },
  { level: 1, label: '1 · Fastest' },
  { level: 3, label: '3 · Fast' },
  { level: 6, label: '6 · Default' },
  { level: 9, label: '9 · Best compression' },
];

export function benchmarkLevels(
  text: string,
  format: CompressionFormat
): LevelBenchmarkRow[] {
  const inputBytes = textEncoder.encode(text);
  const originalBytes = inputBytes.length;
  if (originalBytes === 0) return [];

  const rows: LevelBenchmarkRow[] = [];
  let defaultSize = originalBytes;

  for (const item of BENCHMARK_LEVELS) {
    const start = performance.now();
    let out: Uint8Array;
    if (format === 'zlib') {
      out = deflate(inputBytes, { level: item.level });
    } else if (format === 'gzip') {
      out = gzip(inputBytes, { level: item.level });
    } else {
      out = deflateRaw(inputBytes, { level: item.level });
    }
    const durationMs = Math.max(0.01, performance.now() - start);
    if (item.level === 6) {
      defaultSize = out.length;
    }
    rows.push({
      level: item.level,
      label: item.label,
      compressedBytes: out.length,
      spaceSavingsPercent: ((originalBytes - out.length) / originalBytes) * 100,
      compressionRatio: out.length > 0 ? originalBytes / out.length : 0,
      durationMs,
      deltaFromDefault: 0,
    });
  }

  return rows.map((row) => ({
    ...row,
    deltaFromDefault: row.compressedBytes - defaultSize,
  }));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes.toLocaleString()} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'json-api',
    name: 'JSON API Response',
    summary: 'Structured repeated keys & telemetry records',
    text: JSON.stringify(
      {
        service: 'ledger-ingest',
        region: 'us-east-1',
        batchId: 'batch_2026_11_26_0423',
        records: Array.from({ length: 12 }, (_, idx) => ({
          id: `evt_${String(1040 + idx).padStart(5, '0')}`,
          status: idx % 4 === 0 ? 'settled' : 'verified',
          currency: 'USD',
          amountCents: 12500 + idx * 450,
          accountTier: idx % 3 === 0 ? 'enterprise' : 'standard',
          checksumVerified: true,
        })),
      },
      null,
      2
    ),
  },
  {
    id: 'server-logs',
    name: 'Repetitive Log Stream',
    summary: 'High-redundancy HTTP access logs',
    text: [
      '2026-11-26T04:10:01.102Z INFO  [gateway] GET /api/v2/compression/metrics status=200 duration_ms=4.12 bytes=1842',
      '2026-11-26T04:10:01.215Z INFO  [gateway] GET /api/v2/compression/metrics status=200 duration_ms=3.89 bytes=1842',
      '2026-11-26T04:10:01.404Z INFO  [gateway] POST /api/v2/compression/deflate status=200 duration_ms=6.44 bytes=612',
      '2026-11-26T04:10:01.519Z INFO  [gateway] GET /api/v2/compression/metrics status=200 duration_ms=3.95 bytes=1842',
      '2026-11-26T04:10:01.702Z WARN  [gateway] POST /api/v2/compression/inflate status=400 error="invalid checksum" bytes=128',
      '2026-11-26T04:10:01.889Z INFO  [gateway] GET /api/v2/compression/metrics status=200 duration_ms=4.01 bytes=1842',
      '2026-11-26T04:10:02.014Z INFO  [gateway] POST /api/v2/compression/deflate status=200 duration_ms=5.92 bytes=612',
      '2026-11-26T04:10:02.198Z INFO  [gateway] GET /api/v2/compression/metrics status=200 duration_ms=3.77 bytes=1842',
    ].join('\n'),
  },
  {
    id: 'prose',
    name: 'RFC 1950 Specification Excerpt',
    summary: 'Natural English prose with moderate entropy',
    text: `The zlib format was designed to be compact and fast for use in memory and on communications channels. A zlib stream has a two-byte header followed by compressed data blocks encoded with the Deflate algorithm (RFC 1951) and terminated by a four-byte Adler-32 checksum of the uncompressed data. Because Deflate combines LZ77 dictionary matching with Huffman entropy coding, repeated substrings collapse into short length-distance pairs while frequent symbols receive compact bit codes.`,
  },
  {
    id: 'tiny',
    name: 'Short String (Header Overhead)',
    summary: 'Demonstrates expansion when payload < 20 bytes',
    text: 'Hello, zlib!',
  },
];
