// A minimal, strict DER reader and the parts of X.509 that App Attest needs: the signed
// bytes, the signature, the public key, the validity and the extensions. No dependencies,
// so it runs unchanged in Deno and in Jest. Anything malformed throws.

export type Tlv = { tag: number; start: number; valueStart: number; end: number };

export class DerError extends Error {}

export function readTlv(buf: Uint8Array, offset: number, limit = buf.length): Tlv {
  if (offset + 2 > limit) throw new DerError('truncated header');
  const tag = buf[offset];
  if ((tag & 0x1f) === 0x1f) throw new DerError('multi-byte tags are not used here');
  let length = buf[offset + 1];
  let pos = offset + 2;
  if (length & 0x80) {
    const count = length & 0x7f;
    if (count === 0 || count > 4) throw new DerError('unsupported length');
    if (pos + count > limit) throw new DerError('truncated length');
    length = 0;
    for (let i = 0; i < count; i++) length = length * 256 + buf[pos + i];
    pos += count;
  }
  const end = pos + length;
  if (end > limit) throw new DerError('truncated value');
  return { tag, start: offset, valueStart: pos, end };
}

/** The TLVs directly inside a constructed TLV. */
export function children(buf: Uint8Array, parent: Tlv): Tlv[] {
  const list: Tlv[] = [];
  for (let pos = parent.valueStart; pos < parent.end; ) {
    const child = readTlv(buf, pos, parent.end);
    list.push(child);
    pos = child.end;
  }
  return list;
}

export const value = (buf: Uint8Array, t: Tlv) => buf.subarray(t.valueStart, t.end);
export const whole = (buf: Uint8Array, t: Tlv) => buf.subarray(t.start, t.end);

const expectTag = (t: Tlv | undefined, tag: number, what: string): Tlv => {
  if (!t || t.tag !== tag) throw new DerError(`expected ${what}`);
  return t;
};

export const TAG = { INTEGER: 0x02, BIT_STRING: 0x03, OCTET_STRING: 0x04, OID: 0x06, SEQUENCE: 0x30, UTC_TIME: 0x17, GENERALIZED_TIME: 0x18 };

export function decodeOid(bytes: Uint8Array): string {
  if (bytes.length === 0) throw new DerError('empty oid');
  const parts = [Math.floor(bytes[0] / 40), bytes[0] % 40];
  let n = 0;
  for (let i = 1; i < bytes.length; i++) {
    n = n * 128 + (bytes[i] & 0x7f);
    if (!(bytes[i] & 0x80)) {
      parts.push(n);
      n = 0;
    }
  }
  return parts.join('.');
}

function decodeTime(buf: Uint8Array, t: Tlv): Date {
  const s = new TextDecoder().decode(value(buf, t));
  const m =
    t.tag === TAG.UTC_TIME
      ? /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(s)
      : t.tag === TAG.GENERALIZED_TIME
        ? /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(s)
        : null;
  if (!m) throw new DerError('bad time');
  let year = Number(m[1]);
  if (t.tag === TAG.UTC_TIME) year += year < 50 ? 2000 : 1900;
  return new Date(Date.UTC(year, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])));
}

export type Certificate = {
  /** The DER bytes the issuer signed. */
  tbs: Uint8Array;
  signatureAlgorithm: string;
  /** DER-encoded ECDSA signature (the BIT STRING content). */
  signature: Uint8Array;
  issuer: Uint8Array;
  subject: Uint8Array;
  notBefore: Date;
  notAfter: Date;
  /** SubjectPublicKeyInfo, ready for crypto.subtle.importKey('spki', ...). */
  spki: Uint8Array;
  /** The named curve of an EC public key. */
  curve: string | null;
  /** The raw public key bits (an uncompressed EC point for EC keys). */
  publicKey: Uint8Array;
  extensions: Map<string, Uint8Array>;
};

