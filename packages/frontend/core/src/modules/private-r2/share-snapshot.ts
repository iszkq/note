import type { AttachmentBlockModel } from '@blocksuite/affine/model';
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
  const supportedMedia =
    /^(?:video\/(?:mp4|webm|ogg)|audio\/(?:mpeg|mp4|ogg|webm|wav|x-wav))$/i;
  const seen = new Set<string>();
  const media = page
    .getBlocksByFlavour('affine:attachment')
    .flatMap(({ model }) => {
      const { sourceId, name, type } = (model as AttachmentBlockModel).props;
      if (!sourceId || seen.has(sourceId) || !supportedMedia.test(type))
        return [];
      if (
        new TextEncoder().encode(sourceId).length > 200 ||
        [...sourceId].some(char => char.charCodeAt(0) < 32)
      )
        throw new Error('媒体文件标识无效');
      seen.add(sourceId);
      return [
        {
          id: sourceId,
          name: (name || '媒体文件').slice(0, 300),
          type: type.toLowerCase(),
        },
      ];
    });
  if (media.length > 100) throw new Error('分享中的音视频不能超过 100 个');
  return {
    title: (page.meta?.title || '无标题').slice(0, 1000),
    html: html.trim() || '<p>此页面没有可分享的正文。</p>',
    ...(media.length ? { media } : {}),
  };
}
