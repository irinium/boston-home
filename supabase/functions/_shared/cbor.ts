// A minimal, strict CBOR decoder for App Attest objects: unsigned and negative integers,
// byte and text strings, arrays, maps and the simple values false, true and null. Only
// definite lengths, which is what Apple sends. Anything else throws.

export type CborValue = number | Uint8Array | string | boolean | null | CborValue[] | Map<CborValue, CborValue>;

export class CborError extends Error {}

const MAX_DEPTH = 16;

export function decodeCbor(bytes: Uint8Array): CborValue {
  let pos = 0;

  const length = (info: number): number => {
    if (info < 24) return info;
    const size = info === 24 ? 1 : info === 25 ? 2 : info === 26 ? 4 : 0;
    if (size === 0) throw new CborError('unsupported length');
    if (pos + size > bytes.length) throw new CborError('truncated');
    let n = 0;
    for (let i = 0; i < size; i++) n = n * 256 + bytes[pos + i];
    pos += size;
    return n;
  };

  const item = (depth: number): CborValue => {
    if (depth > MAX_DEPTH) throw new CborError('too deep');
    if (pos >= bytes.length) throw new CborError('truncated');
    const head = bytes[pos++];
    const major = head >> 5;
    const info = head & 0x1f;
    switch (major) {
      case 0:
        return length(info);
      case 1:
        return -1 - length(info);
      case 2:
      case 3: {
        const n = length(info);
        if (pos + n > bytes.length) throw new CborError('truncated');
        const chunk = bytes.subarray(pos, pos + n);
        pos += n;
        return major === 2 ? chunk : new TextDecoder('utf-8', { fatal: true }).decode(chunk);
      }
      case 4: {
        const n = length(info);
        const list: CborValue[] = [];
        for (let i = 0; i < n; i++) list.push(item(depth + 1));
        return list;
      }
      case 5: {
        const n = length(info);
        const map = new Map<CborValue, CborValue>();
        for (let i = 0; i < n; i++) {
          const key = item(depth + 1);
          map.set(key, item(depth + 1));
        }
        return map;
      }
      case 7:
        if (info === 20) return false;
        if (info === 21) return true;
        if (info === 22) return null;
        throw new CborError('unsupported simple value');
      default:
        throw new CborError('unsupported type');
    }
  };

  const result = item(0);
  if (pos !== bytes.length) throw new CborError('trailing bytes');
  return result;
}
