import assert from 'node:assert/strict';
import test from 'node:test';

import { createShareHandler, resolveShareAppearance } from './shares.mjs';

test('a share takes the owner’s current font size and inherited width, not a visitor preference', () => {
  const original = {
    font: { family: 'Sans', page: 'hanchan-fangkai', size: 16 },
    pageWidth: 'standard',
    inheritWidth: true,
  };
  const preferences = {
    'editor:fontSize': '22',
    'editor:fullWidthLayout': 'true',
  };
  assert.deepEqual(resolveShareAppearance(original, preferences), {
    font: { ...original.font, size: 22 },
    pageWidth: 'fullWidth',
  });
  assert.equal(
    resolveShareAppearance({ ...original, inheritWidth: false }, preferences)
      .pageWidth,
    'standard'
  );
  assert.deepEqual(
    resolveShareAppearance(original, {
      'editor:fontSize': '100',
      'editor:fullWidthLayout': '"bad"',
    }),
    { font: original.font, pageWidth: 'standard' }
  );
});

test('updating appearance preserves share link, password and access options', async () => {
  const reject = (status, message) => {
    throw Object.assign(new Error(message), { status });
  };
  const handler = createShareHandler({
    reject,
    workspacePrefix: () => 'data/',
    encodeId: id => id,
  });
  const original = {
    id: 'sharing-id',
    snapshot: { title: '标题' },
    password: { verifier: 'keep' },
    live: {
      includeLinks: false,
      includeCanvas: true,
      font: { family: 'Sans' },
    },
  };
  let current = { value: original, etag: '1' };
  let writes = 0;
  const manage = change =>
    handler.manage({
      owner: { id: 'owner' },
      workspace: 'workspace',
      doc: 'doc',
      method: 'PATCH',
      get: async key => (key === 'data/shares/doc' ? current : null),
      put: async (_key, value, etag) => {
        assert.equal(etag, current.etag);
        writes++;
        current = { value, etag: String(writes + 1) };
        return true;
      },
      read: async () => change,
    });
  const settings = {
    font: { family: 'Sans', page: 'hanchan-fangkai', size: 21 },
    pageWidth: 'fullWidth',
    inheritWidth: false,
  };
  await manage(settings);
  await manage(settings);
  assert.equal(writes, 1);
  assert.equal(current.value.id, original.id);
  assert.deepEqual(current.value.password, original.password);
  assert.deepEqual(current.value.live, { ...original.live, ...settings });
  await assert.rejects(manage({ pageWidth: 'invalid' }), { status: 400 });
});
