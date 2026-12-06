import {
  LitDocEditor,
  LitEdgelessEditor,
  type PageEditor,
} from '@affine/core/blocksuite/editors';
import { EditorOutlineViewer } from '@affine/core/blocksuite/outline-viewer';
import { registerPageFont } from '@affine/core/modules/doc/page-fonts';
import {
  sharedFontStyles,
  type SharedFont,
} from '@affine/core/modules/private-r2/share-font';
import { WorkspaceImpl } from '@affine/core/modules/workspace/impls/workspace';
import type { SurfaceBlockModel } from '@blocksuite/affine/blocks/surface';
import { RefNodeSlotsProvider } from '@blocksuite/affine/inlines/reference';
import { BlockComponent, BlockViewExtension } from '@blocksuite/affine/std';
import { getViewManager } from '@affine/core/blocksuite/manager/view';
import {
  BlockModel,
  BlockSchemaExtension,
  defineBlockSchema,
  type Store,
  Text,
} from '@blocksuite/affine/store';
import { html, literal } from 'lit/static-html.js';
import { createPortal } from 'react-dom';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { applyUpdate, Doc as YDoc } from 'yjs';

import type { ReaderBlock } from './share-reader-blocks';
import type { PublicCanvasElement } from './share-canvas';
import { addNativeReaderDatabase } from './share-reader-database';

const slotFlavour = 'affine:private-share-slot';
const slotTag = 'affine-private-share-slot';
class ShareSlotModel extends BlockModel<{ index: number }> {}
const slotSchema = BlockSchemaExtension(
  defineBlockSchema({
    flavour: slotFlavour,
    props: () => ({ index: 0 }),
    metadata: {
      version: 1,
      role: 'content',
      parent: ['affine:note'],
      children: [],
    },
    toModel: () => new ShareSlotModel(),
  })
);
class ShareSlot extends BlockComponent<ShareSlotModel> {
  override renderBlock() {
    return html`<div
      contenteditable="false"
      data-private-reader-slot=${this.model.props.index}
    ></div>`;
  }
}

function getReadOnlySpecs(mode: 'page' | 'edgeless') {
  const viewManager = getViewManager()
    .config.init()
    .foundation()
    .theme()
    .editorConfig()
    .paragraph(false).value;
  if (!customElements.get(slotTag)) customElements.define(slotTag, ShareSlot);
  return [
    ...viewManager.get(mode),
    BlockViewExtension(slotFlavour, literal`affine-private-share-slot`),
  ];
}

function addReaderBlock(doc: Store, parent: string, block: ReaderBlock) {
  switch (block.kind) {
    case 'embedded':
      break;
    case 'divider':
      doc.addBlock('affine:divider', {}, parent);
      break;
    case 'math':
      doc.addBlock('affine:latex', { latex: block.latex }, parent);
      break;
    case 'database':
      addNativeReaderDatabase(doc, parent, block.data);
      break;
    case 'code':
      doc.addBlock(
        'affine:code',
        { text: new Text(block.text), wrap: true },
        parent
      );
      break;
    case 'table': {
      const order = (index: number) => String(index).padStart(5, '0');
      const rows = Object.fromEntries(
        block.rows.map((_, index) => {
          const rowId = 'row' + index;
          return [rowId, { rowId, order: order(index) }];
        })
      );
      const columns = Object.fromEntries(
        block.rows[0].map((_, index) => {
          const columnId = 'col' + index;
          return [columnId, { columnId, order: order(index) }];
        })
      );
      const cells = Object.fromEntries(
        block.rows.flatMap((row, r) =>
          row.map((cell, c) => [
            'row' + r + ':col' + c,
            { text: new Text(cell) },
          ])
        )
      );
      doc.addBlock('affine:table', { rows, columns, cells }, parent);
      break;
    }
    case 'callout':
    case 'list':
    case 'paragraph': {
      const text = new Text(block.text);
      const id =
        block.kind === 'callout'
          ? doc.addBlock(
              'affine:callout',
              {
                text,
                ...(block.icon
                  ? { icon: { type: 'emoji', unicode: block.icon } }
                  : {}),
              },
              parent
            )
          : block.kind === 'list'
            ? doc.addBlock(
                'affine:list',
                {
                  text,
                  type: block.type,
                  checked: block.checked ?? false,
                  collapsed: block.collapsed ?? false,
                },
                parent
              )
            : doc.addBlock(
                'affine:paragraph',
                { text, type: block.type },
                parent
              );
      // The current callout view renders its child blocks, not the legacy
      // callout text prop still found in older documents.
      if (block.kind === 'callout' && block.text.length)
        doc.addBlock('affine:paragraph', { text: new Text(block.text) }, id);
      for (const child of block.children) addReaderBlock(doc, id, child);
      break;
    }
  }
}

