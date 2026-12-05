import { PDFRenderer, type PDFMeta } from "@affine/core/modules/pdf/renderer";
import { useEffect, useRef, useState } from "react";
import { take, timeout, type Subscription } from "rxjs";

export function PrivateSharePdf({ blob, name }: { blob: Blob; name: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  const [meta, setMeta] = useState<PDFMeta>();
  const [renderer, setRenderer] = useState<PDFRenderer>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const resize = () => setWidth(Math.min(850, node.clientWidth));
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    let worker: PDFRenderer | undefined;
    let open: Subscription | undefined;
    setBusy(true);
    setMeta(undefined);
    setError("");
    setPage(0);
    void blob
      .arrayBuffer()
      .then((data) => {
        if (!active) return;
        worker = new PDFRenderer();
        setRenderer(worker);
        open = worker
          .ob$("open", { data })
          .pipe(take(1), timeout(30_000))
          .subscribe({
            next: setMeta,
            error: () => {
              setBusy(false);
              setError("PDF 无法预览，可下载原件查看。");
            },
          });
      })
      .catch(() => {
        if (!active) return;
        setBusy(false);
        setError("PDF 无法预览，可下载原件查看。");
      });
    return () => {
      active = false;
      open?.unsubscribe();
      worker?.destroy();
    };
  }, [blob]);

  useEffect(() => {
    const node = canvas.current;
    const size = meta?.pageSizes[page];
    if (!node || !renderer || !size || width <= 0) return;
    const fit = Math.min(width / size.width, 1200 / size.height);
    if (!Number.isFinite(fit) || fit <= 0) {
      setBusy(false);
      setError("此 PDF 页尺寸无效，可下载原件查看。");
      return;
    }
    const viewWidth = Math.max(1, Math.floor(size.width * fit));
    const viewHeight = Math.max(1, Math.floor(size.height * fit));
    setBusy(true);
    setError("");
    node.width = 1;
    node.height = 1;
    const render = renderer
      .ob$("render", {
        pageNum: page,
        width: viewWidth,
        height: viewHeight,
        scale: Math.min(2, window.devicePixelRatio || 1),
      })
      .pipe(take(1), timeout(25_000))
      .subscribe({
        next: ({ bitmap }) => {
          try {
            node.width = bitmap.width;
            node.height = bitmap.height;
            node.style.width = viewWidth + "px";
            const ctx = node.getContext("2d");
            if (!ctx) throw new Error("Canvas not available");
            ctx.drawImage(bitmap, 0, 0);
          } catch {
            setError("此 PDF 页无法预览，可下载原件查看。");
          } finally {
            bitmap.close();
            setBusy(false);
          }
        },
        error: () => {
          setError("此 PDF 页无法预览，可下载原件查看。");
          setBusy(false);
        },
      });
    return () => render.unsubscribe();
  }, [meta, page, renderer, width]);

  return (
    <section className="share-pdf" aria-label={"PDF 预览：" + name}>
      <div ref={viewport} className="share-pdf-viewport">
        <canvas
          ref={canvas}
          hidden={busy || Boolean(error)}
          aria-label={`${name} 第 ${page + 1} 页`}
        />
        {busy && <p role="status">正在渲染 PDF…</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      {meta && meta.pageCount > 0 && (
        <nav aria-label="PDF 翻页">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
          >
            上一页
          </button>
          <span aria-live="polite">
            {page + 1} / {meta.pageCount}
          </span>
          <button
            type="button"
            disabled={page + 1 === meta.pageCount}
            onClick={() => setPage((p) => p + 1)}
          >
            下一页
          </button>
        </nav>
      )}
    </section>
  );
}
