import { useEffect, useRef, useState } from 'react';

import type { PrivateApi } from './private-api';
import {
  exportWorkspaceTransfer,
  importWorkspaceTransfer,
  transferExtension,
} from './private-transfer';

export type TransferMode =
  | { type: 'export'; id: string; name: string }
  | { type: 'import' };

type DiskWriter = {
  write(bytes: ArrayBuffer): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
};
type SavePicker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<{ createWritable: () => Promise<DiskWriter> }>;

function downloadBytes(parts: ArrayBuffer[], filename: string) {
  const url = URL.createObjectURL(
    new Blob(parts, { type: 'application/octet-stream' })
  );
  const anchor = document.createElement('a');
  anchor.download = filename;
  anchor.href = url;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function PrivateTransferDialog({
  api,
  mode,
  prepareExport,
  onImported,
  onClose,
}: {
  api: PrivateApi;
  mode: TransferMode;
  prepareExport: () => Promise<void>;
  onImported: () => void;
  onClose: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const running = useRef<AbortController>(null);
  const [file, setFile] = useState<File>();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  useEffect(() => {
    modal.current?.showModal();
    return () => running.current?.abort();
  }, []);

  async function run() {
    if (running.current || complete || (mode.type === 'import' && !file))
      return;
    const controller = new AbortController();
    const { signal } = controller;
    running.current = controller;
    setBusy(true);
    setError('');
    let writer: DiskWriter | undefined;
    try {
      const update = (done: number, total: number) =>
        setStatus('已处理 ' + done + ' / ' + total + ' 个文档与附件');
      if (mode.type === 'export') {
        const label =
          mode.name
            .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
            .trim()
            .slice(0, 80) || 'AFFiNE';
        const filename = label + transferExtension;
        const picker = (window as Window & { showSaveFilePicker?: SavePicker })
          .showSaveFilePicker;
        if (picker) {
          // The picker must run directly within the button's user gesture.
          const destination = await picker.call(window, {
            suggestedName: filename,
            types: [
              {
                description: 'AFFiNE 工作区迁移包',
                accept: { 'application/octet-stream': [transferExtension] },
              },
            ],
          });
          signal.throwIfAborted();
          writer = await destination.createWritable();
        }
        setStatus('正在确认工作区已同步到 R2…');
        await prepareExport();
        signal.throwIfAborted();
        const parts: ArrayBuffer[] = [];
        let memory = 0;
        const result = await exportWorkspaceTransfer(
          api,
          mode.id,
          async bytes => {
            if (writer) {
              await writer.write(bytes);
            } else {
              memory += bytes.byteLength;
              if (memory > 128 * 1024 ** 2) {
                throw new Error(
                  '此浏览器不支持大文件直接保存。请用最新版 Chrome 或 Edge 在 HTTPS 页面导出。'
                );
              }
              parts.push(bytes);
            }
          },
          update,
          signal
        );
        signal.throwIfAborted();
        if (writer) {
          await writer.close();
          writer = undefined;
        } else {
          downloadBytes(parts, filename);
        }
        setStatus(
          '导出完成：' +
            result.documents +
            ' 个文档对象、' +
            result.attachments +
            ' 个附件。'
        );
      } else if (file) {
        setStatus('正在读取迁移包…');
        const result = await importWorkspaceTransfer(api, file, update, signal);
        onImported();
        setStatus(
          '导入完成：' +
            result.documents +
            ' 个文档对象、' +
            result.attachments +
            ' 个附件。新工作区会在同步后出现。'
        );
      }
      setComplete(true);
    } catch (reason) {
      await writer?.abort().catch(() => undefined);
      if (
        signal.aborted ||
        (reason instanceof DOMException && reason.name === 'AbortError')
      ) {
        setStatus('已取消');
      } else {
        setStatus('');
        setError(
          reason instanceof Error ? reason.message : '迁移未完成，请重试'
        );
      }
    } finally {
      running.current = null;
      setBusy(false);
    }
  }

  return (
    <dialog
      className="private-admin"
      ref={modal}
      aria-labelledby="private-transfer-title"
      onClose={onClose}
      onCancel={event => {
        if (busy) event.preventDefault();
      }}
    >
      <header>
        <h1 id="private-transfer-title">
          {mode.type === 'export' ? '导出迁移包' : '导入迁移包'}
        </h1>
        <button disabled={busy} onClick={() => modal.current?.close()}>
          关闭
        </button>
      </header>
      <section>
        {mode.type === 'export' ? (
          <>
            <p>
              导出「{mode.name}」的 AFFiNE
              原生文档、目录和附件。请等同步完成，并在导出时暂停编辑。
            </p>
            <p>
              迁移包包含笔记和附件，不会加密；不要把它发给无权查看的人。账号密码、登录会话和公开分享链接不会导出。
            </p>
          </>
        ) : (
          <>
            <p>
              目标账号：<strong>{api.account?.login}</strong>
              。迁移包将导入为新的 R2 工作区，不会覆盖已有工作区。
            </p>
            <label>
              选择 AFFiNE 迁移包
              <input
                type="file"
                accept={transferExtension}
                disabled={busy || complete}
                onChange={event => {
                  setFile(event.currentTarget.files?.[0]);
                  setError('');
                }}
              />
            </label>
          </>
        )}
        {status && <p role="status">{status}</p>}
        {error && <p role="alert">{error}</p>}
        {!complete && (
          <div className="private-card-actions">
            <button
              disabled={busy || (mode.type === 'import' && !file)}
              onClick={() => void run()}
            >
              {mode.type === 'export' ? '保存迁移包' : '导入为新工作区'}
            </button>
            {busy && (
              <button onClick={() => running.current?.abort()}>取消迁移</button>
            )}
          </div>
        )}
      </section>
    </dialog>
  );
}
