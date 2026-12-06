import { expect, test } from 'vitest';

import { readPublicCanvas } from './share-canvas';

test('only instantiates supported geometry using safe handpicked fields', () => {
  const fixture = {
    type: 'shape',
    shapeType: 'rect',
    xywh: '[0,10,100,100]',
    filled: true,
    text: '可公开',
  };
  expect(
    readPublicCanvas([
      { ...fixture, links: [{ url: 'https://example.test/private' }] },
      { ...fixture, xywh: '[0,0,1e100,1]' },
      { ...fixture, fillColor: 'url(https://example.test/private)' },
      { ...fixture, type: 'connector' },
    ])
  ).toEqual([fixture]);
});
