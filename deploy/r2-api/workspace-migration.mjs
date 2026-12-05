const maxObjects = 50_000;
const maxEntries = 2 * maxObjects;
const metaIsValid = input =>
  ['documents', 'attachments'].every(
    key =>
      Number.isSafeInteger(input[key]) &&
      input[key] >= 0 &&
      input[key] <= maxObjects
  ) &&
  input.documents >= 1 &&
  input.documents + input.attachments <= maxEntries;

export function isMigrationSection(section) {
  return ['migration', 'migration-docs', 'migration-blobs'].includes(section);
}

// The caller has already checked the current session and scoped these keys to
// its account. Inactive markers are deliberately invisible to normal sync.
export async function migrateWorkspace({
  method,
  section,
  item,
  marker,
  prefix,
  target,
  workspace,
  reject,
  get,
  put,
  list,
  read,
  clear,
  encodeId,
  validObjectId,
  writeObject,
  verifyOwner,
}) {
  const value = workspace?.value;
  const job = value?.migration;
  const active = value?.active;
  if (section === 'migration' && item === undefined) {
    if (method === 'POST') {
      const expected = await read();
      if (!metaIsValid(expected)) reject(400, '迁移包的文件数量无效');
      if (
        workspace ||
        !(await put(
          marker,
          {
            active: false,
            migration: {
              documents: expected.documents,
              attachments: expected.attachments,
            },
          },
          null
        ))
      )
        reject(409, '工作区已存在，请重试导入');
      return { state: 'staging' };
    }
    if (method === 'GET') {
      if (active && value.migrated === true) return { state: 'complete' };
      if (job && !active) return { state: 'staging' };
      if (value?.migrationAborted) return { state: 'aborted' };
      reject(404, '迁移任务不存在');
    }
    if (method === 'DELETE') {
      if (active) reject(409, '工作区已发布，不能取消迁移');
      if (!job && !value?.migrationAborted) reject(404, '迁移任务不存在');
      if (
        job &&
        !(await put(
          marker,
          { active: false, migrationAborted: true },
          workspace.etag
        ))
      )
        reject(409, '迁移任务已变化，请重试');
      await clear(prefix);
      return { state: 'aborted' };
    }
    if (method === 'PATCH') {
      // A retry after the commit response was lost is safe.
      if (active && value.migrated === true) return { state: 'complete' };
      if (!job || active) reject(404, '迁移任务不存在');
      const [documents, blobs] = await Promise.all([
        list(prefix + 'docs/'),
        list(prefix + 'blobs/'),
      ]);
      if (
        documents.length !== job.documents ||
        blobs.length !== job.attachments ||
        !documents.some(
          entry => entry.key === prefix + 'docs/' + encodeId(target)
        )
      )
        reject(409, '迁移文件尚未齐全，未发布工作区');
      await verifyOwner();
      if (
        !(await put(marker, { active: true, migrated: true }, workspace.etag))
      )
        reject(409, '迁移任务已变化，请重试');
      return { state: 'complete' };
    }
    reject(404, '接口不存在');
  }

  if (
    method !== 'PUT' ||
    !['migration-docs', 'migration-blobs'].includes(section) ||
    !validObjectId(item)
  )
    reject(404, '接口不存在');
  if (!job || active) reject(404, '迁移任务不存在');
  const isBlob = section === 'migration-blobs';
  const key = prefix + (isBlob ? 'blobs/' : 'docs/') + encodeId(item);
  await writeObject(key, isBlob, async () => {
    const latest = (await get(marker))?.value;
    if (!latest?.migration || latest.active) reject(409, '迁移任务已关闭');
  });
  // If cancellation won after the second marker check but before the write,
  // rerun the bounded cleanup. Never delete an object after a successful commit.
  if ((await get(marker))?.value?.migrationAborted) {
    await clear(prefix);
    reject(409, '迁移任务已取消');
  }
  return { state: 'staging' };
}
