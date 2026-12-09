// @vitest-environment happy-dom
import * as pageFonts from '@affine/core/modules/doc/page-fonts';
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

test('warms the title font and declares it in the iframe before it loads', async () => {
  const load = vi.spyOn(pageFonts, 'loadPageFont').mockResolvedValue(undefined);
  const json = vi.fn().mockResolvedValue({
    passwordRequired: false,
    title: '页面字体',
    html: '<p>正文</p><aside class="share-callout"><p>提示正文</p></aside>',
    font: { page: 'hanchan-fangkai', family: 'Sans' },
  });
  render(
    <PrivateSharedPage api={{ json } as unknown as PrivateApi} shareId="abc" />
  );
  const frame = await screen.findByTitle<HTMLIFrameElement>('分享内容');
  expect(load).toHaveBeenCalledWith('hanchan-fangkai', expect.any(String));
  expect(frame.getAttribute('srcdoc')).toContain('HanChanWeb-v1-common.woff2');
  expect(frame.getAttribute('srcdoc')).toContain('unicode-range:U+');
  expect(frame.getAttribute('srcdoc')).toContain(
    'font-family:"Affine Page HanChan FangKai",'
  );
  expect(frame.closest('article')?.style.fontFamily).toContain(
    'Affine Page HanChan FangKai'
  );
  expect(document.title).toBe('页面字体');
});

test('switches live read-only views, navigates the calendar, and opens only authorised record links', async () => {
  const row = {
    title: '项目发布',
    documentId: 'child',
    startAt: new Date(2032, 4, 5, 12).getTime(),
    endAt: new Date(2032, 4, 7, 12).getTime(),
    values: [['进行中']],
    groups: [0],
  };
  const json = vi
    .fn()
    .mockResolvedValueOnce({
      passwordRequired: false,
      live: true,
      title: '实时分享',
      relatedIds: ['child'],
      html: '<div data-share-widget="0"></div>',
      widgets: [
        {
          id: '0',
          kind: 'database',
          title: '排期',
          views: [
            {
              index: 0,
              name: '月份',
              mode: 'calendar',
              columns: [{ name: '状态' }],
              rows: [row],
            },
            {
              index: 1,
              name: '分组',
              mode: 'kanban',
              columns: [{ name: '状态' }],
              groups: [{ id: 0, title: '进行中' }],
              rows: [row],
            },
            {
              index: 2,
              name: '表格',
              mode: 'table',
              columns: [{ name: '状态' }],
              rows: [{ ...row, documentId: 'not-granted' }],
            },
          ],
        },
      ],
    })
    .mockResolvedValueOnce({
      passwordRequired: false,
      title: '关联页',
      html: '<p>已授权</p>',
    });
  render(
    <PrivateSharedPage
      api={{ json } as unknown as PrivateApi}
      shareId="current"
    />
  );
  const frame = await screen.findByTitle<HTMLIFrameElement>('分享内容');
  const doc = frame.contentDocument!;
  doc.body.innerHTML = '<div data-share-widget="0"></div>';
  fireEvent.load(frame);
  const share = within(doc.body);
  fireEvent.change(await share.findByLabelText('跳到有记录的月份'), {
    target: { value: String(new Date(2032, 4, 1).getTime()) },
  });
  expect(share.getAllByRole('button', { name: row.title })).toHaveLength(3);
  fireEvent.click(share.getByRole('button', { name: '下个月' }));
  expect(share.queryByRole('button', { name: row.title })).toBeNull();
  fireEvent.click(share.getByRole('button', { name: '分组' }));
  fireEvent.click(share.getByRole('button', { name: row.title }));
  expect(share.getByRole('region', { name: '只读记录详情' })).toBeTruthy();
  expect(doc.querySelector('[contenteditable], input, textarea')).toBeNull();
  fireEvent.click(share.getByRole('button', { name: '打开关联文档' }));
  await waitFor(() =>
    expect(json).toHaveBeenLastCalledWith(
      'shared/current/documents/~child?native=1',
      'GET',
      undefined
    )
  );
  fireEvent.click(await screen.findByLabelText('关闭关联文档'));
  fireEvent.click(share.getByRole('button', { name: '表格' }));
  fireEvent.click(share.getByRole('button', { name: row.title }));
  expect(share.queryByRole('button', { name: '打开关联文档' })).toBeNull();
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

test('shows a lazily fetched original image inside the password-protected share', async () => {
  const json = vi
    .fn()
    .mockResolvedValueOnce({ passwordRequired: true })
    .mockResolvedValueOnce({
      passwordRequired: false,
      title: '图片分享',
      html: '<div data-share-media="picture" data-share-alt="原图"></div>',
      media: [{ id: 'picture', name: 'image.png', type: 'image/png' }],
    });
  const fetch = vi.fn().mockResolvedValue(
    new Response(new Uint8Array([137, 80]), {
      headers: { 'X-Affine-Blob-Type': 'image/png' },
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
  const iframe = await screen.findByTitle<HTMLIFrameElement>('分享内容');
  const doc = iframe.contentDocument!;
  doc.body.innerHTML =
    '<div data-share-media="picture" data-share-alt="原图"></div>';
  fireEvent.load(iframe);
  const button = await within(doc.body).findByLabelText('加载图片');
  if (!fetch.mock.calls.length) fireEvent.click(button);
  await waitFor(() =>
    expect(within(doc.body).getByAltText('原图').getAttribute('src')).toMatch(
      /^blob:/
    )
  );
  expect(fetch.mock.calls[0][0]).toBe('shared/abc/media/picture');
  expect(fetch.mock.calls[0][1].body).toBe(
    JSON.stringify({ password: 'password-123' })
  );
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
  expect(document.body.style.overflow).toBe('visible');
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
  expect(json).toHaveBeenLastCalledWith(
    'shared/abc/documents/~child?native=1',
    'POST',
    {
      password: 'password-123',
    }
  );
  expect(
    within(dialog).getByTitle('分享内容').getAttribute('srcdoc')
  ).toContain('Source Serif 4');
  fireEvent.click(within(dialog).getByRole('button', { name: '关闭关联文档' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText('主文档')).toBeTruthy();
});
