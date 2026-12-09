import { type Doc, DocsService } from '@affine/core/modules/doc';
import { loadPageFont } from '@affine/core/modules/doc/page-fonts';
import type { Editor } from '@affine/core/modules/editor';
import { EditorsService } from '@affine/core/modules/editor';
import { FolderPasswordGate } from '@affine/core/modules/organize/folder-password-ui';
import { PrivateR2Context } from '@affine/core/modules/private-r2/context';
import { ViewService } from '@affine/core/modules/workbench/services/view';
import { WorkspaceService } from '@affine/core/modules/workspace';
import { FrameworkScope, useLiveData, useService } from '@toeverything/infra';
import {
  type PropsWithChildren,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
} from 'react';

const useLoadDoc = (pageId: string, bodyReady: boolean) => {
  const currentWorkspace = useService(WorkspaceService).workspace;
  const docsService = useService(DocsService);
  const docRecordList = docsService.list;
  const docListReady = useLiveData(docRecordList.isReady$);
  const docRecord = useLiveData(docRecordList.doc$(pageId));
  const viewService = useService(ViewService);

  const [doc, setDoc] = useState<Doc | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);

  useLayoutEffect(() => {
    if (!docRecord || !bodyReady) {
      return;
    }
    const { doc, release } = docsService.open(pageId);
    setDoc(doc);
    const editor = doc.scope.get(EditorsService).createEditor();
    const unbind = editor.bindWorkbenchView(viewService.view);
    setEditor(editor);
    return () => {
      unbind();
      editor.dispose();
      release();
    };
  }, [bodyReady, docRecord, docsService, pageId, viewService.view]);

  // set sync engine priority target
  useEffect(() => {
    return currentWorkspace.engine.doc.addPriority(pageId, 10);
  }, [currentWorkspace, pageId]);

  const isInTrash = useLiveData(doc?.meta$.map(meta => meta.trash));

  useEffect(() => {
    if (doc && isInTrash) {
      doc.blockSuiteDoc.readonly = true;
    }
  }, [doc, isInTrash]);

  return {
    doc,
    editor,
    docListReady,
    docRecord,
  };
};

/**
 * A common wrapper for detail page for both mobile and desktop page.
 * It only contains the logic for page loading, context setup, but not the page content.
 */
type DetailPageWrapperProps = PropsWithChildren<{
  pageId: string;
  skeleton: ReactNode;
  notFound: ReactNode;
  canAccess?: boolean;
}>;

export const DetailPageWrapper = (props: DetailPageWrapperProps) => (
  <FolderPasswordGate pageId={props.pageId}>
    <DetailPageContent key={props.pageId} {...props} />
  </FolderPasswordGate>
);

const DetailPageContent = ({
  pageId,
  children,
  skeleton,
  notFound,
  canAccess,
}: DetailPageWrapperProps) => {
  const workspace = useService(WorkspaceService).workspace;
  const loadDocument = useContext(PrivateR2Context)?.loadDocument;
  const [result, setResult] = useState<'ready' | 'missing' | 'error'>();
  const [attempt, setAttempt] = useState(0);
  const { doc, editor, docListReady, docRecord } = useLoadDoc(
    pageId,
    !loadDocument || result === 'ready'
  );
  const hasRecord = !!docRecord;
  const savedFont = useLiveData(docRecord?.property$('pageFont'));

  useLayoutEffect(() => {
    if (!savedFont || canAccess === false) return;
    // Start before fetching/syncing the document body.
    void loadPageFont(
      savedFont,
      new URL(environment.publicPath || '/', location.href).href
    ).catch(() => {});
  }, [canAccess, savedFont]);

  useEffect(() => {
    if (!loadDocument || canAccess === false || !hasRecord) return;
    let active = true;
    loadDocument(workspace.id, pageId).then(
      found => {
        if (active) setResult(found ? 'ready' : 'missing');
      },
      () => {
        if (active) setResult('error');
      }
    );
    return () => {
      active = false;
    };
  }, [attempt, canAccess, hasRecord, loadDocument, pageId, workspace.id]);

  if (loadDocument && hasRecord && canAccess !== false && result !== 'ready') {
    if (!result) return skeleton;
    return (
      <div style={{ padding: 24 }}>
        <p role="alert">
          {result === 'missing'
            ? 'R2 暂无这篇文档的正文。'
            : '读取文档失败，请检查网络后重试。'}
        </p>
        <button
          onClick={() => {
            setResult(undefined);
            setAttempt(value => value + 1);
          }}
        >
          重试
        </button>
      </div>
    );
  }
  // if sync engine has been synced and the page is null, show 404 page.
  if (docListReady && !doc) {
    return notFound;
  }

  if (canAccess === undefined || !doc || !editor) {
    return skeleton;
  } else if (!canAccess) {
    return notFound;
  }

  return (
    <FrameworkScope scope={doc.scope}>
      <FrameworkScope scope={editor.scope}>{children}</FrameworkScope>
    </FrameworkScope>
  );
};
