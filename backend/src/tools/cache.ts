import type { LiveSource } from "../report/types.ts";

type Entry<T> = { pending: Promise<LiveSource<T>> } | { value: LiveSource<T>; expiresAt: number };

export function cachedReader<Key, Value>(
  read: (key: Key) => Promise<LiveSource<Value>>,
  now: () => number,
  ttlMs: number,
) {
  const entries = new Map<Key, Entry<Value>>();
  return (key: Key): Promise<LiveSource<Value>> => {
    const entry = entries.get(key);
    if (entry && "pending" in entry) return entry.pending;
    if (entry && now() < entry.expiresAt) return Promise.resolve(entry.value);
    // Cap retained keys without evicting in-flight requests.
    if (entries.size >= 256) {
      for (const [candidate, item] of entries) {
        if ("value" in item) { entries.delete(candidate); break; }
      }
    }
    const pending = read(key).then((value) => {
      entries.set(key, { value, expiresAt: now() + (value.status === "ok" ? ttlMs : 15_000) });
      return value;
    });
    entries.set(key, { pending });
    return pending;
  };
}
