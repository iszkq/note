import {
  HtmlAdapter,
  titleMiddleware,
} from '@blocksuite/affine/shared/adapters';
import {
  type BlockSnapshot,
  getAssetName,
  type Store,
} from '@blocksuite/affine/store';

import { databaseMarker } from './share-database';
import {
  mediaMarker,
  sanitizeSharedHtml,
  type SharedMediaReference,
  shareImageType,
} from './share-document';
import { type SharedFont } from './share-font';

export async function createSharedSnapshot(
  page: Store,
  options?: {
    eligible: ReadonlySet<string>;
    font: SharedFont;
    links: Set<string>;
  }
) {
  // Only references emitted by the HTML adapter or visible database rows are followed.
  const referenceBase = options
    ? 'https://share-doc.invalid/' + crypto.randomUUID()
    : undefined;
  const job = page.getTransformer([
    titleMiddleware(page.workspace.meta.docMetas),
    ({ adapterConfigs }) => {
      if (referenceBase) adapterConfigs.set('docLinkBaseUrl', referenceBase);
    },
  ]);
  const snapshot = job.docToSnapshot(page);
  if (!snapshot) throw new Error('文档尚未加载，稍后再试');
  const { blocks, media, databases } = prepareInlineMediaSnapshot(
    snapshot.blocks,
    options?.eligible
  );
  const { file, assetsIds } = await new HtmlAdapter(
    job,
    page.provider
  ).fromDocSnapshot({
    snapshot: { ...snapshot, blocks, meta: { ...snapshot.meta, title: '' } },
    assets: job.assetsManager,
  });
  const images = new Map<string, SharedMediaReference>();
  for (const id of new Set(assetsIds)) {
    const image = job.assets.get(id);
    const type = image?.type.toLowerCase() ?? '';
    if (!shareImageType.test(type)) continue;
    if (
      !id ||
      new TextEncoder().encode(id).length > 200 ||
      /[\x00-\x1f]/.test(id)
    )
      throw new Error('图片文件标识无效');
    const source = 'assets/' + getAssetName(job.assets, id);
    images.set(source, { id, type, name: '图片' });
  }
  if (images.size > 1000) throw new Error('单个分享文档最多包含 1000 张图片');
  const references = [
    ...new Map(
      [...images.values(), ...media].map(item => [item.id, item])
    ).values(),
  ];
  // Resolve only references actually present in the shared database rows.
  const titles = new Map(
    page.workspace.meta.docMetas.map(meta => [meta.id, meta.title || '无标题'])
  );
  const html = sanitizeSharedHtml(
    file,
    undefined,
    references,
    databases,
    titles,
    options && {
      allowed: options.eligible,
      base: referenceBase,
      found: options.links,
    },
    images
  );
  return {
    title: (page.meta?.title || '无标题').slice(0, 1000),
    html: html.trim() || '<p>此页面没有可分享的正文。</p>',
    ...(references.length ? { media: references } : {}),
    ...(options ? { font: options.font } : {}),
  };
}

/** Replace supported attachment blocks with inert markers before HTML conversion. */
export function prepareInlineMediaSnapshot(
  root: BlockSnapshot,
  eligible?: ReadonlySet<string>
) {
  const supported =
    /^(?:video\/(?:mp4|webm|ogg)|audio\/(?:mpeg|mp4|ogg|webm|wav|x-wav))$/i;
  const references = new Map<string, SharedMediaReference>();
  const databases = new Map<string, BlockSnapshot>();
  const convert = (block: BlockSnapshot): BlockSnapshot => {
    if (
      /^affine:embed-(?:edgeless-)?(?:linked|synced)-doc$/.test(
        block.flavour
      ) &&
      typeof block.props.pageId === 'string' &&
      eligible?.has(block.props.pageId)
    ) {
      return {
        ...block,
        flavour: 'affine:paragraph',
        props: {
          type: 'text',
          text: {
            '$blocksuite:internal:text$': true,
            delta: [
              {
                insert: '文档引用',
                attributes: {
                  reference: { type: 'LinkedPage', pageId: block.props.pageId },
                },
              },
            ],
          },
        },
        children: [],
      };
    }
    if (
      block.flavour === 'affine:database' &&
      Array.isArray(block.props.views)
    ) {
      const view = block.props.views[0] as { mode?: string } | undefined;
      if (view && (view.mode === 'calendar' || view.mode === 'kanban')) {
        const marker = databaseMarker(block.id);
        databases.set(marker, block);
        return {
          ...block,
          flavour: 'affine:paragraph',
          props: {
            type: 'text',
            text: {
              '$blocksuite:internal:text$': true,
              delta: [{ insert: marker }],
            },
          },
          children: [],
        };
      }
    }
    const { sourceId, name, type } = block.props;
    if (
      block.flavour === 'affine:attachment' &&
      typeof sourceId === 'string' &&
      sourceId &&
      typeof type === 'string' &&
      supported.test(type)
    ) {
      if (
        new TextEncoder().encode(sourceId).length > 200 ||
        [...sourceId].some(char => char.charCodeAt(0) < 32)
      )
        throw new Error('媒体文件标识无效');
      if (!references.has(sourceId))
        references.set(sourceId, {
          id: sourceId,
          name: (typeof name === 'string' && name ? name : '媒体文件').slice(
            0,
            300
          ),
          type: type.toLowerCase(),
        });
      return {
        ...block,
        flavour: 'affine:paragraph',
        props: {
          type: 'text',
          text: {
            '$blocksuite:internal:text$': true,
            delta: [{ insert: mediaMarker(sourceId) }],
          },
        },
        children: [],
      };
    }
    return { ...block, children: block.children.map(convert) };
  };
  const blocks = convert(root);
  if (references.size > 100) throw new Error('分享中的音视频不能超过 100 个');
  return { blocks, media: [...references.values()], databases };
}
