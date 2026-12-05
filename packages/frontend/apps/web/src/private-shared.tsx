import { sharedFrameDocument } from '@affine/core/modules/private-r2/share-document';
import { type FormEvent, useEffect, useMemo, useState } from 'react';

import type { PrivateApi } from './private-api';

type SharedPage =
  | { passwordRequired: true }
  | { passwordRequired: false; title: string; html: string };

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
      setPage(await api.json<SharedPage>(path, 'POST', { password }));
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
      <main className="private-shared-page">
        <header>
          <h1>{page.title}</h1>
        </header>
        <iframe
          title="分享内容"
          sandbox="allow-scripts allow-same-origin"
          referrerPolicy="no-referrer"
          srcDoc={srcDoc}
        />
      </main>
    );
  }
  return (
    <main className="private-page">
      <section className="private-card">
        <h1>页面分享</h1>
        {page?.passwordRequired ? (
          <form onSubmit={unlock}>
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
