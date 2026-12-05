export const shareImageType = /^(?:image\/(?:png|jpeg|gif|webp|avif|bmp))$/;
const safeImage =
  /^data:image\/(?:png|jpeg|gif|webp|avif|bmp);base64,[\w+/]+=*$/i;
const elements = new Set(
  'address article aside b blockquote br caption code dd del details div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i ins kbd li mark ol p pre s samp section small span strong sub summary sup table tbody td th thead tfoot tr u ul var'.split(
    ' '
  )
);
const discard = new Set(
  'base embed form frame frameset iframe input link math meta noscript object script select style svg template textarea'.split(
    ' '
  )
);

export type SharedMediaReference = { id: string; name: string; type: string };
export const mediaMarker = (id: string) =>
  `__AFFINE_SHARE_MEDIA_${encodeURIComponent(id)}__`;

// Reconstruct known media URLs rather than trusting arbitrary iframe attributes.
export function safeSharedVideoUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port)
      return;
    const host = url.hostname.toLowerCase();
    let youtubeId: string | null | undefined;
    if (host === 'youtu.be') youtubeId = url.pathname.slice(1);
    else if (
      host === 'www.youtube.com' ||
      host === 'youtube.com' ||
      host === 'www.youtube-nocookie.com'
    ) {
      youtubeId =
        url.pathname === '/watch'
          ? url.searchParams.get('v')
          : /^\/embed\/([A-Za-z0-9_-]{11})$/.exec(url.pathname)?.[1];
    }
    if (youtubeId && /^[A-Za-z0-9_-]{11}$/.test(youtubeId))
      return `https://www.youtube-nocookie.com/embed/${youtubeId}`;
    if (
      host === 'www.bilibili.com' ||
      host === 'bilibili.com' ||
      host === 'player.bilibili.com'
    ) {
      const bv =
        /^\/video\/(BV[A-Za-z0-9]{10})(?:\/|$)/.exec(url.pathname)?.[1] ??
        (url.pathname === '/player.html' ? url.searchParams.get('bvid') : null);
      const av =
        /^\/video\/av([0-9]+)(?:\/|$)/i.exec(url.pathname)?.[1] ??
        (url.pathname === '/player.html' ? url.searchParams.get('aid') : null);
      if (bv && /^BV[A-Za-z0-9]{10}$/.test(bv))
        return `https://player.bilibili.com/player.html?bvid=${bv}&autoplay=0`;
      if (av && /^[0-9]{1,20}$/.test(av))
        return `https://player.bilibili.com/player.html?aid=${av}&autoplay=0`;
    }
  } catch {
    /* Invalid URLs are not embeddable. */
  }
  return undefined;
}

// Parse in an inert template and rebuild only formatting and inline raster images.
export function sanitizeSharedHtml(
  html: string,
  inlineImages?: ReadonlyMap<string, string>,
  media: readonly SharedMediaReference[] = []
) {
  const source = document.createElement('template');
  const output = document.createElement('template');
  source.innerHTML = html;
  const doc = output.content.ownerDocument;
  const allowedMedia = new Map(
    media.map(item => [mediaMarker(item.id), item.id])
  );
  const ids = new Set(media.map(item => item.id));

  function copy(node: Node, parent: Node, depth: number) {
    if (depth > 100) return;
    if (node.nodeType === Node.TEXT_NODE) {
      parent.appendChild(doc.createTextNode(node.textContent ?? ''));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    const tag = element.localName;
    if (element.namespaceURI !== 'http://www.w3.org/1999/xhtml') return;
    const embeddedId =
      tag === 'div' ? element.getAttribute('data-share-media') : null;
    const mediaId =
      embeddedId && ids.has(embeddedId)
        ? embeddedId
        : tag === 'p'
          ? allowedMedia.get(element.textContent ?? '')
          : undefined;
    if (mediaId) {
      const slot = doc.createElement('div');
      slot.setAttribute('data-share-media', mediaId);
      parent.append(slot);
      return;
    }
    if (tag === 'a' || tag === 'iframe') {
      const video = safeSharedVideoUrl(
        element.getAttribute(tag === 'a' ? 'href' : 'src') ?? ''
      );
      if (video) {
        const frame = doc.createElement('iframe');
        frame.setAttribute('src', video);
        frame.setAttribute('title', '视频');
        frame.setAttribute('loading', 'lazy');
        frame.setAttribute('referrerpolicy', 'strict-origin');
        frame.setAttribute(
          'sandbox',
          'allow-scripts allow-same-origin allow-presentation'
        );
        frame.setAttribute(
          'allow',
          'fullscreen; encrypted-media; picture-in-picture'
        );
        frame.setAttribute('allowfullscreen', '');
        parent.append(frame);
        return;
      }
    }
    if (discard.has(tag)) return;
    if (tag === 'img') {
      const src = element.getAttribute('src') ?? '';
      const data = inlineImages ? inlineImages.get(src) : src;
      if (data && safeImage.test(data)) {
        const image = doc.createElement('img');
        image.setAttribute('src', data);
        image.setAttribute('alt', element.getAttribute('alt') ?? '');
        if (element.hasAttribute('title'))
          image.setAttribute('title', element.getAttribute('title') ?? '');
        parent.appendChild(image);
      }
      return;
    }
    const target = elements.has(tag) ? doc.createElement(tag) : parent;
    if (target !== parent) {
      for (const attribute of ['start', 'colspan', 'rowspan']) {
        const value = element.getAttribute(attribute);
        if (value && /^\d{1,4}$/.test(value))
          (target as Element).setAttribute(attribute, value);
      }
      if (tag === 'details') (target as Element).setAttribute('open', '');
      parent.appendChild(target);
    }
    for (const child of element.childNodes) copy(child, target, depth + 1);
  }

  for (const child of source.content.childNodes) copy(child, output.content, 0);
  return output.innerHTML;
}

export function sharedFrameDocument(
  html: string,
  media: readonly SharedMediaReference[] = []
) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; media-src blob:; style-src 'unsafe-inline'; frame-src https://www.youtube-nocookie.com https://player.bilibili.com; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<style>
  :root{color-scheme:light dark}body{font:16px/1.65 system-ui,sans-serif;margin:0;padding:1rem;overflow-wrap:anywhere}
  iframe{display:block;width:100%;aspect-ratio:16/9;border:0;margin:1rem 0}img{display:block;max-width:100%;height:auto;margin:1rem auto}
  .private-shared-media-item{width:100%;margin:1rem 0}.private-shared-media-item video,.private-shared-media-item audio{display:block;width:100%;max-width:100%;border-radius:6px}.private-shared-media-item button{display:flex;width:100%;aspect-ratio:16/9;align-items:center;justify-content:center;background:#1d1d1d;color:white;border:0;border-radius:6px;font:inherit;cursor:pointer}.private-shared-media-item button:disabled{opacity:.65}pre{white-space:pre-wrap;background:rgba(127,127,127,.1);padding:.75rem}
  table{border-collapse:collapse}th,td{border:1px solid #888;padding:.4rem}blockquote{border-inline-start:3px solid #888;padding-inline-start:1rem}figure{margin-inline:0}
</style></head><body>${sanitizeSharedHtml(html, undefined, media)}</body></html>`;
}
