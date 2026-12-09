import * as styles from './reader.css';

export function EdgeNavigation({
  label,
  previousLabel,
  nextLabel,
  previousDisabled,
  nextDisabled,
  onPrevious,
  onNext,
}: {
  label: string;
  previousLabel: string;
  nextLabel: string;
  previousDisabled: boolean;
  nextDisabled: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <nav className={styles.edgeNavigation} aria-label={label}>
      <button
        type="button"
        aria-label={previousLabel}
        title={previousLabel}
        disabled={previousDisabled}
        onClick={onPrevious}
      >
        ‹
      </button>
      <button
        type="button"
        aria-label={nextLabel}
        title={nextLabel}
        disabled={nextDisabled}
        onClick={onNext}
      >
        ›
      </button>
    </nav>
  );
}
