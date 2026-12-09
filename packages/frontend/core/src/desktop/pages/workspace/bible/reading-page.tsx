import { useState } from 'react';

import { BibleReader } from './reader';
import * as styles from './reader.css';
import { TenMinutesReader } from './ten-minutes';

type Category = 'bible' | 'ten-minutes';
const categoryKey = 'affine.bible.category.v1';

export function ReadingPage() {
  const [category, setCategory] = useState<Category>(() => {
    try {
      return localStorage.getItem(categoryKey) === 'ten-minutes'
        ? 'ten-minutes'
        : 'bible';
    } catch {
      return 'bible';
    }
  });

  function changeCategory(value: Category) {
    setCategory(value);
    try {
      localStorage.setItem(categoryKey, value);
    } catch {
      // Category switching also works when browser storage is unavailable.
    }
  }

  return (
    <div className={styles.categoryRoot}>
      <nav className={styles.categories} aria-label="读经分类">
        <button
          type="button"
          aria-pressed={category === 'bible'}
          onClick={() => changeCategory('bible')}
        >
          圣经
        </button>
        <button
          type="button"
          aria-pressed={category === 'ten-minutes'}
          onClick={() => changeCategory('ten-minutes')}
        >
          十分钟
        </button>
      </nav>
      <div className={styles.categoryContent}>
        {category === 'bible' ? <BibleReader /> : <TenMinutesReader />}
      </div>
    </div>
  );
}
