const editorKey = /^editor:[a-zA-Z0-9_:-]{1,100}$/;
const themeKey = /^theme:(?:light|dark):--[a-zA-Z0-9_-]{1,100}$/;
const maxPreferencesBytes = 64 * 1024;

function validPatch(patch) {
  return (
    patch &&
    typeof patch === 'object' &&
    !Array.isArray(patch) &&
    Object.entries(patch).every(([key, value]) => {
      if (key === 'appearance')
        return ['system', 'light', 'dark'].includes(value);
      if (themeKey.test(key))
        return (
          value === null || (typeof value === 'string' && value.length <= 512)
        );
      if (!editorKey.test(key)) return false;
      if (value === null) return true;
      if (typeof value !== 'string' || value.length > 8192) return false;
      try {
        JSON.parse(value);
        return true;
      } catch {
        return false;
      }
    })
  );
}

export async function accountPreferences({
  account,
  method,
  get,
  put,
  read,
  reject,
}) {
  const key = `data/${account.id}/preferences.json`;
  if (method === 'GET') return (await get(key))?.value ?? {};

  const { changes = {}, defaults = {} } = await read(maxPreferencesBytes);
  if (!validPatch(changes) || !validPatch(defaults))
    reject(400, '偏好设置格式无效');

  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await get(key);
    const next = { ...defaults, ...current?.value, ...changes };
    const encoded = JSON.stringify(next);
    if (new TextEncoder().encode(encoded).length > maxPreferencesBytes)
      reject(413, '偏好设置过大');
    if (encoded === JSON.stringify(current?.value ?? {})) return next;
    if (await put(key, next, current?.etag ?? null)) return next;
  }
  reject(409, '偏好设置已变化，请重试');
}
