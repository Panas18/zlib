import assert from 'node:assert/strict';
import { compressText, decompressPayload, type CompressionFormat } from '../src/lib/zlibUtils';
import { decodeEnvelope } from './payload';
import { mapPayload } from './mapping';

const original = 'model-driven form payload with readable text';

for (const format of ['zlib', 'deflate-raw', 'gzip'] satisfies CompressionFormat[]) {
  const encoded = compressText(original, format, 6).base64;
  assert.equal(decompressPayload(encoded, 'base64', 'auto').text, original);
}

const envelope = {
  client: 'example',
  tenant: 'tenant',
  payload: compressText(original, 'zlib', 6).base64,
  carrier: {},
};
const compressedResult = decodeEnvelope(JSON.stringify(envelope));
assert.equal(compressedResult.wasCompressed, true);
assert.deepEqual(compressedResult.envelope, {
  ...envelope,
  payload: original,
});
const nestedJson = '{"message":"nested","count":42}';
const nestedResult = decodeEnvelope(JSON.stringify({
    ...envelope,
    payload: compressText(nestedJson, 'zlib', 6).base64,
  }));
assert.equal(nestedResult.wasCompressed, true);
assert.deepEqual(nestedResult.envelope, { ...envelope, payload: JSON.parse(nestedJson) });

const plainResult = decodeEnvelope(JSON.stringify({ ...envelope, payload: nestedJson }));
assert.equal(plainResult.wasCompressed, false);
assert.deepEqual(plainResult.envelope, { ...envelope, payload: JSON.parse(nestedJson) });
assert.deepEqual(decodeEnvelope('{"payload":{"message":"plain"}}').envelope, {
  payload: { message: 'plain' },
});

assert.deepEqual(
  mapPayload({
    client: 'discard this metadata',
    payload: {
      headers: {
        main: ['a', 'b', 'c', 'd'],
        claim: { claimId: 'Claim ID', status: 'Status' },
      },
      data: {
        main: [['a1', 'b1', 'c1', 'd1'], ['a2', 'b2', 'c2', 'd2']],
        claim: { claimId: ['c1', 'c2'], status: ['open', 'closed'] },
      },
    },
  }),
  {
    main: [
      { a: 'a1', b: 'b1', c: 'c1', d: 'd1' },
      { a: 'a2', b: 'b2', c: 'c2', d: 'd2' },
    ],
    claim: [
      { claimId: 'c1', status: 'open' },
      { claimId: 'c2', status: 'closed' },
    ],
  }
);
assert.deepEqual(
  mapPayload({
    header: { main: ['a', 'b'] },
    data: { main: [['a1', 'b1'], ['a2', 'b2']] },
  }),
  {
    main: [{ a: 'a1', b: 'b1' }, { a: 'a2', b: 'b2' }],
  }
);
