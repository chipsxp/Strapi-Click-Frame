import React, { useState, useEffect } from 'react';
import type { StrapiUser, StrapiPhoto } from '../types/strapi';
import styles from './Navbar.module.css';

interface Props {
  user?: StrapiUser | null;
}

interface CommentNotificationItem {
  documentId: string;
}

interface CommentNotificationsResponse {
  data?: CommentNotificationItem[];
}

interface FollowingFeedResponse {
  data?: StrapiPhoto[];
}

export default function Navbar({ user }: Props) {
  const [query, setQuery] = useState('');
  const [hasNewArt, setHasNewArt] = useState(false);

  useEffect(() => {
    if (!user) return;

    const checkNewArt = async () => {
      if (document.hidden) return;

      if (window.location.pathname === '/dashboard') {
        localStorage.setItem('lastViewedFollowingFeed', new Date().toISOString());
        setHasNewArt(false);
        return;
      }

      try {
        let hasNewComments = false;
        let hasNewPhotos = false;

        let dismissedIds: string[] = [];
        try {
          const stored = localStorage.getItem('dismissed_sizzles');
          if (stored) {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed)) {
              dismissedIds = parsed.filter((item): item is string => typeof item === 'string');
            }
          }
        } catch {
          // Ignore malformed localStorage entries
        }

        // 1. Check unread comment/reply notifications via same-origin SSR proxy
        const notifRes = await fetch('/api/comment-notifications');
        if (notifRes.ok) {
          const notifJson = (await notifRes.json()) as CommentNotificationsResponse;
          if (notifJson.data && notifJson.data.length > 0) {
            hasNewComments = notifJson.data.some(
              (n) => !dismissedIds.includes(`comment_${n.documentId}`)
            );
          }
        }

        // 2. Check new art from followed artists via same-origin SSR proxy
        if (user.following && user.following.length > 0) {
          const res = await fetch('/api/notifications');
          if (res.ok) {
            const json = (await res.json()) as FollowingFeedResponse;
            const latestPhoto = json.data?.[0];
            if (latestPhoto) {
              const lastViewed = localStorage.getItem('lastViewedFollowingFeed');
              const isNewer =
                !lastViewed || new Date(latestPhoto.createdAt) > new Date(lastViewed);
              const isNotDismissed =
                !dismissedIds.includes(latestPhoto.documentId) &&
                !dismissedIds.includes(`photo_${latestPhoto.documentId}`);
              if (isNewer && isNotDismissed) {
                hasNewPhotos = true;
              }
            }
          }
        }

        setHasNewArt(hasNewComments || hasNewPhotos);
      } catch (err) {
        console.error('Failed to check for notifications:', err);
      }
    };

    checkNewArt();
    const interval = setInterval(checkNewArt, 5 * 60 * 1000);
    const handleVisibility = () => {
      if (!document.hidden) checkNewArt();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user]);

  const handleSearch = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    if (query.trim()) {
      window.location.href = `/search?q=${encodeURIComponent(query.trim())}`;
    }
  };

  const toggleTheme = () => {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
  };

  return (
    <nav className={styles.navbar}>
      <div className={styles.left}>
        <a href="/" className={styles.logo}>
          <div className={styles.chips}>
            {user && (
              <span className={styles.chipCount}>
                {user.classic_munch_given_total || 0}
              </span>
            )}
            <span className={styles.potatoChip} title="Classic Chips Given"></span>
            {user && (
              <span className={styles.chipCount}>
                {user.cheddar_munch_balance || 0}
              </span>
            )}
            <span className={styles.cheddarChip} title="Organic Cheddar ready (max 1)"></span>
            {user && user.support_cheddar_balance ? (
              <>
                <span className={styles.chipCount}>{user.support_cheddar_balance}</span>
                <span className={styles.cheddarChip} title="Support Cheddar (private to you)">
                  💛
                </span>
              </>
            ) : null}
          </div>
          <span className={styles.logotext}>Photorium</span>
        </a>
        <button
          type="button"
          className={`${styles.themeSwitch} ${styles.mobileThemeSwitch}`}
          title="Toggle Theme"
          onClick={toggleTheme}
        >
          🌓
        </button>
      </div>
      <div className={styles.center}>
        <form className={styles.searchContainer} onSubmit={handleSearch}>
          <button type="submit" className={styles.searchIconBtn}>
            <span className={styles.searchIcon}>🔍</span>
          </button>
          <input
            type="text"
            placeholder="Photos, people, or groups"
            className={styles.searchInput}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </form>
        <button
          type="button"
          className={`${styles.themeSwitch} ${styles.desktopThemeSwitch}`}
          title="Toggle Theme"
          onClick={toggleTheme}
        >
          🌓
        </button>
        <div className={styles.notificationWrapper}>
          {user ? (
            <a
              href="/dashboard"
              className={styles.navLink}
              onClick={() => {
                localStorage.setItem('lastViewedFollowingFeed', new Date().toISOString());
                setHasNewArt(false);
              }}
            >
              Dashboard
            </a>
          ) : (
            <a href="/login" className={styles.navLink}>
              Log In
            </a>
          )}
          {hasNewArt && (
            <span
              className={styles.notificationDot}
              title="New activity in your stash or followed artists!"
            ></span>
          )}
        </div>
        {!user && (
          <a href="/signup" className={styles.signupBtn}>
            Sign Up
          </a>
        )}
      </div>
      <div className={styles.right}></div>
    </nav>
  );
}
