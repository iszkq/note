import { useParams, useSearchParams } from 'react-router-dom';

import { Puzzle } from './puzzle';
import { GuestPuzzle } from './puzzle-lobby';
import { readChallenge } from './puzzle-rounds';
import * as styles from './recitation.css';

export function PuzzleRoute({
  roomId,
  search,
  base = window.location.origin + environment.subPath.replace(/\/$/u, ''),
  apiBase = environment.privateR2ApiUrl,
}: {
  roomId?: string;
  search: URLSearchParams;
  base?: string;
  apiBase?: string;
}) {
  return (
    <main className={styles.page}>
      <div className={styles.content}>
        {roomId === 'challenge' ? (
          <Puzzle
            initial={readChallenge(search)}
            base={base}
            apiBase={apiBase}
          />
        ) : roomId && /^[a-f0-9]{24}$/u.test(roomId) ? (
          apiBase ? (
            <GuestPuzzle base={base} apiBase={apiBase} id={roomId} />
          ) : (
            <p>这个站点未启用拼拼乐房间服务。</p>
          )
        ) : (
          <p>这个拼拼乐房间链接无效。</p>
        )}
      </div>
    </main>
  );
}

export function Component() {
  const { roomId } = useParams();
  const [search] = useSearchParams();
  return <PuzzleRoute key={roomId} roomId={roomId} search={search} />;
}
