import { Button, Tooltip, useConfirmModal } from "@affine/component";
import type {
  PrivateR2Context,
  R2SyncAudit,
} from "@affine/core/modules/private-r2/context";
import { type ContextType, useEffect, useState } from "react";

import { BlobManagementPanel } from "./blob-management";
import * as style from "./private-storage.css";

const categories = [
  {
    key: "documents",
    label: "文档与目录",
    description: "包含笔记正文、目录结构和工作区设置。",
    color: "#4c78df",
  },
  {
    key: "attachments",
    label: "图片与附件",
    description: "可检查并选择清理当前工作区未使用的附件。",
    color: "#169b84",
  },
  {
    key: "shares",
    label: "分享快照",
    description: "取消选中的公开链接以释放快照空间，不会删除原笔记。",
    color: "#a077dc",
  },
  {
    key: "system",
    label: "系统与临时数据",
    description: "同步记录、删除标记或未完成迁移数据，由服务管理。",
    color: "#8a98aa",
  },
] as const;

type Usage = Record<
  (typeof categories)[number]["key"],
  { count: number; bytes: number }
> & { total: number };
type Breakdown = { account: Usage; workspace: Usage };
type SharedItem = { id: string; docId: string; title?: string; bytes?: number };
type Connection = NonNullable<ContextType<typeof PrivateR2Context>>;
const format = (bytes: number) => {
  const power =
    bytes > 0
      ? Math.min(4, Math.max(0, Math.floor(Math.log(bytes) / Math.log(1024))))
      : 0;
  return (
    new Intl.NumberFormat(undefined, {
      maximumFractionDigits: power ? 1 : 0,
    }).format(bytes / 1024 ** power) +
    " " +
    ["B", "KiB", "MiB", "GiB", "TiB"][power]
  );
};
const errorMessage = (reason: unknown, fallback: string) =>
  reason instanceof Error ? reason.message : fallback;

