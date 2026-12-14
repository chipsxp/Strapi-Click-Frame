import React from 'react';
import type { StrapiUser } from '../types/strapi';
import styles from './MunchButtons.module.css';
import toast from 'react-hot-toast';
import Modal from './Modal';

type MunchType = 'classic' | 'cheddar';

interface MunchCounts {
  classic: number;
  cheddar: number;
}

interface Props {
  photoId: string;
  classicCount: number;
  cheddarCount: number;
  user?: StrapiUser | null;
}

const MUNCH_DEBOUNCE_MS = 800;

export default function MunchButtons({ photoId, classicCount, cheddarCount, user }: Props) {
  const [counts, setCounts] = React.useState<MunchCounts>({
    classic: classicCount,
    cheddar: cheddarCount,
  });
  // Last counts confirmed by the server. Reverting to these (instead of the
  // original props) keeps earlier successful munches when a later one fails.
  const confirmedRef = React.useRef<MunchCounts>({
    classic: classicCount,
    cheddar: cheddarCount,
  });
  const lastFireRef = React.useRef<Record<string, number>>({});
  const [errorModal, setErrorModal] = React.useState<{ show: boolean; message: string }>({
    show: false,
    message: '',
  });

  // Resync if the page is re-rendered with fresh server counts.
  React.useEffect(() => {
    const next = { classic: classicCount, cheddar: cheddarCount };
    confirmedRef.current = next;
    setCounts(next);
  }, [classicCount, cheddarCount]);

  const handleMunch = async (type: MunchType) => {
    // "Too much coffee" guard: debounce rapid taps per photo+type so a burst of
    // clicks can't fire multiple requests (and accidentally spend Support Cheddar).
    const fireKey = `${photoId}:${type}`;
    const now = Date.now();
    if (now - (lastFireRef.current[fireKey] || 0) < MUNCH_DEBOUNCE_MS) {
      return;
    }
    lastFireRef.current[fireKey] = now;

    const previous = { ...confirmedRef.current };
    const optimistic: MunchCounts =
      type === 'classic'
        ? { classic: previous.classic + 1, cheddar: previous.cheddar }
        : { classic: previous.classic, cheddar: previous.cheddar + 1 };

    const audio = new Audio('/sfx/crunch.mp3');
    audio.play().catch(() => {});

    setCounts(optimistic);

    const toastId = toast.loading('Munching...');

    try {
      const response = await fetch('/api/give-chip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoId, type }),
      });

      if (response.status === 401) {
        toast.error('Log in to munch art! 🍟', { id: toastId });
        setCounts(previous);
        return;
      }

      if (!response.ok) {
        const err = (await response.json()) as { error?: string };
        const message = err.error || 'Munch failed';
        setErrorModal({ show: true, message });
        toast.dismiss(toastId);
        setCounts(previous);
      } else {
        confirmedRef.current = optimistic;
        toast.success(`You gave a ${type} munch!`, { id: toastId });
      }
    } catch (err) {
      console.error(err);
      toast.error('Network error. Munch failed.', { id: toastId });
      setCounts(previous);
    }
  };

  return (
    <div className={styles.munchButtons}>
      <Modal
        isOpen={errorModal.show}
        onClose={() => setErrorModal({ show: false, message: '' })}
        title="Hold on!"
        message={errorModal.message}
        type="alert"
        confirmText="Got it"
      />

      <button
        type="button"
        className={`${styles.munchButton} ${styles.classic}`}
        onClick={() => handleMunch('classic')}
        title={user ? 'Give a Classic Munch' : 'Log in to munch'}
        aria-label="Give a Classic Munch"
      >
        <span className={styles.icon} aria-hidden="true">🍟</span>
        <span className={styles.count}>{counts.classic}</span>
      </button>

      <button
        type="button"
        className={`${styles.munchButton} ${styles.cheddar}`}
        onClick={() => handleMunch('cheddar')}
        title={user ? 'Give a Cheddar Munch' : 'Log in to munch'}
        aria-label="Give a Cheddar Munch"
      >
        <span className={styles.icon} aria-hidden="true">🧀</span>
        <span className={styles.count}>{counts.cheddar}</span>
      </button>
    </div>
  );
}
