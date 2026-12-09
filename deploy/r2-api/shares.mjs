import { accountStorageLogin } from './self-account.mjs';
import {
  liveFileType,
  liveImageType,
  livePdfType,
  liveWorkspaceDirectory,
  projectLivePage,
} from './live-share.mjs';

const bodyLimit = 8 * 1024 * 1024;
const encoder = new TextEncoder();
const shareId = /^[a-f0-9]{32}$/;
const imageType = /^image\/(?:png|jpeg|gif|webp|avif|bmp)$/i;
const validFont = font =>
  font === undefined ||
  (font &&
    ['Sans', 'Serif', 'Mono', 'Custom'].includes(font.family) &&
    (font.size === undefined ||
      (typeof font.size === 'number' && font.size >= 12 && font.size <= 24)) &&
    (font.page === undefined ||
      (typeof font.page === 'string' && /^[a-z0-9-]{1,64}$/.test(font.page))) &&
    (font.custom === undefined ||
      (typeof font.custom === 'string' &&
        /^[\p{L}\p{N} _-]{1,100}$/u.test(font.custom))));
const validPageWidth = value =>
  value === undefined || value === 'standard' || value === 'fullWidth';

function readPreference(preferences, key) {
  const value = preferences?.[`editor:${key}`];
  if (typeof value !== 'string') return;
  try {
    return JSON.parse(value);
  } catch {
    return;
  }
}

export function resolveShareAppearance(live, preferences) {
  const size = readPreference(preferences, 'fontSize');
  const fullWidth = readPreference(preferences, 'fullWidthLayout');
  return {
    font: typeof size === 'number' && size >= 12 && size <= 24
      ? { ...(live.font ?? { family: 'Sans' }), size }
      : live.font,
    pageWidth:
      (live.inheritWidth === true || live.pageWidth === undefined) &&
      typeof fullWidth === 'boolean'
        ? (fullWidth ? 'fullWidth' : 'standard')
        : live.pageWidth,
  };
}
export function shareMediaIds(snapshot) {
  return [
    ...new Set(
      [snapshot, ...(snapshot?.children ?? [])].flatMap(document =>
        (document?.media ?? []).map(item => item.id)
      )
    ),
  ];
}

export function shareListMetadata(value) {
  return {
    ...(value.live ? { mode: 'live' } : {}),
    sourceEtag: value.sourceEtag ?? null,
    snapshotVersion: value.snapshotVersion ?? 0,
    ...(value.presentationKey
      ? { presentationKey: value.presentationKey }
      : {}),
    ...(value.snapshot.children?.length
      ? {
          dependencies: value.snapshot.children.map(({ id, etag }) => ({
            id,
            etag,
          })),
        }
      : {}),
  };
}

export async function compactLegacyShareSnapshots({ get, put, list, prefix }) {
  const entries = await list(prefix + 'shares/');
  let compacted = 0;
  for (let index = 0; index < entries.length; index += 16) {
    const results = await Promise.all(
      entries.slice(index, index + 16).map(async entry => {
        const current = await get(entry.key);
        const value = current?.value;
        if (!value?.id || value.live || !value.snapshot) return false;
        const {
          sourceEtag: _sourceEtag,
          snapshotVersion: _snapshotVersion,
          presentationKey: _presentationKey,
          ...retained
        } = value;
        return put(entry.key, { ...retained, snapshot: {} }, current.etag);
      })
    );
    compacted += results.filter(Boolean).length;
  }
  return compacted;
}

const validPassword = password =>
  typeof password === 'string' &&
  password.length >= 8 &&
  encoder.encode(password).length <= 256;

async function derivePassword(password, salt) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const hash = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: encoder.encode(salt),
      iterations: 100_000,
    },
    key,
    256
  );
  return Array.from(new Uint8Array(hash), byte =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

async function hashPassword(password) {
  const salt = crypto.randomUUID();
  return { salt, hash: await derivePassword(password, salt) };
}

function matches(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++)
    difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}

