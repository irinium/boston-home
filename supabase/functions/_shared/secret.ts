/** Compares two strings in time that depends only on their lengths, not on where they differ. */
export function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** Whether an Authorization header carries `Bearer <secret>`; false when no secret is configured. */
export function hasBearer(header: string | null, secret: string | undefined): boolean {
  return !!secret && safeEqual(header ?? '', `Bearer ${secret}`);
}
