import { decompressPayload } from '../src/lib/zlibUtils';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJsonOrText(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export function decodeEnvelope(
  raw: string,
): { envelope: Record<string, unknown>; wasCompressed: boolean } {
  let envelope: unknown;
  try {
    envelope = JSON.parse(raw);
  } catch {
    throw new Error('Configured column must contain a JSON object with a compressed "payload" string.');
  }

  if (!isRecord(envelope)) {
    throw new Error('Configured column must contain a JSON object with a compressed "payload" string.');
  }

  if (!('payload' in envelope)) {
    throw new Error('JSON object does not contain a "payload" field.');
  }

  let payload = envelope.payload;
  let wasCompressed = false;
  if (typeof payload === 'string') {
    let text = payload;
    try {
      text = decompressPayload(payload, 'base64', 'auto').text;
      wasCompressed = true;
    } catch {
      // Values that cannot be decompressed are treated as already-plain payloads.
    }
    payload = parseJsonOrText(text);
  }

  return { envelope: { ...envelope, payload }, wasCompressed };
}
