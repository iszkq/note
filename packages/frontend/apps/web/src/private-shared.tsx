import { sharedFrameDocument } from '@affine/core/modules/private-r2/share-document';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';

import type { PrivateApi } from './private-api';

type SharedPage =
  | { passwordRequired: true }
  | {
      passwordRequired: false;
      title: string;
      html: string;
      media?: SharedMedia[];
    };

type SharedMedia = { id: string; name: string; type: string };

export function PrivateSharedPage({
  api,
  shareId,
}: {
  api: PrivateApi;
  shareId: string;
}) {
  const path = 'shared/' + encodeURIComponent(shareId);
  const [page, setPage] = useState<SharedPage>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [accessPassword, setAccessPassword] = useState<string>();
  const srcDoc = useMemo(
    () =>
      page && !page.passwordRequired
        ? sharedFrameDocument(page.html)
        : undefined,
    [page]
  );

  useEffect(() => {
    document.documentElement.lang = 'zh-CN';
    document.title = '页面分享';
    // Share URLs can contain bearer credentials when no password is configured.
    const referrerPolicy = document.createElement('meta');
    referrerPolicy.name = 'referrer';
    referrerPolicy.content = 'no-referrer';
    document.head.append(referrerPolicy);
    let active = true;
    void api.json<SharedPage>(path).then(
      result => {
        if (active) setPage(result);
      },
      reason => {
        if (active) setError(reason.message);
      }
    );
    return () => {
      active = false;
      referrerPolicy.remove();
    };
  }, [api, path]);

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const password = new FormData(event.currentTarget).get('password');
    setBusy(true);
    setError('');
    try {
      const unlocked = await api.json<SharedPage>(path, 'POST', { password });
      setAccessPassword(typeof password === 'string' ? password : undefined);
      setPage(unlocked);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : '无法打开分享，请稍后重试'
      );
    } finally {
      setBusy(false);
    }
  }

  if (page && !page.passwordRequired) {
    return (
      <main
        className={`private-shared-page${page.media?.length ? ' has-media' : ''}`}
      >
        <header>
          <h1>{page.title}</h1>
        </header>
        <iframe
          title="分享内容"
          sandbox="allow-scripts allow-same-origin"
          referrerPolicy="no-referrer"
          srcDoc={srcDoc}
        />
        {page.media?.length ? (
          <section className="private-shared-media" aria-label="音视频附件">
            {page.media.map(media => (
              <SharedMediaItem
                key={media.id}
                api={api}
                shareId={shareId}
                media={media}
                password={accessPassword}
              />
            ))}
          </section>
        ) : null}
      </main>
    );
  }
  return (
    <main className="private-page">
      <section className="private-card">
        <h1>页面分享</h1>
        {page?.passwordRequired ? (
          <form
            onSubmit={event => {
              unlock(event).catch(console.error);
            }}
          >
            <label>
              访问密码
              <input
                name="password"
                type="password"
                required
                autoFocus
                maxLength={256}
                autoComplete="current-password"
              />
            </label>
            <button type="submit" disabled={busy}>
              {busy ? '正在验证…' : '打开页面'}
            </button>
          </form>
        ) : (
          !error && <p role="status">正在读取分享…</p>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    </main>
  );
}

function SharedMediaItem({
  api,
  shareId,
  media,
  password,
}: {
  api: PrivateApi;
  shareId: string;
  media: SharedMedia;
  password?: string;
}) {
  const [url, setUrl] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const objectUrl = useRef<string | undefined>(undefined);
  const controller = useRef<AbortController | undefined>(undefined);
  useEffect(
    () => () => {
      controller.current?.abort();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    },
    []
  );
  async function load() {
    if (loading || url) return;
    setLoading(true);
    setError('');
    const abort = new AbortController();
    controller.current = abort;
    try {
      const response = await api.fetch(
        `shared/${encodeURIComponent(shareId)}/media/${encodeURIComponent(media.id)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(password ? { password } : {}),
          signal: abort.signal,
        }
      );
      const type =
        response.headers.get('X-Affine-Blob-Type') ||
        response.headers.get('Content-Type') ||
        media.type;
      const blob = new Blob([await response.arrayBuffer()], { type });
      if (abort.signal.aborted) return;
      const next = URL.createObjectURL(blob);
      objectUrl.current = next;
      setUrl(next);
    } catch (reason) {
      if (!abort.signal.aborted)
        setError(
          reason instanceof Error ? reason.message : '媒体加载失败，请重试'
        );
    } finally {
      if (!abort.signal.aborted) setLoading(false);
    }
  }
  const video = media.type.startsWith('video/');
  return (
    <div className="private-shared-media-item">
      <div className="private-shared-media-name">{media.name}</div>
      {url ? (
        video ? (
          <video src={url} controls autoPlay playsInline />
        ) : (
          <audio src={url} controls autoPlay />
        )
      ) : (
        <button
          type="button"
          onClick={() => {
            load().catch(console.error);
          }}
          disabled={loading}
        >
          {loading ? '正在加载…' : video ? '▶ 播放视频' : '▶ 播放音频'}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
