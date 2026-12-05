import { accountStorageLogin } from './self-account.mjs';

const bodyLimit = 8 * 1024 * 1024;
const encoder = new TextEncoder();
const shareId = /^[a-f0-9]{32}$/;
const mediaType = /^(?:video\/(?:mp4|webm|ogg)|audio\/(?:mpeg|mp4|ogg|webm|wav|x-wav))$/i;
const validMedia = value => value === undefined || (Array.isArray(value) && value.length <= 100 && value.every(item => item && typeof item.id === 'string' && encoder.encode(item.id).length <= 200 && item.id.length > 0 && !/[\u0000-\u001f]/.test(item.id) && typeof item.name === 'string' && item.name.length <= 300 && typeof item.type === 'string' && mediaType.test(item.type)));
const safeId = value => typeof value === 'string' && value.length > 0 && encoder.encode(value).length <= 200 && !/[\u0000-\u001f]/.test(value);
const validFont = font => font === undefined || (font && ['Sans', 'Serif', 'Mono', 'Custom'].includes(font.family) && (font.size === undefined || (typeof font.size === 'number' && font.size >= 12 && font.size <= 24)) && (font.page === undefined || (typeof font.page === 'string' && /^[a-z0-9-]{1,64}$/.test(font.page))) && (font.custom === undefined || (typeof font.custom === 'string' && /^[\p{L}\p{N} _-]{1,100}$/u.test(font.custom))));
const validEtag = etag => typeof etag === 'string' && etag.length > 0 && etag.length <= 256;
const validChild = child => child && typeof child === 'object' && safeId(child.id) && typeof child.title === 'string' && child.title.length <= 1000 && typeof child.html === 'string' && child.html.trim() !== '' && validMedia(child.media) && validFont(child.font) && (child.etag === undefined || validEtag(child.etag));
const validChildren = children => children === undefined || (Array.isArray(children) && children.length <= 49 && children.every(validChild) && new Set(children.map(child => child.id)).size === children.length);
const cleanMedia = media => media?.length ? { media: media.map(({ id, name, type }) => ({ id, name, type })) } : {};
const publicDocument = ({ title, html, media, font }) => ({ title, html, ...cleanMedia(media), ...(font ? { font: { family: font.family, ...(font.size === undefined ? {} : { size: font.size }), ...(font.page ? { page: font.page } : {}), ...(font.custom ? { custom: font.custom } : {}) } } : {}) });
const snapshotValue = input => ({ ...publicDocument(input), ...(input.children?.length ? { children: input.children.map(child => ({ id: child.id, ...publicDocument(child), ...(child.etag ? { etag: child.etag } : {}) })) } : {}) });
export function shareListMetadata(value) {
  return {
    sourceEtag: value.sourceEtag ?? null,
    snapshotVersion: value.snapshotVersion ?? 0,
    ...(value.presentationKey ? { presentationKey: value.presentationKey } : {}),
    ...(value.snapshot.children?.length ? { dependencies: value.snapshot.children.map(({ id, etag }) => ({ id, etag })) } : {}),
  };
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

  function validSnapshot(input) {
    return (
      input !== null && typeof input === 'object' &&
      typeof input.title === 'string' &&
      input.title.length <= 1000 &&
      typeof input.html === 'string' &&
      input.html.trim() !== '' &&
      validMedia(input.media) &&
      validChildren(input.children) && validFont(input.font) &&
      (input.presentationKey === undefined || (typeof input.presentationKey === 'string' && /^[a-f0-9]{64}$/.test(input.presentationKey)))
    );
  }

  const pointerKey = (owner, workspace, doc) =>
    workspacePrefix(owner, workspace) + 'shares/' + encodeId(doc);
  const lookupKey = id => 'share-links/' + id;
  const notFound = () => reject(404, '分享链接不存在或已取消');
  const conflict = () => reject(409, '分享设置已变化，请重新打开后重试');

  return {
    async manage({ get, put, remove, read, getObject, method, owner, workspace, doc }) {
      if (doc === workspace) reject(400, '不能分享工作区本身');
      const prefix = workspacePrefix(owner, workspace);
      const key = pointerKey(owner, workspace, doc);
      const current = await get(key);
      const active = current?.value.id ? current.value : null;
      const describe = value =>
        value
          ? {
              id: value.id,
              passwordRequired: Boolean(value.password),
              updatedAt: value.updatedAt,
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
      const autoUpdate = method === 'PATCH' && input.autoSnapshot !== undefined;
      if (autoUpdate) {
        if (!active || input.shareId !== active.id) notFound();
        if (active.snapshotVersion >= 6 && !input.autoSnapshot?.presentationKey) conflict();
        if (!validSnapshot(input.autoSnapshot) || typeof input.sourceEtag !== 'string') reject(400, '自动更新参数无效');
        if (input.password !== undefined) reject(400, '自动更新不能修改密码');
        const source = await getObject(prefix + 'docs/' + encodeId(doc));
        if (!source || source.etag !== input.sourceEtag) conflict();
        for (const child of input.autoSnapshot.children ?? []) {
          if (child.id === doc || child.id === workspace || !validEtag(child.etag)) reject(400, '关联文档版本无效');
          const childSource = await getObject(prefix + 'docs/' + encodeId(child.id));
          if (childSource?.etag !== child.etag) conflict();
        }
      }
      if (
        input.password !== undefined &&
        input.password !== null &&
        !validPassword(input.password)
      )
        reject(400, '分享密码至少需要 8 个字符，最多 256 字节');
      if (method === 'PUT' && active?.snapshotVersion >= 6 && !input.presentationKey) conflict();
      if (method === 'PUT' && (!validSnapshot(input) || input.children?.some(child => child.id === doc || child.id === workspace)))
        reject(400, '分享内容无效');
      if (method === 'PATCH' && !active) notFound();

      const id = active?.id ?? crypto.randomUUID().replaceAll('-', '');
      const snapshot =
        method === 'PUT'
          ? snapshotValue(input)
          : autoUpdate
            ? snapshotValue(input.autoSnapshot)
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
        sourceEtag: autoUpdate ? input.sourceEtag : method === 'PATCH' ? active.sourceEtag : undefined,
        snapshotVersion: autoUpdate ? (input.autoSnapshot.presentationKey ? 6 : 5) : method === 'PATCH' ? active.snapshotVersion : input.presentationKey ? 6 : undefined,
        presentationKey: method === 'PUT' ? input.presentationKey : autoUpdate ? input.autoSnapshot.presentationKey : active.presentationKey,
        snapshot,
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
      return describe(next);
    },

    async visit({ get, read, getObject, method, id, mediaId, childId }) {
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
        await Promise.all([ownerActive(), workspaceActive(), get(key), wasDeleted()]);
      if (!ownerIsActive || !workspaceIsActive || current?.value.id !== id || deleted)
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
      const snapshot = current.value.snapshot;
      const children = snapshot.children ?? [];
      const childDeleted = child => get(prefix + 'deleted-docs/' + encodeId(child.id));
      if (mediaId) {
        if (!snapshot.media?.some(item => item.id === mediaId)) {
          const candidates = children.filter(child => child.media?.some(item => item.id === mediaId));
          if (!(await Promise.all(candidates.map(async child => !(await childDeleted(child))))).some(Boolean)) notFound();
        }
        if (await get(prefix + 'deleted-blobs/' + encodeId(mediaId))) notFound();
        const object = await getObject(prefix + 'blobs/' + encodeId(mediaId));
        if (!object || !mediaType.test(object.type ?? '')) notFound();
        if ((await get(key))?.etag !== current.etag || !(await ownerActive()) || !(await workspaceActive()) || (await wasDeleted())) notFound();
        return object;
      }
      if (childId) {
        const child = children.find(item => item.id === childId);
        if (!child || await childDeleted(child)) notFound();
        if ((await get(key))?.etag !== current.etag || !(await ownerActive()) || !(await workspaceActive()) || (await wasDeleted())) notFound();
        return { passwordRequired: false, ...publicDocument(child), relatedIds: children.map(item => item.id) };
      }
      return { passwordRequired: false, ...publicDocument(snapshot), ...(children.length ? { relatedIds: children.map(item => item.id) } : {}) };
    },
  };
}
