import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import {
  Array as YArray,
  Doc,
  encodeStateAsUpdate,
  Map as YMap,
  Text,
} from 'yjs';

import { accountKey, createSessions, newAccount, putJson } from './auth.mjs';
import { createMemoryStore } from './memory-store.test-support.mjs';
import { createHandler } from './routes.mjs';

test('a visitor sees updated size and width on the same live share URL', async context => {
  const origin = 'https://notes.example.test';
  const secret = 's'.repeat(40);
  const store = createMemoryStore();
  const account = await newAccount('admin', 'Owner', 'owner-password', 'admin');
  await putJson(store, accountKey(account.login), account, null);
  const cookie = createSessions(secret, true).login(account).split(';')[0];
  const server = createServer(
    createHandler({ store, origin, secret, secure: true })
  );
  server.listen(0, '127.0.0.1');
  context.after(() => server.close());
  await once(server, 'listening');
  const request = (path, { method = 'GET', json, bytes, guest = false } = {}) =>
    fetch(`http://127.0.0.1:${server.address().port}/v1/${path}`, {
      method,
      headers: {
        Origin: origin,
        ...(!guest && { Cookie: cookie, 'X-Affine-Account': account.id }),
        ...(json && { 'Content-Type': 'application/json' }),
        ...(bytes && { 'If-None-Match': '*' }),
      },
      body: json ? JSON.stringify(json) : bytes,
    });
  const workspace = 'workspaces/preview';
  assert.equal((await request(workspace, { method: 'PUT' })).status, 204);
  const directory = new Doc();
  const doc = new Doc();
  context.after(() => {
    directory.destroy();
    doc.destroy();
  });
  directory.getMap('meta').set('pages', [{ id: 'note-id', title: '文档' }]);
  const blocks = doc.getMap('blocks');
  const add = (id, flavour, children, props) => {
    const order = new YArray();
    order.push(children);
    blocks.set(
      id,
      new YMap([
        ['sys:id', id],
        ['sys:flavour', 'affine:' + flavour],
        ['sys:children', order],
        ...Object.entries(props).map(([key, value]) => ['prop:' + key, value]),
      ])
    );
  };
  add('page', 'page', ['note'], { title: new Text('分享标题') });
  add('note', 'note', ['text'], {});
  add('text', 'paragraph', [], {
    text: new Text('例文'),
    firstLineIndent: true,
  });
  for (const [id, state] of [
    ['preview', directory],
    ['note-id', doc],
  ]) {
    assert.equal(
      (
        await request(workspace + '/docs/' + id, {
          method: 'PUT',
          bytes: encodeStateAsUpdate(state),
        })
      ).status,
      204
    );
  }
  const ownerPath = workspace + '/shares/note-id';
  const published = await request(ownerPath, {
    method: 'PUT',
    json: {
      mode: 'live',
      includeLinks: false,
      font: { family: 'Sans', page: 'hanchan-fangkai', size: 16 },
      pageWidth: 'standard',
      inheritWidth: true,
    },
  });
  assert.equal(published.status, 200);
  const link = 'shared/' + (await published.json()).id;
  const read = async (query = '') => {
    const result = await request(link + query, { guest: true });
    assert.equal(result.status, 200);
    return result.json();
  };
  const original = await read();
  assert.equal(original.font.size, 16);
  assert.match(original.html, /<p class="share-first-line-indent">例文<\/p>/u);
  const prefs = await request('me/preferences', {
    method: 'PATCH',
    json: {
      changes: { 'editor:fontSize': '22', 'editor:fullWidthLayout': 'true' },
    },
  });
  assert.equal(prefs.status, 200);
  for (const mode of ['', '?native=1']) {
    const updated = await read(mode);
    assert.equal(updated.font.size, 22);
    assert.equal(updated.font.page, 'hanchan-fangkai');
    assert.equal(updated.pageWidth, 'fullWidth');
    assert.equal(Object.hasOwn(updated, 'preferences'), false);
  }
  assert.equal(
    (
      await request(ownerPath, {
        method: 'PATCH',
        json: { pageWidth: 'standard', inheritWidth: false },
      })
    ).status,
    200
  );
  assert.equal((await read()).pageWidth, 'standard');
});
