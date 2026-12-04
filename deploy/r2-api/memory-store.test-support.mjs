import { createHash } from 'node:crypto';

export function createMemoryStore() {
  const objects = new Map();
  return {
    async get(key) {
      return objects.get(key) ?? null;
    },
    async put(key, bytes, { etag, type } = {}) {
      const existing = objects.get(key);
      if (
        etag === null
          ? Boolean(existing)
          : etag !== undefined && etag !== existing?.etag
      ) {
        return null;
      }
      const value = Buffer.from(bytes);
      const nextEtag = `"${createHash('sha256').update(value).digest('hex')}"`;
      objects.set(key, { bytes: value, type, etag: nextEtag });
      return nextEtag;
    },
    async *list(prefix) {
      for (const [key, value] of objects) {
        if (key.startsWith(prefix))
          yield { key, etag: value.etag, size: value.bytes.length };
      }
    },
    async delete(key) {
      objects.delete(key);
    },
  };
}
