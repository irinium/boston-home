// Perceptual hashing for photo moderation (see 20261204010000_photo_moderation.sql). The use case
// depends only on the ports below, so the Deno entry point stays thin and this is covered by Jest.

/** Decoded pixels, RGBA, row by row (what imagescript and canvas both produce). */
export type RgbaImage = { width: number; height: number; data: Uint8Array | Uint8ClampedArray };

const HASH_WIDTH = 9; // 9 columns give 8 left/right comparisons per row
const HASH_HEIGHT = 8;

/** Rec. 601 luma, the usual grayscale for perceptual hashes. */
const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/**
 * Shrinks the image to 9x8 grayscale by averaging each cell (box filter, so every pixel counts
 * and small edits barely move the result).
 */
export function shrinkToGray(image: RgbaImage, width = HASH_WIDTH, height = HASH_HEIGHT): number[] {
  if (image.width <= 0 || image.height <= 0 || image.data.length < image.width * image.height * 4) {
    throw new Error('invalid_image');
  }
  const cells: number[] = [];
  for (let cy = 0; cy < height; cy++) {
    const y0 = Math.floor((cy * image.height) / height);
    const y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * image.height) / height));
    for (let cx = 0; cx < width; cx++) {
      const x0 = Math.floor((cx * image.width) / width);
      const x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * image.width) / width));
      let sum = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * image.width + x) * 4;
          sum += luma(image.data[i]!, image.data[i + 1]!, image.data[i + 2]!);
        }
      }
      cells.push(sum / ((y1 - y0) * (x1 - x0)));
    }
  }
  return cells;
}

/**
 * 64-bit difference hash (dHash): one bit per pair of neighbouring cells, set when the left one is
 * brighter. Returned as a signed 64-bit integer, the way Postgres stores a bigint.
 */
export function differenceHash(image: RgbaImage): bigint {
  const cells = shrinkToGray(image);
  let hash = 0n;
  for (let row = 0; row < HASH_HEIGHT; row++) {
    for (let col = 0; col < HASH_WIDTH - 1; col++) {
      const left = cells[row * HASH_WIDTH + col]!;
      const right = cells[row * HASH_WIDTH + col + 1]!;
      hash = (hash << 1n) | (left > right ? 1n : 0n);
    }
  }
  return BigInt.asIntN(64, hash);
}

/** Number of differing bits; the database uses the same measure (`photo_hash_distance`). */
export function hammingDistance(a: bigint, b: bigint): number {
  let x = BigInt.asUintN(64, a ^ b);
  let count = 0;
  while (x) {
    x &= x - 1n;
    count++;
  }
  return count;
}

export type PendingPhoto = { id: string; bucket_id: string; path: string };

export type HashPorts = {
  /** Pending photos without a hash that have failed fewer than three times, oldest first. */
  pending(limit: number): Promise<PendingPhoto[]>;
  download(bucket: string, path: string): Promise<Uint8Array>;
  decode(bytes: Uint8Array): Promise<RgbaImage>;
  /** `record_photo_hash`: stores the hash and flags a near-duplicate of another account. */
  record(id: string, hash: bigint): Promise<{ duplicate_of: string | null }>;
  /** `record_photo_hash_failure`. */
  recordFailure(id: string): Promise<void>;
  log(message: string, detail?: unknown): void;
};

export type HashResult = { hashed: number; duplicates: number; failed: number };

/** Hashes one batch. A photo that cannot be read is counted and retried later, never dropped. */
export async function hashPendingPhotos(ports: HashPorts, limit = 20): Promise<HashResult> {
  const result: HashResult = { hashed: 0, duplicates: 0, failed: 0 };
  for (const photo of await ports.pending(limit)) {
    try {
      const image = await ports.decode(await ports.download(photo.bucket_id, photo.path));
      const { duplicate_of } = await ports.record(photo.id, differenceHash(image));
      result.hashed++;
      if (duplicate_of) result.duplicates++;
    } catch (error) {
      result.failed++;
      ports.log('photo hash failed', { id: photo.id, error: error instanceof Error ? error.message : String(error) });
      await ports.recordFailure(photo.id).catch((e) => ports.log('could not record the failure', { id: photo.id, e }));
    }
  }
  return result;
}
