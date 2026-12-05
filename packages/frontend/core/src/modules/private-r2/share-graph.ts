/** Build a bounded graph before publishing any linked document snapshots. */
export async function collectShareGraph<T>(
  rootId: string,
  resolve: (id: string) => Promise<{ snapshot: T; links: readonly string[] }>,
  maxDocuments = 50
): Promise<Map<string, T>> {
  if (!rootId || !Number.isSafeInteger(maxDocuments) || maxDocuments < 1)
    throw new Error('关联文档参数无效');
  const pending = [rootId];
  const seen = new Set(pending);
  const snapshots = new Map<string, T>();
  // The array iterator also visits references appended to the end of this queue.
  for (const id of pending) {
    const item = await resolve(id);
    snapshots.set(id, item.snapshot);
    for (const next of item.links) {
      if (typeof next !== 'string' || !next || seen.has(next)) continue;
      if (seen.size >= maxDocuments)
        throw new Error(`关联文档数量超过 ${maxDocuments} 个，无法安全发布`);
      seen.add(next);
      pending.push(next);
    }
  }
  return snapshots;
}
