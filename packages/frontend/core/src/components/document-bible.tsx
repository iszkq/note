import { IconButton } from '@affine/component';
import { lazy, Suspense, useState } from 'react';
import { createPortal } from 'react-dom';

import { StudyDialog } from '../desktop/pages/workspace/study-picker';
import * as styles from './document-bible.css';
import { ScriptureIcon } from './study-icons';

const BibleReader = lazy(() =>
  import('../desktop/pages/workspace/bible/reader').then(module => ({
    default: module.BibleReader,
  }))
);

export function DocumentBibleButton({ mobile = false }: { mobile?: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <IconButton
        size={mobile ? '24' : '20'}
        aria-label="查找圣经经文"
        aria-haspopup="dialog"
        tooltip="圣经 · 搜索和复制经文"
        icon={<ScriptureIcon width={20} height={20} />}
        onClick={() => setOpen(true)}
      />
      {open &&
        createPortal(
          <StudyDialog
            className={styles.dialog}
            title="圣经经文"
            onClose={() => setOpen(false)}
            dismissOnBackdrop
          >
            <p className={styles.help}>
              按卷章浏览，或输入关键词、经文编号。选好后复制，再粘贴到文档。
            </p>
            <div className={styles.body}>
              <Suspense fallback={<p role="status">正在加载圣经…</p>}>
                <BibleReader compact />
              </Suspense>
            </div>
          </StudyDialog>,
          document.body
        )}
    </>
  );
}
