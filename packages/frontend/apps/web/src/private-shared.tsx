import { registerPageFont } from '@affine/core/modules/doc/page-fonts';
import {
  shareImageType,
  sharedFrameDocument,
} from '@affine/core/modules/private-r2/share-document';
import {
  type SharedFont,
  sharedFontStyles,
} from '@affine/core/modules/private-r2/share-font';
import { toReaderBlocks } from '@affine/core/modules/private-r2/share-reader-blocks';
import { readPublicCanvas } from '@affine/core/modules/private-r2/share-canvas';
import {
  Component,
  type FormEvent,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import type { PrivateApi } from './private-api';
import { PrivateSharePdf } from '@affine/core/modules/private-r2/share-pdf';
import { PrivateShareWidget, type ShareWidget } from './private-share-widgets';

type SharedContent = {
  passwordRequired: false;
  title: string;
  html: string;
  media?: SharedMedia[];
  relatedIds?: string[];
  font?: SharedFont;
  live?: true;
  widgets?: ShareWidget[];
  notices?: string[];
  canvas?: unknown;
  documentId?: string;
  nativeUpdate?: string;
  relatedDocuments?: Array<{ id: string; title: string }>;
  pageWidth?: 'standard' | 'fullWidth';
};
type SharedPage = { passwordRequired: true } | SharedContent;

type SharedMedia = {
  id: string;
  name: string;
  type: string;
  documentId?: string;
  preview?: boolean;
};

export function PrivateSharedPage({
  api,
  shareId,
}: {
  api: PrivateApi;
  shareId: string;
}) {
  const path = 'shared/' + encodeURIComponent(shareId) + '?native=1';
  const [page, setPage] = useState<SharedPage>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [accessPassword, setAccessPassword] = useState<string>();
  const [history, setHistory] = useState<string[]>([]);
  const lastTrigger = useRef<HTMLElement | null>(null);
  const openLinked = useCallback(
    (id: string, trigger: HTMLElement) => {
      setHistory(current => {
        const existing = current.indexOf(id);
        return existing >= 0
          ? current.slice(0, existing + 1)
          : [...current, id];
      });
      if (history.length === 0) lastTrigger.current = trigger;
    },
    [history.length]
  );
  const closeLinked = useCallback(() => {
    setHistory([]);
    requestAnimationFrame(() => lastTrigger.current?.focus());
  }, []);
  const linkedId = history.at(-1);

  useEffect(() => {
    const previousHtmlOverflow = document.documentElement.style.overflow;
    const previousBodyOverflow = document.body.style.overflow;
    const previousLang = document.documentElement.lang;
    const previousTitle = document.title;
    const previousTheme = document.documentElement.dataset.theme;
    const app = document.getElementById('app');
    const previousAppOverflow = app?.style.overflow ?? '';
    const previousAppHeight = app?.style.height ?? '';
    const previousAppMinHeight = app?.style.minHeight ?? '';
    document.documentElement.style.overflow = 'auto';
    // Keep a single scrolling viewport so the reader's header stays sticky.
    document.body.style.overflow = 'visible';
    if (app) {
      app.style.overflow = 'visible';
      app.style.height = 'auto';
      app.style.minHeight = '100%';
    }
    document.documentElement.lang = 'zh-CN';
    document.documentElement.dataset.theme = matchMedia(
      '(prefers-color-scheme: dark)'
    ).matches
      ? 'dark'
      : 'light';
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
      document.documentElement.lang = previousLang;
      document.title = previousTitle;
      if (previousTheme === undefined)
        delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = previousTheme;
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.body.style.overflow = previousBodyOverflow;
      if (app) {
        app.style.overflow = previousAppOverflow;
        app.style.height = previousAppHeight;
        app.style.minHeight = previousAppMinHeight;
      }
    };
  }, [api, path]);

  useEffect(() => {
    if (page && !page.passwordRequired)
      document.title = page.title || '页面分享';
  }, [page]);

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
      <main className="private-share-reader">
        <SharedContentReader
          root
          page={page}
          api={api}
          shareId={shareId}
          accessPassword={accessPassword}
          onOpen={openLinked}
        />
        {linkedId && (
          <LinkedDocumentDialog
            onClose={closeLinked}
            onBack={
              history.length > 1
                ? () => setHistory(current => current.slice(0, -1))
                : undefined
            }
          >
            <LinkedContent
              key={linkedId}
              id={linkedId}
              api={api}
              shareId={shareId}
              accessPassword={accessPassword}
              onOpen={openLinked}
              onEscape={closeLinked}
            />
          </LinkedDocumentDialog>
        )}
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

type FrameProps = {
  page: SharedContent;
  api: PrivateApi;
  shareId: string;
  accessPassword?: string;
  onOpen: (id: string, trigger: HTMLElement) => void;
  onEscape?: () => void;
  embedded?: boolean;
};

const NativeShareReader = lazy(
  () => import('@affine/core/modules/private-r2/share-native-reader')
);

class NativeReaderBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function SharedContentReader({
  root,
  ...props
}: FrameProps & { root?: boolean }) {
  const { page } = props;
  const [mode, setMode] = useState<'page' | 'edgeless'>(() =>
    root && new URLSearchParams(location.search).get('mode') === 'edgeless'
      ? 'edgeless'
      : 'page'
  );
  function switchMode(next: 'page' | 'edgeless') {
    if (next === mode) return;
    const url = new URL(location.href);
    url.searchParams.set('mode', next);
    window.history.replaceState(window.history.state, '', url);
    setMode(next);
  }
  const blocks = useMemo(() => {
    if (!page.live) return null;
    const projected = toReaderBlocks(
      page.html,
      page.widgets ?? [],
      page.media,
      page.relatedIds
    );
    if (
      page.media?.some(
        item =>
          !projected?.some(
            block =>
              block.kind === 'embedded' && block.mediaIds.includes(item.id)
          )
      )
    )
      return null;
    return projected;
  }, [page]);
  const frame = <SharedContentFrame {...props} />;
  const canvas = useMemo(
    () => (page.live ? readPublicCanvas(page.canvas) : undefined),
    [page.live, page.canvas]
  );
  const readBlob = useCallback(
    async (id: string) => {
      const document =
        !root && page.documentId
          ? '?document=' + encodeURIComponent(page.documentId)
          : '';
      const path =
        'shared/' +
        encodeURIComponent(props.shareId) +
        '/media/' +
        encodeURIComponent(id) +
        document;
      const response = await props.api.fetch(path, {
        method: props.accessPassword ? 'POST' : 'GET',
        ...(props.accessPassword && {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: props.accessPassword }),
        }),
      });
      return response.blob();
    },
    [props.api, props.shareId, props.accessPassword, page.documentId, root]
  );
  const showCanvas = mode === 'edgeless' && Boolean(canvas);
  const fallback = showCanvas ? (
    <p role="alert" className="private-linked-message">
      白板暂时无法显示，可以返回文档视图。
    </p>
  ) : (
    frame
  );
  const loading = (
    <p role="status" className="private-linked-message">
      正在加载{showCanvas ? '白板' : '文档'}…
    </p>
  );
  const rendered =
    page.nativeUpdate || showCanvas || blocks?.length ? (
      <NativeReaderBoundary key={mode} fallback={fallback}>
        <Suspense fallback={loading}>
          <NativeShareReader
            title={page.title}
            blocks={blocks ?? emptyReaderBlocks}
            documentId={page.documentId}
            nativeUpdate={showCanvas ? undefined : page.nativeUpdate}
            pageWidth={showCanvas ? undefined : page.pageWidth}
            relatedDocuments={page.relatedDocuments}
            readBlob={readBlob}
            onOpen={props.onOpen}
            font={page.font}
            notices={page.notices}
            fallback={fallback}
            loading={loading}
            canvas={showCanvas ? canvas : undefined}
            renderEmbedded={block => (
              <SharedContentFrame
                {...props}
                embedded
                page={{
                  ...page,
                  html: block.html,
                  media: page.media?.filter(item =>
                    block.mediaIds.includes(item.id)
                  ),
                }}
              />
            )}
          />
        </Suspense>
      </NativeReaderBoundary>
    ) : (
      frame
    );
  if (!root) return rendered;
  return (
    <>
      <div className="private-share-reader-bar">
        {canvas ? (
          <div
            className="private-share-mode"
            role="group"
            aria-label="分享视图"
          >
            <button
              type="button"
              aria-pressed={!showCanvas}
              onClick={() => switchMode('page')}
            >
              文档
            </button>
            <button
              type="button"
              aria-pressed={showCanvas}
              onClick={() => switchMode('edgeless')}
            >
              白板
            </button>
          </div>
        ) : (
          <span>文档</span>
        )}
        <span>只读分享</span>
      </div>
      {rendered}
    </>
  );
}

