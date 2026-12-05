import {
  HtmlAdapter,
  titleMiddleware,
} from '@blocksuite/affine/shared/adapters';
import { getAssetName, type Store } from '@blocksuite/affine/store';

import { sanitizeSharedHtml, shareImageType } from './share-document';

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('无法读取文档图片'));
    reader.readAsDataURL(blob);
  });

export async function createSharedSnapshot(page: Store) {
  // Do not expand synced/link previews or use the workspace index in exported HTML.
  const job = page.getTransformer([
    titleMiddleware(page.workspace.meta.docMetas),
  ]);
  const snapshot = job.docToSnapshot(page);
  if (!snapshot) throw new Error('文档尚未加载，稍后再试');
  const { file, assetsIds } = await new HtmlAdapter(
    job,
    page.provider
  ).fromDocSnapshot({
    snapshot: { ...snapshot, meta: { ...snapshot.meta, title: '' } },
    assets: job.assetsManager,
  });
  const images = new Map<string, string>();
  let size = 0;
  for (const id of new Set(assetsIds)) {
    const image = job.assets.get(id);
    if (!image || !shareImageType.test(image.type)) continue;
    size += image.size;
    if (size > 5 * 1024 * 1024) throw new Error('分享图片总计不能超过 5 MiB');
    images.set(
      'assets/' + getAssetName(job.assets, id),
      await blobToDataUrl(image)
    );
  }
  const html = sanitizeSharedHtml(file, images);
  return {
    title: (page.meta?.title || '无标题').slice(0, 1000),
    html: html.trim() || '<p>此页面没有可分享的正文。</p>',
  };
}