export function parseCertificate(der: Uint8Array): Certificate {
  const cert = expectTag(readTlv(der, 0), TAG.SEQUENCE, 'certificate');
  if (cert.end !== der.length) throw new DerError('trailing bytes');
  const [tbsT, algT, sigT] = children(der, cert);
  expectTag(tbsT, TAG.SEQUENCE, 'tbsCertificate');
  const signatureAlgorithm = decodeOid(value(der, expectTag(children(der, expectTag(algT, TAG.SEQUENCE, 'algorithm'))[0], TAG.OID, 'oid')));
  const sigBits = value(der, expectTag(sigT, TAG.BIT_STRING, 'signature'));
  if (sigBits[0] !== 0) throw new DerError('unused bits in signature');

  const fields = children(der, tbsT);
  let i = fields[0]?.tag === 0xa0 ? 1 : 0; // [0] version
  i++; // serialNumber
  i++; // signature algorithm (repeated)
  const issuer = whole(der, expectTag(fields[i++], TAG.SEQUENCE, 'issuer'));
  const [nb, na] = children(der, expectTag(fields[i++], TAG.SEQUENCE, 'validity'));
  const subject = whole(der, expectTag(fields[i++], TAG.SEQUENCE, 'subject'));
  const spkiT = expectTag(fields[i++], TAG.SEQUENCE, 'subjectPublicKeyInfo');
  const [keyAlgT, keyBitsT] = children(der, spkiT);
  const keyAlg = children(der, expectTag(keyAlgT, TAG.SEQUENCE, 'key algorithm'));
  const curve = keyAlg[1]?.tag === TAG.OID ? decodeOid(value(der, keyAlg[1])) : null;
  const keyBits = value(der, expectTag(keyBitsT, TAG.BIT_STRING, 'public key'));

  const extensions = new Map<string, Uint8Array>();
  const extWrapper = fields.slice(i).find((f) => f.tag === 0xa3);
  if (extWrapper) {
    const list = expectTag(children(der, extWrapper)[0], TAG.SEQUENCE, 'extensions');
    for (const ext of children(der, list)) {
      const parts = children(der, expectTag(ext, TAG.SEQUENCE, 'extension'));
      const oid = decodeOid(value(der, expectTag(parts[0], TAG.OID, 'extension oid')));
      const octets = expectTag(parts[parts.length - 1], TAG.OCTET_STRING, 'extension value');
      extensions.set(oid, value(der, octets));
    }
  }

  return {
    tbs: whole(der, tbsT),
    signatureAlgorithm,
    signature: sigBits.subarray(1),
    issuer,
    subject,
    notBefore: decodeTime(der, nb),
    notAfter: decodeTime(der, na),
    spki: whole(der, spkiT),
    curve,
    publicKey: keyBits.subarray(1),
    extensions,
  };
}

/** Converts a DER ECDSA signature (SEQUENCE of r, s) to the fixed-size r || s form of WebCrypto. */
export function ecdsaDerToRaw(sig: Uint8Array, size: number): Uint8Array<ArrayBuffer> {
  const seq = expectTag(readTlv(sig, 0), TAG.SEQUENCE, 'ecdsa signature');
  if (seq.end !== sig.length) throw new DerError('trailing bytes');
  const [r, s] = children(sig, seq).map((t) => value(sig, expectTag(t, TAG.INTEGER, 'integer')));
  if (!r || !s) throw new DerError('expected r and s');
  const out = new Uint8Array(size * 2);
  const put = (int: Uint8Array, at: number) => {
    let start = 0;
    while (start < int.length - 1 && int[start] === 0) start++;
    const bytes = int.subarray(start);
    if (bytes.length > size) throw new DerError('integer too long');
    out.set(bytes, at + size - bytes.length);
  };
  put(r, 0);
  put(s, size);
  return out;
}

export const OID = {
  ecdsaSha256: '1.2.840.10045.4.3.2',
  ecdsaSha384: '1.2.840.10045.4.3.3',
  p256: '1.2.840.10045.3.1.7',
  p384: '1.3.132.0.34',
  appAttestNonce: '1.2.840.113635.100.8.2',
};

const CURVES: Record<string, { name: string; size: number }> = {
  [OID.p256]: { name: 'P-256', size: 32 },
  [OID.p384]: { name: 'P-384', size: 48 },
};
const HASHES: Record<string, string> = { [OID.ecdsaSha256]: 'SHA-256', [OID.ecdsaSha384]: 'SHA-384' };

const buffer = (bytes: Uint8Array) => bytes.slice().buffer as ArrayBuffer;

export async function importEcKey(cert: Pick<Certificate, 'spki' | 'curve'>): Promise<{ key: CryptoKey; size: number }> {
  const curve = cert.curve ? CURVES[cert.curve] : undefined;
  if (!curve) throw new DerError('unsupported key');
  const key = await crypto.subtle.importKey('spki', buffer(cert.spki), { name: 'ECDSA', namedCurve: curve.name }, false, ['verify']);
  return { key, size: curve.size };
}

/** Whether `cert` was signed by the key of `issuer` (names and signature, not validity). */
export async function isSignedBy(cert: Certificate, issuer: Certificate): Promise<boolean> {
  const hash = HASHES[cert.signatureAlgorithm];
  if (!hash || !equalBytes(cert.issuer, issuer.subject)) return false;
  try {
    const { key, size } = await importEcKey(issuer);
    return await crypto.subtle.verify({ name: 'ECDSA', hash }, key, ecdsaDerToRaw(cert.signature, size), buffer(cert.tbs));
  } catch {
    return false;
  }
}

export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function pemToBytes(pem: string): Uint8Array {
  const body = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
}
