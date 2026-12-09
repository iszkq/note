import type { DeltaInsert } from '@blocksuite/affine/store';

import {
  sanitizeSharedHtml,
  type SharedMediaReference,
} from './share-document';
import {
  canRenderNativeDatabase,
  type ReaderDatabase,
} from './share-reader-database';

type ReaderWidget = { id: string; kind: string; latex?: string };

type Paragraph = 'text' | 'quote' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
type List = 'bulleted' | 'numbered' | 'todo' | 'toggle';
type TextBlock =
  | { kind: 'paragraph'; type: Paragraph; firstLineIndent?: boolean }
  | { kind: 'list'; type: List; checked?: boolean; collapsed?: boolean }
  | { kind: 'callout'; icon?: string };
type RichBlock = TextBlock & { text: DeltaInsert[]; children: ReaderBlock[] };
export type ReaderBlock =
  | RichBlock
  | { kind: 'divider' }
  | { kind: 'code'; text: string }
  | { kind: 'math'; latex: string }
  | { kind: 'table'; rows: DeltaInsert[][][] }
  | { kind: 'database'; data: ReaderDatabase }
  | { kind: 'embedded'; html: string; mediaIds: string[] };

const marks: ReadonlyMap<string, string> = new Map([
  ['strong', 'bold'],
  ['b', 'bold'],
  ['em', 'italic'],
  ['i', 'italic'],
  ['u', 'underline'],
  ['del', 'strike'],
  ['s', 'strike'],
  ['code', 'code'],
]);
const ignored = (node: Node) =>
  node.nodeType === Node.TEXT_NODE && !node.textContent?.trim();

