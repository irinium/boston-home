// React Native has no WebCrypto. Supabase Auth then falls back to Math.random for the PKCE
// verifier and to a "plain" challenge, which defeats PKCE. This installs the two pieces it
// uses, getRandomValues and subtle.digest, from expo-crypto (native CSPRNG and SHA-256).
import * as ExpoCrypto from 'expo-crypto';

type Target = { crypto?: Partial<Omit<Crypto, 'subtle'>> & { subtle?: Partial<SubtleCrypto> } };

const ALGORITHMS: Record<string, ExpoCrypto.CryptoDigestAlgorithm> = {
  'SHA-1': ExpoCrypto.CryptoDigestAlgorithm.SHA1,
  'SHA-256': ExpoCrypto.CryptoDigestAlgorithm.SHA256,
  'SHA-384': ExpoCrypto.CryptoDigestAlgorithm.SHA384,
  'SHA-512': ExpoCrypto.CryptoDigestAlgorithm.SHA512,
};

export function installWebCrypto(target: Target = globalThis as Target): void {
  const crypto = (target.crypto ??= {});
  if (typeof crypto.getRandomValues !== 'function') {
    crypto.getRandomValues = ((array: ArrayBufferView) => ExpoCrypto.getRandomValues(array as Uint8Array)) as Crypto['getRandomValues'];
  }
  const subtle = (crypto.subtle ??= {});
  if (typeof subtle.digest !== 'function') {
    subtle.digest = (async (algorithm: AlgorithmIdentifier, data: BufferSource) => {
      const name = typeof algorithm === 'string' ? algorithm : algorithm.name;
      const mapped = ALGORITHMS[name.toUpperCase()];
      if (!mapped) throw new Error(`Unsupported digest: ${name}`);
      return ExpoCrypto.digest(mapped, data);
    }) as SubtleCrypto['digest'];
  }
}