const emptyReaderBlocks: NonNullable<ReturnType<typeof toReaderBlocks>> = [];

function SharedContentFrame({
  page,
  api,
  shareId,
  accessPassword,
  onOpen,
  onEscape,
  embedded,
}: FrameProps) {
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const frameObserver = useRef<ResizeObserver | null>(null);
  const frameMutationObserver = useRef<MutationObserver | null>(null);
  const [frameHeight, setFrameHeight] = useState(320);
  const [frameReady, setFrameReady] = useState(false);
  const [mediaHosts, setMediaHosts] = useState<
    Array<{ id: string; element: HTMLElement }>
  >([]);
  const [widgetHosts, setWidgetHosts] = useState<
    Array<{ id: string; element: HTMLElement }>
  >([]);

  const detachFrameEvents = useRef<(() => void) | undefined>(undefined);
  const widgets = useMemo(
    () => new Map(page.widgets?.map(widget => [widget.id, widget])),
    [page.widgets]
  );
  const related = useMemo(() => new Set(page.relatedIds), [page.relatedIds]);
  const assetBase = new URL(environment.publicPath || '/', location.href).href;
  const typography = sharedFontStyles(page.font);
  const registerShareFont = useCallback(
    (target: Document) => {
      const url = new URL(assetBase);
      if (
        typography.page &&
        url.origin === location.origin &&
        /^https?:$/.test(url.protocol)
      )
        registerPageFont(typography.page, assetBase, target);
    },
    [typography.page, assetBase]
  );
  const srcDoc = useMemo(
    () =>
      sharedFrameDocument(
        page.html,
        page.media,
        page.relatedIds,
        page.font,
        page.live ? { widgets: new Set(widgets.keys()) } : undefined
      ),
    [page, widgets]
  );
  useEffect(() => {
    registerShareFont(document);
  }, [registerShareFont]);
  useEffect(
    () => () => {
      frameObserver.current?.disconnect();
      frameMutationObserver.current?.disconnect();
      detachFrameEvents.current?.();
    },
    []
  );
  const media = page.media ?? [];
  const positioned = new Set(mediaHosts.map(host => host.id));
  const unpositioned = frameReady
    ? media.filter(item => !positioned.has(item.id))
    : [];
  return (
    <article
      className={[
        'private-shared-page',
        embedded && 'private-shared-embedded',
        !embedded && page.pageWidth === 'fullWidth' && 'is-full-width',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ fontFamily: typography.family }}
    >
      {!embedded && (
        <header>
          <h1>{page.title}</h1>
          {page.notices?.length ? (
            <details>
              <summary>有部分内容未包含在分享中</summary>
              <ul>
                {page.notices.map(notice => (
                  <li key={notice}>{notice}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </header>
      )}
      <iframe
        ref={frameRef}
        title="分享内容"
        sandbox={
          page.live
            ? 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads'
            : 'allow-scripts allow-same-origin'
        }
        referrerPolicy="no-referrer"
        srcDoc={srcDoc}
        style={{ height: frameHeight }}
        onLoad={() => {
          const frame = frameRef.current?.contentDocument;
          detachFrameEvents.current?.();
          if (frame) {
            // The iframe has its own FontFaceSet and must register the same
            // catalog font independently from the title.
            registerShareFont(frame);
            const click = (event: MouseEvent) => {
              const button = (
                event.target as Element | null
              )?.closest?.<HTMLButtonElement>('button[data-share-doc]');
              const id = button?.dataset.shareDoc;
              if (button && id && page.relatedIds?.includes(id))
                onOpen(id, button);
            };
            const keydown = (event: KeyboardEvent) => {
              if (event.key === 'Escape' && onEscape) {
                event.preventDefault();
                onEscape();
              }
            };
            frame.addEventListener('click', click);
            frame.addEventListener('keydown', keydown);
            detachFrameEvents.current = () => {
              frame.removeEventListener('click', click);
              frame.removeEventListener('keydown', keydown);
            };
          }
          frameObserver.current?.disconnect();
          frameMutationObserver.current?.disconnect();
          if (frame?.body) {
            const updateHeight = () => {
              const body = frame.body;
              const height = Math.ceil(
                Math.max(
                  body.scrollHeight,
                  body.getBoundingClientRect().height,
                  1
                )
              );
              setFrameHeight(previous =>
                previous === height ? previous : height
              );
            };
            updateHeight();
            const Observer =
              frame.defaultView?.ResizeObserver ?? window.ResizeObserver;
            if (Observer) {
              frameObserver.current = new Observer(updateHeight);
              frameObserver.current.observe(frame.body);
            }
            const Mutation =
              frame.defaultView?.MutationObserver ?? window.MutationObserver;
            if (Mutation) {
              frameMutationObserver.current = new Mutation(updateHeight);
              frameMutationObserver.current.observe(frame.body, {
                subtree: true,
                childList: true,
                characterData: true,
              });
            }
          }
          const hosts = frame
            ? Array.from(
                frame.querySelectorAll<HTMLElement>('[data-share-media]')
              ).flatMap(element => {
                const id = element.dataset.shareMedia;
                return id ? [{ id, element }] : [];
              })
            : [];
          setMediaHosts(hosts);
          setWidgetHosts(
            frame
              ? Array.from(
                  frame.querySelectorAll<HTMLElement>('[data-share-widget]')
                ).flatMap(element => {
                  const id = element.dataset.shareWidget;
                  return id ? [{ id, element }] : [];
                })
              : []
          );
          setFrameReady(true);
        }}
      />
      {widgetHosts.map(({ id, element }) => {
        const widget = widgets.get(id);
        return widget
          ? createPortal(
              <PrivateShareWidget
                widget={widget}
                related={related}
                onOpen={onOpen}
              />,
              element,
              id
            )
          : null;
      })}
      {mediaHosts.map((host, index) => {
        const item = media.find(value => value.id === host.id);
        return item
          ? createPortal(
              <SharedMediaItem
                api={api}
                shareId={shareId}
                media={item}
                imageAlt={host.element.dataset.shareAlt}
                password={accessPassword}
              />,
              host.element,
              String(index)
            )
          : null;
      })}
      {unpositioned.length ? (
        <section className="private-shared-media" aria-label="媒体附件">
          {unpositioned.map(item => (
            <SharedMediaItem
              key={item.id}
              api={api}
              shareId={shareId}
              media={item}
              password={accessPassword}
            />
          ))}
        </section>
      ) : null}
    </article>
  );
}

function LinkedDocumentDialog({
  children,
  onClose,
  onBack,
}: {
  children: ReactNode;
  onClose: () => void;
  onBack?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="private-linked-dialog"
      aria-label="关联文档"
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="private-linked-content">
        <nav aria-label="关联文档操作">
          {onBack && (
            <button type="button" onClick={onBack}>
              返回上一文档
            </button>
          )}
          <button type="button" aria-label="关闭关联文档" onClick={onClose}>
            ×
          </button>
        </nav>
        {children}
      </div>
    </dialog>
  );
}

function LinkedContent({
  id,
  api,
  shareId,
  accessPassword,
  onOpen,
  onEscape,
}: Omit<FrameProps, 'page'> & { id: string }) {
  const [page, setPage] = useState<SharedContent>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const path =
      'shared/' +
      encodeURIComponent(shareId) +
      '/documents/~' +
      encodeURIComponent(id) +
      '?native=1';
    void api
      .json<SharedContent>(
        path,
        accessPassword ? 'POST' : 'GET',
        accessPassword ? { password: accessPassword } : undefined
      )
      .then(
        value => {
          if (active) setPage(value);
        },
        () => {
          if (active) setError('关联文档不可访问，分享可能已取消。');
        }
      );
    return () => {
      active = false;
    };
  }, [id, api, shareId, accessPassword]);
  if (error)
    return (
      <p className="private-linked-message" role="alert">
        {error}
      </p>
    );
  if (!page)
    return (
      <p className="private-linked-message" role="status">
        正在读取关联文档…
      </p>
    );
  return (
    <SharedContentReader
      page={page}
      api={api}
      shareId={shareId}
      accessPassword={accessPassword}
      onOpen={onOpen}
      onEscape={onEscape}
    />
  );
}

let pendingImageLoads = 0;
const imageWaiters: (() => void)[] = [];

async function withImageLoadSlot<T>(run: () => Promise<T>) {
  if (pendingImageLoads < 2) pendingImageLoads++;
  else await new Promise<void>(resolve => imageWaiters.push(resolve));
  try {
    return await run();
  } finally {
    const next = imageWaiters.shift();
    if (next) next();
    else pendingImageLoads--;
  }
}

function SharedMediaItem({
  api,
  shareId,
  media,
  password,
  imageAlt,
}: {
  api: PrivateApi;
  shareId: string;
  media: SharedMedia;
  password?: string;
  imageAlt?: string;
}) {
  const [url, setUrl] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [playOnLoad, setPlayOnLoad] = useState(false);
  const [error, setError] = useState('');
  const objectUrl = useRef<string | undefined>(undefined);
  const controller = useRef<AbortController | undefined>(undefined);
  const container = useRef<HTMLDivElement | null>(null);
  const loadingRef = useRef(false);
  const video = media.type.startsWith('video/');
  const image = media.type === 'image/*' || shareImageType.test(media.type);
  const download = media.type === 'application/octet-stream';
  const pdf = media.type === 'application/pdf';
  const [pdfBlob, setPdfBlob] = useState<Blob>();
  const [previewPdf, setPreviewPdf] = useState(Boolean(media.preview));

  const load = useCallback(
    async (play: boolean) => {
      if (play) setPlayOnLoad(true);
      if (loadingRef.current || objectUrl.current) return;
      loadingRef.current = true;
      setLoading(true);
      setError('');
      const abort = new AbortController();
      controller.current = abort;
      let timedOut = false;
      let timeout: number | undefined;
      try {
        const fetchMedia = async () => {
          abort.signal.throwIfAborted();
          timeout = window.setTimeout(() => {
            timedOut = true;
            abort.abort();
          }, 45_000);
          const response = await api.fetch(
            `shared/${encodeURIComponent(shareId)}/media/${encodeURIComponent(media.id)}` +
              (media.documentId
                ? '?document=' + encodeURIComponent(media.documentId)
                : ''),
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
          if (
            image &&
            (!shareImageType.test(type) ||
              (media.type !== 'image/*' && type !== media.type))
          )
            throw new Error('图片响应类型不匹配');
          const bytes = await response.arrayBuffer();
          if (
            pdf &&
            (type !== 'application/pdf' ||
              !new TextDecoder().decode(bytes.slice(0, 1024)).includes('%PDF-'))
          ) {
            throw new Error('附件不是有效的 PDF，无法预览');
          }
          return new Blob([bytes], {
            type: download ? 'application/octet-stream' : type,
          });
        };
        const blob =
          image || pdf
            ? await withImageLoadSlot(fetchMedia)
            : await fetchMedia();
        if (abort.signal.aborted) return;
        const next = URL.createObjectURL(blob);
        objectUrl.current = next;
        if (pdf) setPdfBlob(blob);
        setUrl(next);
      } catch (reason) {
        if (timedOut) setError('媒体加载超时，请重试');
        else if (!abort.signal.aborted)
          setError(
            reason instanceof Error ? reason.message : '媒体加载失败，请重试'
          );
      } finally {
        if (timeout !== undefined) window.clearTimeout(timeout);
        loadingRef.current = false;
        if (!abort.signal.aborted || timedOut) setLoading(false);
      }
    },
    [
      api,
      download,
      image,
      media.documentId,
      media.id,
      media.type,
      password,
      pdf,
      shareId,
    ]
  );

  useEffect(() => {
    if ((!video && !image && !(pdf && media.preview)) || !container.current)
      return;
    const Observer =
      container.current.ownerDocument.defaultView?.IntersectionObserver;
    if (!Observer) return;
    const observer = new Observer(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        load(false).catch(console.error);
      }
    });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [image, load, media.preview, pdf, video]);
  useEffect(
    () => () => {
      controller.current?.abort();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    },
    []
  );

  return (
    <div
      ref={container}
      className={
        image
          ? 'private-shared-media-item is-image'
          : download || pdf
            ? 'private-shared-media-item is-file'
            : 'private-shared-media-item'
      }
    >
      {url ? (
        pdf && pdfBlob ? (
          <>
            {previewPdf && <PrivateSharePdf blob={pdfBlob} name={media.name} />}
            <div className="share-pdf-actions">
              <a
                className="share-file-download"
                href={url}
                download={media.name}
              >
                下载原件
              </a>
              <button
                type="button"
                onClick={() => setPreviewPdf(open => !open)}
              >
                {previewPdf ? '收起预览' : '展开预览'}
              </button>
            </div>
          </>
        ) : download ? (
          <a className="share-file-download" href={url} download={media.name}>
            保存 {media.name}
          </a>
        ) : image ? (
          <img src={url} alt={imageAlt || media.name} decoding="async" />
        ) : video ? (
          <video
            src={url}
            controls
            autoPlay={playOnLoad}
            playsInline
            preload="metadata"
            aria-label={media.name}
          />
        ) : (
          <audio
            src={url}
            controls
            autoPlay={playOnLoad}
            aria-label={media.name}
          />
        )
      ) : (
        <button
          type="button"
          onClick={() => {
            if (pdf) setPreviewPdf(true);
            load(true).catch(console.error);
          }}
          disabled={loading}
          aria-label={
            pdf
              ? '预览 PDF ' + media.name
              : download
                ? '获取附件 ' + media.name
                : image
                  ? '加载图片'
                  : video
                    ? '播放视频'
                    : '播放音频'
          }
        >
          {loading
            ? '正在加载…'
            : pdf
              ? '预览 PDF · ' + media.name
              : download
                ? '获取附件 · ' + media.name
                : image
                  ? '加载图片'
                  : video
                    ? '▶'
                    : '▶ 播放音频'}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
