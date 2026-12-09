import './page-detail-editor.css';

import { useLiveData, useService } from '@toeverything/infra';
import clsx from 'clsx';
import { useContext, useEffect } from 'react';

import type { AffineEditorContainer } from '../blocksuite/block-suite-editor';
import { BlockSuiteEditor } from '../blocksuite/block-suite-editor';
import { DocService } from '../modules/doc';
import { EditorService } from '../modules/editor';
import { EditorSettingService } from '../modules/editor-setting';
import { PrivateR2Context } from '../modules/private-r2/context';
import { shareFont, sharePageWidth } from '../modules/private-r2/share-font';
import * as styles from './page-detail-editor.css';

declare global {
  // oxlint-disable-next-line no-var
  var currentEditor: AffineEditorContainer | undefined;
}

export type OnLoadEditor = (
  editor: AffineEditorContainer
) => (() => void) | void;

export interface PageDetailEditorProps {
  onLoad?: OnLoadEditor;
  readonly?: boolean;
}

type DocMetaWithHeaderImage = {
  headerImage?: string;
};

const pendingShareUpdates = new WeakMap<object, Promise<void>>();

export const PageDetailEditor = ({
  onLoad,
  readonly,
}: PageDetailEditorProps) => {
  const editor = useService(EditorService).editor;
  const mode = useLiveData(editor.mode$);
  const defaultOpenProperty = useLiveData(editor.defaultOpenProperty$);

  const doc = useService(DocService).doc;
  const docMeta = useLiveData(doc.meta$) as DocMetaWithHeaderImage | null;
  const pageWidth = useLiveData(doc.properties$.selector(p => p.pageWidth));
  const pageFont = useLiveData(doc.properties$.selector(p => p.pageFont));

  const isSharedMode = editor.isSharedMode;
  const shareRequest = useContext(PrivateR2Context)?.shareRequest;
  const editorSetting = useService(EditorSettingService).editorSetting;
  const settings = useLiveData(
    editorSetting.settings$.selector(s => ({
      fontFamily: s.fontFamily,
      customFontFamily: s.customFontFamily,
      fontSize: s.fontSize,
      fullWidthLayout: s.fullWidthLayout,
    }))
  );
  const shareWidth = sharePageWidth(pageWidth, settings.fullWidthLayout);
  const fullWidthLayout = shareWidth.pageWidth === 'fullWidth';
  const appearance = JSON.stringify({
    // If old document metadata isn't present yet, don't clear a published font.
    ...(pageFont !== undefined && { font: shareFont(pageFont, settings) }),
    ...shareWidth,
  });

  useEffect(() => {
    if (!shareRequest || isSharedMode || readonly || mode !== 'page') return;
    let active = true;
    const timer = window.setTimeout(() => {
      const path = `workspaces/${encodeURIComponent(doc.workspace.id)}/shares/${encodeURIComponent(doc.id)}`;
      const prior = pendingShareUpdates.get(doc.record) ?? Promise.resolve();
      pendingShareUpdates.set(
        doc.record,
        prior
          .then(async () => {
            if (!active) return;
            await shareRequest(path, 'PATCH', JSON.parse(appearance));
          })
          .catch(() => {
            // Unshared documents have no pointer. A failed request must not block editing.
          })
      );
    }, 500);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [appearance, doc, isSharedMode, mode, readonly, shareRequest]);

  useEffect(() => {
    editor.doc.blockSuiteDoc.readonly = readonly ?? false;
  }, [editor, readonly]);

  return (
    <>
      {docMeta?.headerImage && (
        <img
          src={docMeta.headerImage}
          alt="Document header"
          style={{
            width: '100%',
            maxHeight: 240,
            objectFit: 'cover',
            borderRadius: 8,
            marginBottom: 12,
          }}
        />
      )}

      <BlockSuiteEditor
        className={clsx(styles.editor, {
          'full-screen': !isSharedMode && fullWidthLayout,
          'is-public': isSharedMode,
        })}
        mode={mode}
        defaultOpenProperty={defaultOpenProperty}
        page={editor.doc.blockSuiteDoc}
        pageFont={pageFont}
        shared={isSharedMode}
        readonly={readonly}
        onEditorReady={onLoad}
      />
    </>
  );
};