export function createShareHandler({
  reject,
  accountKey,
  workspacePrefix,
  registryPrefix,
  encodeId,
}) {
  const attempts = new Map();
  let pending = 0;

  const pointerKey = (owner, workspace, doc) =>
    workspacePrefix(owner, workspace) + 'shares/' + encodeId(doc);
  const lookupKey = id => 'share-links/' + id;
  const notFound = () => reject(404, '分享链接不存在或已取消');
  const conflict = () => reject(409, '分享设置已变化，请重新打开后重试');

  async function liveReader({
    get,
    getLiveDoc,
    prefix,
    workspace,
    document,
    unpublished = false,
  }) {
    const problem = () =>
      unpublished
        ? reject(409, '文档尚未完整同步，或不是可实时分享的页面')
        : notFound();
    const root = await getLiveDoc(prefix + 'docs/' + encodeId(workspace));
    if (!root) return problem();
    let directory;
    try {
      directory = liveWorkspaceDirectory(root);
    } catch {
      return problem();
    }
    directory.delete(workspace);
    if (!directory.has(document)) return problem();
    return async (
      id,
      allowedLinks,
      includeCanvas = false,
      includeNative = false
    ) => {
      if (
        !directory.has(id) ||
        (await get(prefix + 'deleted-docs/' + encodeId(id)))
      )
        return problem();
      const bytes = await getLiveDoc(prefix + 'docs/' + encodeId(id));
      if (!bytes) return problem();
      try {
        return projectLivePage(bytes, {
          directory,
          title: directory.get(id).title,
          allowedLinks,
          excludedIds: [id],
          includeCanvas,
          includeNative,
        });
      } catch {
        return problem();
      }
    };
  }

  return {
    async manage({
      get,
      put,
      remove,
      read,
      getObject,
      getLiveDoc,
      method,
      owner,
      workspace,
      doc,
    }) {
      if (doc === workspace) reject(400, '不能分享工作区本身');
      const prefix = workspacePrefix(owner, workspace);
      const key = pointerKey(owner, workspace, doc);
      const current = await get(key);
      let active = current?.value.id ? current.value : null;
      if (method === 'GET' && active && !active.live && active.snapshot) {
        const {
          sourceEtag: _sourceEtag,
          snapshotVersion: _snapshotVersion,
          presentationKey: _presentationKey,
          ...retained
        } = active;
        const compacted = { ...retained, snapshot: {} };
        if (await put(key, compacted, current.etag)) active = compacted;
      }
      const describe = value =>
        value
          ? {
              id: value.id,
              passwordRequired: Boolean(value.password),
              updatedAt: value.updatedAt,
              ...(value.live
                ? {
                    mode: 'live',
                    includeLinks: value.live.includeLinks,
                    ...(value.live.inheritWidth !== undefined
                      ? { inheritWidth: value.live.inheritWidth }
                      : {}),
                    ...(value.live.includeCanvas
                      ? { includeCanvas: true }
                      : {}),
                    ...(value.live.pageWidth
                      ? { pageWidth: value.live.pageWidth }
                      : {}),
                  }
                : {}),
            }
          : null;

      if (method === 'GET') return describe(active);
      if (method === 'DELETE') {
        if (active) {
          if (!(await put(key, {}, current.etag))) conflict();
          await remove(lookupKey(active.id));
        }
        return null;
      }
      if (method !== 'PUT' && method !== 'PATCH') reject(404, '接口不存在');
      if (await get(prefix + 'deleted-docs/' + encodeId(doc)))
        reject(410, '文档已永久删除');
      const input = await read(bodyLimit);
      const publishingLive = method === 'PUT' && input.mode === 'live';
      if (method === 'PATCH' && input.autoSnapshot !== undefined)
        reject(400, '静态快照分享已停用，请重新发布实时分享');
      if (
        input.password !== undefined &&
        input.password !== null &&
        !validPassword(input.password)
      )
        reject(400, '分享密码至少需要 8 个字符，最多 256 字节');
      if (method === 'PUT' && !publishingLive) reject(400, '仅支持实时分享');
      if (method === 'PATCH' && !active) notFound();

      let live;
      let livePage;
      if (publishingLive) {
        if (
          typeof input.includeLinks !== 'boolean' ||
          (input.includeCanvas !== undefined &&
            typeof input.includeCanvas !== 'boolean') ||
          !validFont(input.font) ||
          !validPageWidth(input.pageWidth) ||
          (input.inheritWidth !== undefined && typeof input.inheritWidth !== 'boolean')
        )
          reject(400, '实时分享设置无效');
        const readLive = await liveReader({
          get,
          getLiveDoc,
          prefix,
          workspace,
          document: doc,
          unpublished: true,
        });
        livePage = await readLive(
          doc,
          input.includeLinks ? undefined : new Set(),
          input.includeCanvas === true
        );
        live = {
          includeLinks: input.includeLinks,
          font: input.font,
          ...(input.pageWidth ? { pageWidth: input.pageWidth } : {}),
          ...(input.inheritWidth !== undefined ? { inheritWidth: input.inheritWidth } : {}),
          ...(input.includeCanvas === true ? { includeCanvas: true } : {}),
        };
      } else if (method === 'PATCH') {
        live = active.live;
        if (input.font !== undefined || input.pageWidth !== undefined || input.inheritWidth !== undefined) {
          if (!live) notFound();
          if (!validFont(input.font) || !validPageWidth(input.pageWidth) ||
              (input.inheritWidth !== undefined && typeof input.inheritWidth !== 'boolean')) {
            reject(400, '分享显示设置无效');
          }
          live = {
            ...live,
            ...(input.font !== undefined ? { font: input.font } : {}),
            ...(input.pageWidth !== undefined ? { pageWidth: input.pageWidth } : {}),
            ...(input.inheritWidth !== undefined ? { inheritWidth: input.inheritWidth } : {}),
          };
          if (input.password === undefined && JSON.stringify(live) === JSON.stringify(active.live)) {
            return describe(active);
          }
        }
      }
      const id = active?.id ?? crypto.randomUUID().replaceAll('-', '');
      const snapshot = publishingLive
        ? { title: livePage.title }
        : active.snapshot;
      const password =
        input.password === undefined
          ? (active?.password ?? null)
          : input.password === null
            ? null
            : await hashPassword(input.password);
      const next = {
        id,
        password,
        updatedAt: new Date().toISOString(),
        sourceEtag: method === 'PATCH' ? active.sourceEtag : undefined,
        snapshotVersion:
          method === 'PATCH' ? active.snapshotVersion : undefined,
        presentationKey:
          method === 'PATCH' ? active.presentationKey : undefined,
        snapshot,
        ...(live ? { live } : {}),
      };
      if (
        !active &&
        !(await put(
          lookupKey(id),
          {
            login: accountStorageLogin(owner),
            ownerId: owner.id,
            workspace,
            doc,
          },
          null
        ))
      )
        conflict();
      let written;
      try {
        written = await put(key, next, current?.etag ?? null);
      } finally {
        if (!written && !active) await remove(lookupKey(id));
      }
      if (!written) conflict();
      return {
        ...describe(next),
        ...(livePage?.notices.length ? { notices: livePage.notices } : {}),
      };
    },

    async visit({
      get,
      read,
      getObject,
      getLiveDoc,
      method,
      id,
      mediaId,
      childId,
      mediaDoc,
      native = false,
    }) {
      if (!shareId.test(id) || (method !== 'GET' && method !== 'POST'))
        notFound();
      const link = (await get(lookupKey(id)))?.value;
      if (!link) notFound();
      const { login, ownerId, workspace, doc } = link;
      const workspaceActive = async () =>
        (await get(registryPrefix({ id: ownerId }) + workspace))?.value.active;
      const ownerActive = async () => {
        const owner = (await get(accountKey(login)))?.value;
        return owner?.enabled && owner.id === ownerId;
      };
      const prefix = workspacePrefix({ id: ownerId }, workspace);
      const wasDeleted = () => get(prefix + 'deleted-docs/' + encodeId(doc));
      const key = pointerKey({ id: ownerId }, workspace, doc);
      const [ownerIsActive, workspaceIsActive, current, deleted] =
        await Promise.all([
          ownerActive(),
          workspaceActive(),
          get(key),
          wasDeleted(),
        ]);
      if (
        !ownerIsActive ||
        !workspaceIsActive ||
        current?.value.id !== id ||
        deleted
      )
        notFound();
      if (current.value.password) {
        if (method === 'GET') {
          if (mediaId || childId) reject(401, '请输入分享密码');
          return { passwordRequired: true };
        }
        const { password } = await read();
        if (!validPassword(password)) reject(401, '分享密码不正确');
        const now = Date.now();
        for (const [key, attempt] of attempts) {
          if (attempt.until <= now) attempts.delete(key);
        }
        const previous = attempts.get(id);
        const attempt = previous ?? { count: 0, until: now + 60_000 };
        if (
          attempt.count >= 10 ||
          pending >= 4 ||
          (!previous && attempts.size >= 2048)
        )
          reject(429, '尝试次数过多，请稍后再试');
        attempts.set(id, attempt);
        attempt.count++;
        pending++;
        try {
          const verifier = current.value.password;
          if (
            !matches(
              await derivePassword(password, verifier.salt),
              verifier.hash
            )
          )
            reject(401, '分享密码不正确');
        } finally {
          pending--;
        }
        attempts.delete(id);
        if ((await get(key))?.etag !== current.etag) conflict();
        if (
          !(await ownerActive()) ||
          !(await workspaceActive()) ||
          (await wasDeleted())
        )
          notFound();
      }
      if (current.value.live) {
        const preferences = mediaId ? undefined :
          get(`data/${ownerId}/preferences.json`).catch(() => null);
        const readLive = await liveReader({
          get,
          getLiveDoc,
          prefix,
          workspace,
          document: doc,
        });
        const source = await readLive(
          doc,
          current.value.live.includeLinks ? undefined : new Set(),
          !mediaId && !childId && current.value.live.includeCanvas === true,
          native
        );
        const targetId = childId ?? (mediaId ? mediaDoc : undefined) ?? doc;
        const allowedDocuments = new Set([doc, ...source.links]);
        if (current.value.live.includeLinks) {
          const pending = [...source.links];
          for (
            let index = 0;
            index < pending.length && allowedDocuments.size < 50;
            index++
          ) {
            const linked = await readLive(pending[index]);
            for (const next of linked.links) {
              if (allowedDocuments.has(next)) continue;
              allowedDocuments.add(next);
              pending.push(next);
              if (allowedDocuments.size >= 50) break;
            }
          }
        }
        if (targetId !== doc && !allowedDocuments.has(targetId)) notFound();
        const page =
          targetId === doc
            ? source
            : await readLive(
                targetId,
                new Set(allowedDocuments),
                false,
                native
              );
        let result;
        if (mediaId) {
          const grant = page.media.find(item => item.id === mediaId);
          if (
            !grant ||
            (await get(prefix + 'deleted-blobs/' + encodeId(mediaId)))
          )
            notFound();
          const object = await getObject(prefix + 'blobs/' + encodeId(mediaId));
          const type = object?.type?.toLowerCase() ?? '';
          const attachment = grant.type === liveFileType;
          if (
            !object ||
            (!attachment &&
              !(grant.type === liveImageType
                ? imageType.test(type)
                : type === grant.type))
          )
            notFound();
          result = attachment
            ? { ...object, attachment, type: liveFileType }
            : grant.type === livePdfType
              ? { ...object, attachment: true }
              : object;
        } else {
          const appearance = resolveShareAppearance(
            current.value.live, (await preferences)?.value
          );
          result = {
            passwordRequired: false,
            live: true,
            title: page.title,
            html: page.html,
            widgets: page.widgets,
            notices: page.notices,
            ...appearance,
            media: page.media.map(item => ({
              ...item,
              ...(targetId === doc ? {} : { documentId: targetId }),
            })),
            relatedIds: page.links,
            ...(native
              ? {
                  documentId: targetId,
                  nativeUpdate: page.nativeUpdate,
                  relatedDocuments: page.relatedDocuments,
                }
              : {}),
            ...(page.canvas?.length ? { canvas: page.canvas } : {}),
          };
        }
        if (
          (await get(key))?.etag !== current.etag ||
          !(await ownerActive()) ||
          !(await workspaceActive()) ||
          (await wasDeleted()) ||
          (targetId !== doc &&
            (await get(prefix + 'deleted-docs/' + encodeId(targetId))))
        )
          notFound();
        return result;
      }
      reject(410, '静态快照分享已停用，请重新发布实时分享');
    },
  };
}