export function createPrivateReaderDoc(
  title: string,
  blocks: readonly ReaderBlock[],
  canvas?: readonly PublicCanvasElement[],
  native?: {
    documentId: string;
    update: Uint8Array;
    relatedDocuments: readonly { id: string; title: string }[];
    readBlob: (id: string) => Promise<Blob | null>;
  }
) {
  // Use a transient workspace without sync or visitor IndexedDB. Raw document
  // data only arrives through an already-authorized share response; blob reads
  // go back through that share's media endpoint.
  const rootDoc = new YDoc();
  const workspace = new WorkspaceImpl({
    id: 'share:' + rootDoc.clientID,
    rootDoc,
    blobSource: native
      ? {
          name: 'private-share',
          readonly: true,
          get: native.readBlob,
          set: async key => key,
          delete: async () => undefined,
          list: async () => [],
        }
      : undefined,
  });
  const dispose = () => {
    workspace.dispose();
    rootDoc.destroy();
  };
  try {
    workspace.meta.initialize();
    if (native) {
      for (const related of native.relatedDocuments) {
        if (related.id === native.documentId) continue;
        workspace.meta.addDocMeta({
          id: related.id,
          title: related.title || '无标题',
          createDate: Date.now(),
          tags: [],
        });
      }
    }
    const collectionDoc = workspace.createDoc(native?.documentId);
    if (native) workspace.meta.setDocMeta(native.documentId, { title });
    if (native) applyUpdate(collectionDoc.spaceDoc, native.update);
    collectionDoc.load();
    const doc = collectionDoc.getStore({ extensions: [slotSchema] });
    doc.load();
    if (native && !canvas?.length) {
      // The shared endpoint has authorized this document and supplied its
      // current Yjs state for the upstream BlockSuite renderer.
    } else if (canvas?.length) {
      const root = doc.addBlock('affine:page', { title: new Text(title) });
      const surfaceId = doc.addBlock('affine:surface', {}, root);
      const surface = doc.getModelById(surfaceId) as SurfaceBlockModel;
      for (const el of canvas) {
        // Projection fields are all optional except type and bounds; exclude
        // undefined values so BlockSuite's own defaults still apply.
        surface.addElement<Record<string, unknown>>({
          ...Object.fromEntries(
            Object.entries(el).filter(([, value]) => value !== undefined)
          ),
          type: el.type,
        });
      }
    } else {
      const root = doc.addBlock('affine:page', { title: new Text(title) });
      doc.addBlock('affine:surface', {}, root);
      const note = doc.addBlock('affine:note', {}, root);
      blocks.forEach((block, index) => {
        if (block.kind === 'embedded')
          doc.addBlock(slotFlavour, { index }, note);
        else addReaderBlock(doc, note, block);
      });
    }
    doc.resetHistory();
    doc.readonly = true;
    return { doc, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}

export default function NativeShareReader({
  title,
  blocks,
  documentId,
  nativeUpdate,
  pageWidth,
  relatedDocuments = [],
  readBlob,
  onOpen,
  font,
  notices,
  fallback,
  loading,
  canvas,
  renderEmbedded,
}: {
  title: string;
  blocks: ReaderBlock[];
  documentId?: string;
  nativeUpdate?: string;
  pageWidth?: 'standard' | 'fullWidth';
  relatedDocuments?: Array<{ id: string; title: string }>;
  readBlob: (id: string) => Promise<Blob | null>;
  onOpen: (id: string, trigger: HTMLElement) => void;
  font?: SharedFont;
  notices?: string[];
  fallback: ReactNode;
  loading: ReactNode;
  canvas?: PublicCanvasElement[];
  renderEmbedded?: (
    block: Extract<ReaderBlock, { kind: 'embedded' }>
  ) => ReactNode;
}) {
  const [doc, setDoc] = useState<Store | null>();
  const editorRef = useRef<PageEditor>(null);
  const [host, setHost] = useState<PageEditor['host']>(null);
  const [slots, setSlots] = useState<HTMLElement[]>([]);
  const mode = canvas?.length ? 'edgeless' : 'page';
  const specs = useMemo(() => getReadOnlySpecs(mode), [mode]);
  const native = useMemo(() => {
    if (!documentId || !nativeUpdate || canvas?.length) return undefined;
    const binary = atob(nativeUpdate);
    const update = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++)
      update[index] = binary.charCodeAt(index);
    return { documentId, update, relatedDocuments, readBlob };
  }, [documentId, nativeUpdate, relatedDocuments, readBlob, canvas]);
  const typography = sharedFontStyles(font);
  useEffect(() => {
    if (!typography.page) return;
    const base = new URL(environment.publicPath || '/', location.href);
    if (base.origin === location.origin && /^https?:$/.test(base.protocol))
      registerPageFont(typography.page, base.href);
  }, [typography.page]);
  useEffect(() => {
    try {
      const model = createPrivateReaderDoc(title, blocks, canvas, native);
      setDoc(model.doc);
      return model.dispose;
    } catch {
      setDoc(null);
      return;
    }
  }, [title, blocks, canvas, native]);
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    let active = true;
    void editor.updateComplete
      .then(() => {
        if (active) {
          setHost(editor.host);
          setSlots(
            Array.from(
              editor.querySelectorAll<HTMLElement>('[data-private-reader-slot]')
            )
          );
        }
      })
      .catch(() => {
        if (active) setDoc(null);
      });
    return () => {
      active = false;
    };
  }, [doc, mode]);
  useEffect(() => {
    if (!host) return;
    const links = host.std.getOptional(RefNodeSlotsProvider)?.docLinkClicked;
    if (!links) return;
    const subscription = links.subscribe(({ pageId, event }) => {
      if (!relatedDocuments.some(document => document.id === pageId)) return;
      event?.preventDefault();
      event?.stopPropagation();
      const target = event?.target;
      onOpen(
        pageId,
        target instanceof HTMLElement
          ? target
          : (editorRef.current ?? document.body)
      );
    });
    return () => subscription.unsubscribe();
  }, [host, relatedDocuments, onOpen]);
  if (doc === undefined) return loading;
  if (doc === null) return fallback;
  return (
    <article
      className={
        'private-share-native affine-page-viewport' +
        (pageWidth === 'fullWidth' ? ' is-full-width' : '')
      }
      data-theme={
        matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
      }
      style={
        {
          '--affine-font-family': typography.family,
          '--affine-font-base': typography.size + 'px',
        } as CSSProperties
      }
    >
      <header className="private-share-native-title">
        <h1>{title}</h1>
        {notices?.length ? (
          <details>
            <summary>有部分内容未包含在分享中</summary>
            <ul>
              {notices.map(notice => (
                <li key={notice}>{notice}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </header>
      {mode === 'page' ? (
        <>
          <LitDocEditor doc={doc} specs={specs} ref={editorRef} />
          <EditorOutlineViewer editor={host} show />
          {renderEmbedded &&
            slots.map(slot => {
              const index = Number(slot.dataset.privateReaderSlot);
              const block = blocks[index];
              return block?.kind === 'embedded'
                ? createPortal(renderEmbedded(block), slot, index)
                : null;
            })}
        </>
      ) : (
        <LitEdgelessEditor
          className="private-share-native-canvas"
          doc={doc}
          specs={specs}
        />
      )}
    </article>
  );
}
