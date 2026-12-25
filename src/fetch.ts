/** Fetching docs pages: with a time limit, one retry, and a cache that forgets. */

export const TIMEOUT_MS = 10_000;

export async function fetchText(
  url: string,
  timeoutMs = TIMEOUT_MS,
): Promise<string> {
  let problem = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      // The signal also covers reading the body
      const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) return await res.text();
      await res.body?.cancel();
      problem = `${res.status} ${res.statusText}`.trim();
      if (res.status < 500 && res.status !== 429) {
        throw new Error(`Could not fetch ${url}: ${problem}`);
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Could not fetch'))
        throw err;
      problem =
        err instanceof Error && err.name === 'TimeoutError'
          ? `timed out after ${timeoutMs / 1000} s`
          : String(err);
    }
  }
  throw new Error(
    `Could not fetch ${url} (tried twice): ${problem}. Try again shortly.`,
  );
}

export const MAX_AGE_MS = 6 * 60 * 60 * 1000;

/** Keeps the newest entries, up to a total size, each for a limited time. */
export class AgeCache<T> {
  private entries = new Map<
    string,
    { value: T; size: number; added: number }
  >();
  private total = 0;

  constructor(
    private maxSize: number,
    private maxAge = MAX_AGE_MS,
  ) {}

  get(key: string, now = Date.now()): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (now - entry.added < this.maxAge) return entry.value;
    this.delete(key);
    return undefined;
  }

  set(key: string, value: T, size: number, now = Date.now()) {
    this.delete(key);
    this.entries.set(key, { value, size, added: now });
    this.total += size;
    // A Map keeps insertion order, so the first key is the oldest
    for (const oldest of this.entries.keys()) {
      if (this.total <= this.maxSize || this.entries.size === 1) break;
      this.delete(oldest);
    }
  }

  private delete(key: string) {
    this.total -= this.entries.get(key)?.size ?? 0;
    this.entries.delete(key);
  }
}
