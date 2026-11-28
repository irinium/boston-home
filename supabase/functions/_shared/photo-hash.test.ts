import { differenceHash, hammingDistance, hashPendingPhotos, shrinkToGray, type HashPorts, type RgbaImage } from './photo-hash';

/** A synthetic photo: a smooth gradient with a bright square, `w` x `h` pixels. */
function photo(w: number, h: number, { shift = 0, noise = 0, square = true } = {}): RgbaImage {
  const data = new Uint8ClampedArray(w * h * 4);
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inSquare = square && x > w * 0.3 && x < w * 0.6 && y > h * 0.2 && y < h * 0.5;
      const base = inSquare ? 230 : ((x + shift) / w) * 120 + (y / h) * 60;
      const v = Math.max(0, Math.min(255, base + random() * noise));
      const i = (y * w + x) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

describe('differenceHash', () => {
  it('is stable for the same picture at another size or with light noise (re-encoded copies)', () => {
    const original = differenceHash(photo(640, 480));
    expect(hammingDistance(original, differenceHash(photo(320, 240)))).toBeLessThanOrEqual(6);
    expect(hammingDistance(original, differenceHash(photo(640, 480, { noise: 6 })))).toBeLessThanOrEqual(6);
  });

  it('is far from an unrelated picture', () => {
    const a = differenceHash(photo(400, 300));
    const mirrored = photo(400, 300);
    // Flip horizontally: every left/right comparison reverses.
    const { width, height, data } = mirrored;
    const flipped = new Uint8ClampedArray(data.length);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      flipped.set(data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4), (y * width + (width - 1 - x)) * 4);
    }
    expect(hammingDistance(a, differenceHash({ width, height, data: flipped }))).toBeGreaterThan(20);
  });

  it('returns a signed 64-bit value, as Postgres stores a bigint', () => {
    const hash = differenceHash(photo(100, 100));
    expect(hash).toBeGreaterThanOrEqual(-(2n ** 63n));
    expect(hash).toBeLessThan(2n ** 63n);
    // A gradient getting brighter to the right: no left cell is brighter, so all bits are 0.
    expect(differenceHash(photo(90, 80, { square: false }))).toBe(0n);
  });

  it('works for images smaller than the 9x8 grid', () => {
    expect(() => differenceHash(photo(3, 2))).not.toThrow();
  });

  it('rejects an empty or truncated image', () => {
    expect(() => shrinkToGray({ width: 0, height: 10, data: new Uint8Array() })).toThrow('invalid_image');
    expect(() => shrinkToGray({ width: 10, height: 10, data: new Uint8Array(10) })).toThrow('invalid_image');
  });
});

describe('hammingDistance', () => {
  it('counts differing bits across the sign bit', () => {
    expect(hammingDistance(0n, -1n)).toBe(64);
    expect(hammingDistance(5n, 5n)).toBe(0);
    expect(hammingDistance(0b1011n, 0b0001n)).toBe(2);
  });
});

describe('hashPendingPhotos', () => {
  function ports(overrides: Partial<HashPorts> = {}) {
    const recorded: [string, bigint][] = [];
    const failures: string[] = [];
    const logs: string[] = [];
    const p: HashPorts = {
      pending: async () => [
        { id: 'a', bucket_id: 'listing-photos', path: 'u1/a.jpg' },
        { id: 'b', bucket_id: 'profile-photos', path: 'u2/b.jpg' },
      ],
      download: async (_bucket, path) => new TextEncoder().encode(path),
      decode: async () => photo(50, 40),
      record: async (id, hash) => {
        recorded.push([id, hash]);
        return { duplicate_of: id === 'b' ? 'a' : null };
      },
      recordFailure: async (id) => {
        failures.push(id);
      },
      log: (message) => logs.push(message),
      ...overrides,
    };
    return { p, recorded, failures, logs };
  }

  it('hashes every pending photo and counts duplicates', async () => {
    const { p, recorded } = ports();
    expect(await hashPendingPhotos(p)).toEqual({ hashed: 2, duplicates: 1, failed: 0 });
    expect(recorded.map(([id]) => id)).toEqual(['a', 'b']);
  });

  it('records a failure and goes on with the next photo', async () => {
    const { p, failures, logs } = ports({
      decode: async (bytes) => {
        if (new TextDecoder().decode(bytes) === 'u1/a.jpg') throw new Error('unsupported_image');
        return photo(50, 40);
      },
    });
    expect(await hashPendingPhotos(p)).toEqual({ hashed: 1, duplicates: 1, failed: 1 });
    expect(failures).toEqual(['a']);
    expect(logs).toEqual(['photo hash failed']);
  });

  it('logs when even the failure cannot be recorded', async () => {
    const { p, logs } = ports({
      download: async () => { throw 'offline'; },
      recordFailure: async () => { throw new Error('db down'); },
    });
    expect(await hashPendingPhotos(p, 5)).toEqual({ hashed: 0, duplicates: 0, failed: 2 });
    expect(logs).toContain('could not record the failure');
  });
});
