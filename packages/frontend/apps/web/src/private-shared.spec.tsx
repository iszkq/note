// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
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
  const fetch = vi
    .fn()
    .mockResolvedValue(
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
  const button = await screen.findByText('▶ 播放视频');
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  expect(fetch.mock.calls[0][0]).toBe('shared/abc/media/video-1');
  expect(fetch.mock.calls[0][1].body).toBe(
    JSON.stringify({ password: 'password-123' })
  );
  await waitFor(() => expect(objectUrl).toHaveBeenCalledOnce());
});
