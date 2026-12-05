// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { PrivateSharedPage } from './private-shared';
import type { PrivateApi } from './private-api';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test('loads a shared video only after the visitor chooses to play and sends the password in the request body', async () => {
  const objectUrl = vi.fn(() => 'blob:test-media');
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: objectUrl,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    value: vi.fn(),
  });
  const json = vi
    .fn()
    .mockResolvedValueOnce({ passwordRequired: true })
    .mockResolvedValueOnce({
      passwordRequired: false,
      title: '分享',
      html: '<p>正文</p>',
      media: [{ id: 'video-1', name: 'video.mp4', type: 'video/mp4' }],
    });
  const fetch = vi.fn().mockResolvedValue(
    new Response(new Uint8Array([1, 2]), {
      status: 200,
      headers: { 'X-Affine-Blob-Type': 'video/mp4' },
    })
  );
  render(
    <PrivateSharedPage
      api={{ json, fetch } as unknown as PrivateApi}
      shareId="abc"
    />
  );
  const input = await screen.findByLabelText('访问密码');
  fireEvent.change(input, { target: { value: 'password-123' } });
  fireEvent.click(screen.getByText('打开页面'));
  fireEvent.load(await screen.findByTitle('分享内容'));
  const button = await screen.findByLabelText('播放视频');
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  expect(fetch.mock.calls[0][0]).toBe('shared/abc/media/video-1');
  expect(fetch.mock.calls[0][1].body).toBe(
    JSON.stringify({ password: 'password-123' })
  );
  await waitFor(() => expect(objectUrl).toHaveBeenCalledOnce());
});

test('renders the video in its document placeholder instead of below the document', async () => {
  const json = vi.fn().mockResolvedValue({
    passwordRequired: false,
    title: '分享',
    html: '<p>前</p><div data-share-media="v1"></div><p>后</p>',
    media: [{ id: 'v1', name: 'video.mp4', type: 'video/mp4' }],
  });
  render(
    <PrivateSharedPage api={{ json } as unknown as PrivateApi} shareId="abc" />
  );
  const iframe = (await screen.findByTitle('分享内容')) as HTMLIFrameElement;
  const doc = iframe.contentDocument;
  expect(doc).toBeTruthy();
  if (!doc) throw new Error('iframe document unavailable');
  doc.body.innerHTML = '<p>前</p><div data-share-media="v1"></div><p>后</p>';
  fireEvent.load(iframe);
  await waitFor(() =>
    expect(within(doc.body).getByLabelText('播放视频')).toBeTruthy()
  );
  const slot = doc.querySelector('[data-share-media="v1"]');
  expect(slot?.previousElementSibling?.textContent).toBe('前');
  expect(slot?.nextElementSibling?.textContent).toBe('后');
  expect(screen.queryByLabelText('音视频附件')).toBeNull();
});

test('expands the document frame as its content grows so the outer page can scroll', async () => {
  const json = vi.fn().mockResolvedValue({
    passwordRequired: false,
    title: '长文档',
    html: '<p>正文</p>',
  });
  const app = document.createElement('div');
  app.id = 'app';
  document.body.append(app);
  render(
    <PrivateSharedPage api={{ json } as unknown as PrivateApi} shareId="abc" />,
    { container: app }
  );
  const iframe = (await screen.findByTitle('分享内容')) as HTMLIFrameElement;
  const doc = iframe.contentDocument;
  if (!doc) throw new Error('iframe document unavailable');
  Object.defineProperty(doc.body, 'scrollHeight', {
    configurable: true,
    value: 1800,
  });
  fireEvent.load(iframe);
  await waitFor(() => expect(iframe.style.height).toBe('1800px'));
  expect(document.documentElement.style.overflow).toBe('auto');
  expect(document.body.style.overflow).toBe('auto');
  expect(app.style.overflow).toBe('visible');
  expect(app.style.height).toBe('auto');
  Object.defineProperty(doc.body, 'scrollHeight', {
    configurable: true,
    value: 2400,
  });
  doc.body.appendChild(doc.createElement('p'));
  await waitFor(() => expect(iframe.style.height).toBe('2400px'));
});

test('opens a protected related document in the overlay and closes back to the root', async () => {
  const json = vi
    .fn()
    .mockResolvedValueOnce({ passwordRequired: true })
    .mockResolvedValueOnce({
      passwordRequired: false,
      title: '主文档',
      html: '<button data-share-doc="child">点击</button>',
      relatedIds: ['child'],
    })
    .mockResolvedValueOnce({
      passwordRequired: false,
      title: '关联内容',
      html: '<p>详情</p>',
      font: { family: 'Serif' },
    });
  render(
    <PrivateSharedPage api={{ json } as unknown as PrivateApi} shareId="abc" />
  );
  fireEvent.change(await screen.findByLabelText('访问密码'), {
    target: { value: 'password-123' },
  });
  fireEvent.click(screen.getByText('打开页面'));
  const iframe = await screen.findByTitle<HTMLIFrameElement>('分享内容');
  const doc = iframe.contentDocument!;
  doc.body.innerHTML =
    '<button data-share-doc="forged">伪造</button><button data-share-doc="child">点击</button>';
  fireEvent.load(iframe);
  fireEvent.click(within(doc.body).getByText('伪造'));
  expect(json).toHaveBeenCalledTimes(2);
  fireEvent.click(within(doc.body).getByText('点击'));
  const dialog = await screen.findByRole('dialog', { name: '关联文档' });
  expect(await within(dialog).findByText('关联内容')).toBeTruthy();
  expect(json).toHaveBeenLastCalledWith('shared/abc/documents/~child', 'POST', {
    password: 'password-123',
  });
  expect(
    within(dialog).getByTitle('分享内容').getAttribute('srcdoc')
  ).toContain('Source Serif 4');
  fireEvent.click(within(dialog).getByRole('button', { name: '关闭关联文档' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText('主文档')).toBeTruthy();
});
