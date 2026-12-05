import { expect, test } from 'vitest';
import type { BlockSnapshot } from '@blocksuite/affine/store';
import { linkedRowDocumentId } from './share-database';

const make = (delta: unknown[]): BlockSnapshot => ({
  type: 'block',
  id: 'row',
  flavour: 'affine:paragraph',
  props: { text: { '$blocksuite:internal:text$': true, delta } },
  children: [],
});
const reference = (id: string) => ({
  insert: ' ',
  attributes: { reference: { type: 'LinkedPage', pageId: id } },
});

test('only pure single references can identify a linked row', () => {
  expect(linkedRowDocumentId(make([reference('doc-1')]))).toBe('doc-1');
  expect(
    linkedRowDocumentId(make([reference('doc-1'), reference('doc-2')]))
  ).toBeUndefined();
  expect(
    linkedRowDocumentId(make([{ insert: 'text' }, reference('doc-1')]))
  ).toBeUndefined();
  expect(linkedRowDocumentId(make([reference('bad\u0000id')]))).toBeUndefined();
});
