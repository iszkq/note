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

// Parse in an inert template and rebuild only formatting and inline raster images.
export function sanitizeSharedHtml(
  html: string,
  inlineImages?: ReadonlyMap<string, string>
) {
  const source = document.createElement('template');
  const output = document.createElement('template');
  source.innerHTML = html;
  const doc = output.content.ownerDocument;

  function copy(node: Node, parent: Node, depth: number) {
    if (depth > 100) return;
    if (node.nodeType === Node.TEXT_NODE) {
      parent.appendChild(doc.createTextNode(node.textContent ?? ''));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    const tag = element.localName;
    if (
      element.namespaceURI !== 'http://www.w3.org/1999/xhtml' ||
      discard.has(tag)
    )
      return;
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

export function sharedFrameDocument(html: string) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<style>
  :root{color-scheme:light dark}body{font:16px/1.65 system-ui,sans-serif;margin:0;padding:1rem;overflow-wrap:anywhere}
  img{max-width:100%;height:auto}pre{white-space:pre-wrap;background:rgba(127,127,127,.1);padding:.75rem}
  table{border-collapse:collapse}th,td{border:1px solid #888;padding:.4rem}blockquote{border-inline-start:3px solid #888;padding-inline-start:1rem}figure{margin-inline:0}
</style></head><body>${sanitizeSharedHtml(html)}</body></html>`;
}
