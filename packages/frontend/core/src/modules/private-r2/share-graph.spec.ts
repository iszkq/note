import { expect, test, vi } from 'vitest';
import { collectShareGraph } from './share-graph';

test('collects linked documents once even with cycles and duplicates', async () => {
  const links: Record<string, string[]> = {
    a: ['b', 'b'],
    b: ['a', 'c'],
    c: [],
  };
  const resolve = vi.fn(async (id: string) => ({
    snapshot: id,
    links: links[id],
  }));
  const graph = await collectShareGraph('a', resolve);
  expect([...graph.keys()]).toEqual(['a', 'b', 'c']);
  expect(resolve).toHaveBeenCalledTimes(3);
});

test('rejects an oversized or failed graph instead of returning a partial graph', async () => {
  await expect(
    collectShareGraph('a', async () => ({ snapshot: 1, links: ['b'] }), 1)
  ).rejects.toThrow('关联文档数量超过');
  await expect(
    collectShareGraph('a', async () => {
      throw new Error('同步失败');
    })
  ).rejects.toThrow('同步失败');
});
