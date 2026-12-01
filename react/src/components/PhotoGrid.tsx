import React from 'react';
import type { StrapiPhoto } from '../types/strapi';
import styles from './PhotoGrid.module.css';
import toast from 'react-hot-toast';
import Modal from './Modal';

interface Props {
  photos: StrapiPhoto[];
}

export default function PhotoGrid({ photos }: Props) {
  const [localPhotos, setLocalPhotos] = React.useState(photos);
  const [errorModal, setErrorModal] = React.useState<{ show: boolean; message: string }>({
    show: false,
    message: '',
  });

  const handleMunch = async (photoId: string, type: 'classic' | 'cheddar') => {
    const audio = new Audio('/sfx/crunch.mp3');
    audio.play().catch(() => {});

    setLocalPhotos((prev) =>
      prev.map((p) => {
        if (p.documentId === photoId) {
          return {
            ...p,
            classic_munch_count:
              type === 'classic' ? (p.classic_munch_count || 0) + 1 : p.classic_munch_count,
            cheddar_munch_count:
              type === 'cheddar' ? (p.cheddar_munch_count || 0) + 1 : p.cheddar_munch_count,
          };
        }
        return p;
      })
    );

    const toastId = toast.loading('Munching...');

    try {
      const response = await fetch('/api/give-chip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoId, type }),
      });

      if (response.status === 401) {
        toast.error('Log in to munch art! 🍟', { id: toastId });
        setLocalPhotos(photos);
        return;
      }

      if (!response.ok) {
        const err = (await response.json()) as { error?: string };
        const msg = err.error || 'Munch failed';
        setErrorModal({ show: true, message: msg });
        toast.dismiss(toastId);
        setLocalPhotos(photos);
      } else {
        toast.success(`You gave a ${type} munch!`, { id: toastId });
      }
    } catch (err) {
      console.error(err);
      toast.error('Network error. Munch failed.', { id: toastId });
      setLocalPhotos(photos);
    }
  };

  const getImageUrl = (photo: StrapiPhoto) => {
    if (photo.ik_url) return photo.ik_url;

    const imgData = photo.image;
    if (imgData) {
      const url = imgData.url || imgData.data?.attributes?.url;
      if (url) {
        const publicBase = import.meta.env.PUBLIC_STRAPI_URL || '';
        return url.startsWith('http') ? url : `${publicBase}${url}`;
      }
    }
    return '/favicon.png';
  };

  return (
    <div className={styles.gridContainer}>
      <Modal
        isOpen={errorModal.show}
        onClose={() => setErrorModal({ show: false, message: '' })}
        title="Hold on!"
        message={errorModal.message}
        type="alert"
        confirmText="Got it"
      />

      <div className={styles.masonry}>
        {localPhotos.map((photo, index) => (
          <div
            key={photo.documentId}
            className={styles.item}
            style={{ animationDelay: `${index * 0.05}s` }}
          >
            <div className={styles.card}>
              <a
                href={`/photo/${photo.documentId}`}
                className={styles.mainLink}
                aria-label={photo.title}
              >
                <img src={getImageUrl(photo)} alt={photo.title} loading="lazy" />
              </a>

              <div className={styles.overlay}>
                <div className={styles.overlayTop}>
                  <h3 className={styles.title}>{photo.title}</h3>
                  <p className={styles.author}>
                    by{' '}
                    {photo.author?.username ? (
                      <a
                        href={`/artist/${encodeURIComponent(photo.author.username)}`}
                        className={styles.authorLink}
                      >
                        {photo.author.username}
                      </a>
                    ) : (
                      <span>Anonymous</span>
                    )}
                  </p>
                </div>

                <div className={styles.munchControls}>
                  <button
                    type="button"
                    className={`${styles.munchBtn} ${styles.classic}`}
                    onClick={() => handleMunch(photo.documentId, 'classic')}
                    title="Give a Classic Munch"
                  >
                    <span className={styles.chipIcon}>🍟</span>
                    <span className={styles.count}>{photo.classic_munch_count || 0}</span>
                  </button>

                  <button
                    type="button"
                    className={`${styles.munchBtn} ${styles.cheddar}`}
                    onClick={() => handleMunch(photo.documentId, 'cheddar')}
                    title="Give a Cheddar Munch"
                  >
                    <span className={styles.chipIcon}>🧀</span>
                    <span className={styles.count}>{photo.cheddar_munch_count || 0}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