export function PrivateStoragePanel({
  connection,
  workspaceId,
}: {
  connection: Connection;
  workspaceId: string;
}) {
  const {
    shareRequest: request,
    requestSync,
    syncReady,
    auditWorkspace,
  } = connection;
  const [scope, setScope] = useState<"account" | "workspace">("account");
  const [details, setDetails] = useState<Breakdown>();
  const [error, setError] = useState("");
  const [audit, setAudit] = useState<R2SyncAudit>();
  const [auditError, setAuditError] = useState("");
  const [auditing, setAuditing] = useState(false);
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const [expanded, setExpanded] = useState<"attachments" | "shares">();
  const [shares, setShares] = useState<SharedItem[]>();
  const [shareError, setShareError] = useState("");
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const { openConfirmModal } = useConfirmModal();
  const path = "workspaces/" + encodeURIComponent(workspaceId) + "/shares";
  const usage = details?.[scope];
  const reload = () => setRevision((value) => value + 1);

  useEffect(() => {
    let current = true;
    request<Breakdown>(
      "me/storage-details?workspace=" + encodeURIComponent(workspaceId),
    ).then(
      (result) => {
        if (current) {
          setDetails(result);
          setError("");
        }
      },
      (reason) => {
        if (current) setError(errorMessage(reason, "无法读取 R2 存储用量"));
      },
    );
    return () => {
      current = false;
    };
  }, [request, revision, workspaceId]);

  useEffect(() => {
    if (expanded !== "shares") return;
    let current = true;
    request<SharedItem[]>(path + "?include=details").then(
      (result) => {
        if (!current) return;
        setShares(result);
        setShareError("");
        const keys = new Set(result.map((item) => item.docId));
        setSelection(
          (previous) => new Set([...previous].filter((id) => keys.has(id))),
        );
      },
      (reason) => {
        if (current) setShareError(errorMessage(reason, "无法读取分享清单"));
      },
    );
    return () => {
      current = false;
    };
  }, [expanded, path, request, revision]);

  async function auditCloud() {
    if (!auditWorkspace || auditing) return;
    setAuditing(true);
    setAudit(undefined);
    setAuditError("");
    try {
      setAudit(await auditWorkspace(workspaceId));
      reload();
    } catch (reason) {
      setAuditError(errorMessage(reason, "无法核对当前工作区"));
    } finally {
      setAuditing(false);
    }
  }

  function manage(type: "attachments" | "shares") {
    setNotice("");
    if (expanded === type) {
      setExpanded(undefined);
      return;
    }
    setScope("workspace");
    setExpanded(type);
  }

  function revoke() {
    if (!selection.size || busy) return;
    const items = [...selection];
    openConfirmModal({
      title: "取消 " + items.length + " 项公开分享？",
      children: "这些分享链接将失效；文档和附件原件仍在工作区内。",
      confirmText: "取消分享",
      cancelText: "返回",
      confirmButtonOptions: { variant: "error" },
      onConfirm: async () => {
        setBusy(true);
        setNotice("");
        const failed: string[] = [];
        try {
          for (const id of items) {
            try {
              await request(path + "/" + encodeURIComponent(id), "DELETE");
            } catch {
              failed.push(id);
            }
          }
          setSelection(new Set(failed));
          setNotice(
            failed.length
              ? "已取消 " +
                  (items.length - failed.length) +
                  " 项，" +
                  failed.length +
                  " 项失败，可重试。"
              : "已取消选中的分享，原笔记未改动。",
          );
          reload();
        } finally {
          setBusy(false);
        }
      },
    });
  }

  return (
    <section className={style.panel} aria-label="R2 存储用量">
      <div className={style.summary}>
        <div>
          <div className={style.eyebrow}>R2 云端存储</div>
          <h2 className={style.heading}>
            {scope === "account" ? "账号已用总量" : "工作区已用总量"}
          </h2>
          <p className={style.muted}>
            只统计已同步到 R2 的数据，不含浏览器离线缓存。
          </p>
        </div>
        <strong className={style.total}>
          {usage ? format(usage.total) : "—"}
        </strong>
      </div>
      <div className={style.toolbar}>
        <div className={style.scope} role="group" aria-label="统计范围">
          <button
            type="button"
            aria-pressed={scope === "account"}
            onClick={() => setScope("account")}
          >
            整个账号
          </button>
          <button
            type="button"
            aria-pressed={scope === "workspace"}
            onClick={() => setScope("workspace")}
          >
            当前工作区
          </button>
        </div>
        <div className={style.buttons}>
          <Button type="button" onClick={requestSync} disabled={busy}>
            立即同步
          </Button>
          <Button type="button" onClick={reload} disabled={busy}>
            刷新用量
          </Button>
          {auditWorkspace && (
            <Button
              type="button"
              onClick={() => void auditCloud()}
              disabled={busy || auditing}
            >
              {auditing ? "正在核对…" : "核对 R2"}
            </Button>
          )}
        </div>
      </div>
      <p className={style.muted} role="status">
        {connection.syncMessage}
      </p>
      {!usage && !error && (
        <p className={style.muted} role="status">
          正在读取用量…
        </p>
      )}
      {error && (
        <p role="alert" className={style.error}>
          {error}
        </p>
      )}
      {usage && (
        <>
          <div className={style.bar} role="group" aria-label="各类数据用量">
            {categories
              .filter((item) => usage[item.key].bytes > 0)
              .map((item) => {
                const part = usage[item.key];
                const percent = part.bytes / usage.total;
                const label =
                  item.label +
                  " · " +
                  format(part.bytes) +
                  " · " +
                  (percent < 0.001
                    ? "<0.1%"
                    : (percent * 100).toFixed(1) + "%");
                return (
                  <Tooltip
                    key={item.key}
                    content={label}
                    rootOptions={{ delayDuration: 150 }}
                  >
                    <button
                      className={style.segment}
                      type="button"
                      aria-label={label}
                      style={{
                        flexGrow: percent * 100,
                        backgroundColor: item.color,
                      }}
                    />
                  </Tooltip>
                );
              })}
          </div>
          <ul className={style.rows}>
            {categories.map((item) => (
              <li className={style.row} key={item.key}>
                <span
                  className={style.dot}
                  style={{ backgroundColor: item.color }}
                />
                <div className={style.rowTitle}>
                  <strong>{item.label}</strong>
                  <p className={style.muted}>{item.description}</p>
                </div>
                <div className={style.quantity}>
                  <strong>{format(usage[item.key].bytes)}</strong>
                  <small>{usage[item.key].count} 个对象</small>
                </div>
                <div className={style.action}>
                  {item.key === "attachments" || item.key === "shares" ? (
                    <Button
                      type="button"
                      aria-expanded={expanded === item.key}
                      disabled={busy}
                      onClick={() =>
                        manage(item.key as "attachments" | "shares")
                      }
                    >
                      {expanded === item.key
                        ? "收起"
                        : item.key === "attachments"
                          ? "检查附件"
                          : "管理分享"}
                    </Button>
                  ) : (
                    <span className={style.muted}>保留</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {auditError && (
        <p role="alert" className={style.error}>
          {auditError}
        </p>
      )}
      {audit && (
        <div className={style.manage} role="status">
          <h3>当前工作区 · R2 对账</h3>
          <p className={style.muted}>
            云端实查：{audit.documents} 个文档对象、{audit.attachments}{" "}
            个附件对象
            {audit.bytes === null ? "" : "，合计 " + format(audit.bytes)}。
          </p>
          <p>
            {audit.changedDuringCheck
              ? "核对期间文档发生变化，请暂停编辑后重试。"
              : audit.missingDocuments ||
                  audit.outdatedDocuments ||
                  audit.missingAttachments
                ? "未对齐：" +
                  audit.missingDocuments +
                  " 个文档缺失、" +
                  audit.outdatedDocuments +
                  " 个文档版本待对齐、" +
                  audit.missingAttachments +
                  " 个附件缺失或大小不符。"
                : "当前设备已知的文档版本与附件已在云端对齐。"}
          </p>
          <p className={style.muted}>
            依据本项目绑定的 R2 对象列表，不以 Cloudflare
            桶总览数字判断同步状态。
          </p>
          {audit.attachmentIssues?.length ? (
            <details>
              <summary>查看异常附件（最多 50 项）</summary>
              <ul>
                {audit.attachmentIssues.map((item) => (
                  <li key={item.id} style={{ overflowWrap: "anywhere" }}>
                    <strong>
                      {item.reason === "deleted"
                        ? "R2 有删除记录"
                        : item.reason === "size"
                          ? "大小不符"
                          : "R2 缺少原件"}
                    </strong>
                    {" · "}
                    {item.local ? "本浏览器仍有原件" : "本浏览器未找到原件"}
                    <div>
                      附件 ID：<code>{item.id}</code>
                    </div>
                    {item.documents.length > 0 && (
                      <div>
                        引用：
                        {item.documents
                          .map((doc) => doc.title || doc.id)
                          .join("、")}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      )}
      {notice && (
        <p role="status" className={style.muted}>
          {notice}
        </p>
      )}
      {expanded === "attachments" && (
        <div className={style.manage}>
          <h3>未使用的附件</h3>
          <p className={style.muted}>
            可以扫描未发现引用的附件。为保护原件，暂不开放批量清理。
          </p>
          {!syncReady && (
            <p role="status">正在同步；清理前会重新核对附件引用。</p>
          )}
          <BlobManagementPanel
            beforeDelete={async () => {
              throw new Error("保护原件期间暂停 R2 批量清理，仍可检查附件。");
            }}
            preserve={async () => {
              const active = await request<{ mediaIds?: string[] }[]>(
                path + "?include=media",
              );
              return new Set(active.flatMap((item) => item.mediaIds ?? []));
            }}
          />
        </div>
      )}
      {expanded === "shares" && (
        <div className={style.manage}>
          <h3>当前工作区的公开分享</h3>
          {shareError && (
            <p role="alert" className={style.error}>
              {shareError}
            </p>
          )}
          {!shares && !shareError && <p role="status">正在读取分享…</p>}
          {shares?.length === 0 && (
            <p className={style.muted}>没有公开分享。</p>
          )}
          {Boolean(shares?.length) && (
            <>
              <div className={style.toolbar}>
                <Button
                  type="button"
                  onClick={() =>
                    setSelection(
                      selection.size === shares!.length
                        ? new Set()
                        : new Set(shares!.map((item) => item.docId)),
                    )
                  }
                  disabled={busy}
                >
                  {selection.size === shares!.length ? "取消全选" : "全选"}
                </Button>
                <Button
                  type="button"
                  disabled={busy || !selection.size}
                  onClick={revoke}
                >
                  取消选中分享（{selection.size}）
                </Button>
              </div>
              <ul className={style.shareRows}>
                {shares!.map((item) => (
                  <li key={item.docId}>
                    <label>
                      <input
                        type="checkbox"
                        checked={selection.has(item.docId)}
                        disabled={busy}
                        onChange={(event) => {
                          const checked = event.currentTarget.checked;
                          setSelection((previous) => {
                            const next = new Set(previous);
                            if (checked) next.add(item.docId);
                            else next.delete(item.docId);
                            return next;
                          });
                        }}
                      />
                      <span>{item.title || item.docId}</span>
                    </label>
                    {typeof item.bytes === "number" && (
                      <small>{format(item.bytes)}</small>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