// Convert only an allowlisted public presentation, never a workspace snapshot.
// Keep unsupported constructs in sandboxed segments in their original position.
export function toReaderBlocks(
  html: string,
  widgets: readonly ReaderWidget[],
  media: readonly SharedMediaReference[] = [],
  linkedIds: readonly string[] = []
): ReaderBlock[] | null {
  const byId = new Map(widgets.map(widget => [widget.id, widget]));
  const template = document.createElement('template');
  template.innerHTML = sanitizeSharedHtml(
    html,
    undefined,
    media,
    undefined,
    undefined,
    { allowed: new Set(linkedIds) },
    undefined,
    { widgets: new Set(byId.keys()) }
  );
  if (template.content.querySelectorAll('*').length > 4000) return null;

  function inline(
    nodes: Iterable<Node>,
    attributes: DeltaInsert['attributes'] = {}
  ) {
    const deltas: DeltaInsert[] = [];
    function visit(
      node: Node,
      attrs: NonNullable<DeltaInsert['attributes']>
    ): boolean {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.textContent)
          deltas.push({ insert: node.textContent, attributes: attrs });
        return true;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return false;
      const element = node as HTMLElement;
      if (element.localName === 'br') {
        deltas.push({ insert: '\n', attributes: attrs });
        return true;
      }
      const mark = marks.get(element.localName);
      if (mark) {
        attrs = { ...attrs, [mark]: true };
      } else if (element.localName !== 'span') {
        return false;
      }
      return Array.from(element.childNodes).every(child => visit(child, attrs));
    }
    return Array.from(nodes).every(node => visit(node, attributes))
      ? deltas
      : null;
  }

  function read(nodes: Iterable<Node>): ReaderBlock[] | null {
    const result: ReaderBlock[] = [];
    const rich = (
      block: TextBlock,
      content: Iterable<Node>,
      children: ReaderBlock[] = []
    ) => {
      const text = inline(content);
      if (!text) return false;
      result.push({ ...block, text, children });
      return true;
    };
    for (const node of nodes) {
      if (ignored(node)) continue;
      if (node.nodeType === Node.TEXT_NODE) {
        if (!rich({ kind: 'paragraph', type: 'text' }, [node])) return null;
        continue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return null;
      const element = node as HTMLElement;
      const tag = element.localName;
      if (tag === 'div' && element.dataset.shareMedia) return null;
      if (tag === 'div' && element.dataset.shareWidget) {
        const widget = byId.get(element.dataset.shareWidget);
        if (widget?.kind === 'database' && canRenderNativeDatabase(widget)) {
          result.push({ kind: 'database', data: widget });
        } else if (
          widget?.kind === 'math' &&
          typeof widget.latex === 'string' &&
          widget.latex.length <= 4000
        ) {
          result.push({ kind: 'math', latex: widget.latex });
        } else {
          return null;
        }
      } else if (tag === 'hr') {
        result.push({ kind: 'divider' });
      } else if (tag === 'pre') {
        result.push({ kind: 'code', text: element.textContent ?? '' });
      } else if (tag === 'p' || /^h[1-6]$/.test(tag) || tag === 'blockquote') {
        const type =
          tag === 'p'
            ? 'text'
            : tag === 'blockquote'
              ? 'quote'
              : (tag as Paragraph);
        const children = Array.from(element.childNodes);
        const quoted =
          type === 'quote' &&
          element.firstElementChild?.localName === 'p' &&
          children.filter(n => !ignored(n)).length === 1;
        if (
          !rich(
            {
              kind: 'paragraph',
              type,
              ...(type === 'text' &&
                element.classList.contains('share-first-line-indent') && {
                  firstLineIndent: true,
                }),
            },
            quoted ? element.firstElementChild!.childNodes : children
          )
        )
          return null;
      } else if (tag === 'ul' || tag === 'ol') {
        if (
          tag === 'ol' &&
          element.hasAttribute('start') &&
          element.getAttribute('start') !== '1'
        )
          return null;
        for (const item of element.children) {
          if (item.localName !== 'li') return null;
          const items = Array.from(item.childNodes);
          const nested = items.findIndex(
            child =>
              child.nodeType === Node.ELEMENT_NODE &&
              ['ul', 'ol', 'p', 'details', 'blockquote', 'pre', 'hr'].includes(
                (child as Element).localName
              )
          );
          const nestedNodes = nested < 0 ? [] : items.splice(nested);
          if (
            !items.length &&
            (nestedNodes[0] as Element | undefined)?.localName === 'p'
          )
            items.push(...Array.from(nestedNodes.shift()!.childNodes));
          const children = read(nestedNodes);
          const text = inline(items);
          if (
            !children ||
            !text ||
            children.some(
              child => child.kind === 'table' || child.kind === 'database'
            )
          )
            return null;
          const marker = text[0]?.insert.slice(0, 2);
          const todo = marker === '☐ ' || marker === '☑ ';
          if (todo) {
            text[0].insert = text[0].insert.slice(2);
            if (!text[0].insert) text.shift();
          }
          result.push({
            kind: 'list',
            type: todo ? 'todo' : tag === 'ol' ? 'numbered' : 'bulleted',
            checked: marker === '☑ ',
            text,
            children,
          });
        }
      } else if (tag === 'details') {
        const [summary, ...body] = Array.from(element.childNodes).filter(
          n => !ignored(n)
        );
        const children = read(body);
        if (
          (summary as Element | undefined)?.localName !== 'summary' ||
          !children ||
          children.some(
            child => child.kind === 'table' || child.kind === 'database'
          ) ||
          !rich(
            {
              kind: 'list',
              type: 'toggle',
              collapsed: !element.hasAttribute('open'),
            },
            summary.childNodes,
            children
          )
        )
          return null;
      } else if (
        tag === 'aside' &&
        element.classList.contains('share-callout')
      ) {
        const [head, ...body] = Array.from(element.childNodes).filter(
          n => !ignored(n)
        );
        const children = read(body);
        if (
          (head as Element | undefined)?.localName !== 'div' ||
          !children ||
          children.some(
            child => child.kind !== 'paragraph' && child.kind !== 'list'
          )
        )
          return null;
        const text = inline(head.childNodes);
        if (!text) return null;
        // The public callout projection prefixes the first line with its emoji.
        const emoji =
          /^(\p{Extended_Pictographic}[\uFE0F\u200D\p{Extended_Pictographic}]*) /u.exec(
            text[0]?.insert ?? ''
          );
        if (emoji) {
          text[0].insert = text[0].insert.slice(emoji[0].length);
          if (!text[0].insert) text.shift();
        }
        result.push({ kind: 'callout', icon: emoji?.[1], text, children });
      } else if (tag === 'table') {
        const table = element as HTMLTableElement;
        if (table.caption || table.tHead || table.tFoot || !table.rows.length)
          return null;
        const rows = [];
        let width = 0;
        for (const row of table.rows) {
          width ||= row.cells.length;
          if (
            !width ||
            row.cells.length !== width ||
            width * table.rows.length > 5000
          )
            return null;
          const cells = [];
          for (const cell of row.cells) {
            if (
              cell.localName !== 'td' ||
              cell.colSpan !== 1 ||
              cell.rowSpan !== 1
            )
              return null;
            const text = inline(cell.childNodes);
            if (!text) return null;
            cells.push(text);
          }
          rows.push(cells);
        }
        result.push({ kind: 'table', rows });
      } else if (
        ['div', 'section', 'article'].includes(tag) &&
        !element.className
      ) {
        const children = read(element.childNodes);
        if (!children) return null;
        result.push(...children);
      } else {
        return null;
      }
    }
    return result;
  }
  const result: ReaderBlock[] = [];
  for (const node of template.content.childNodes) {
    if (ignored(node)) continue;
    const native = read([node]);
    if (native) {
      result.push(...native);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const element = node as HTMLElement;
      const ids = Array.from(
        element.querySelectorAll<HTMLElement>('[data-share-media]')
      )
        .map(child => child.dataset.shareMedia)
        .filter((id): id is string => Boolean(id));
      if (element.dataset.shareMedia) ids.push(element.dataset.shareMedia);
      const last = result.at(-1);
      if (last?.kind === 'embedded') {
        last.html += element.outerHTML;
        last.mediaIds.push(...ids);
      } else {
        result.push({
          kind: 'embedded',
          html: element.outerHTML,
          mediaIds: ids,
        });
      }
    }
  }
  return result.some(block => block.kind !== 'embedded') ? result : null;
}
