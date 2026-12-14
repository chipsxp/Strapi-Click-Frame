import React from "react";
import styles from "./ProfileHeader.module.css";
import {
  buildImageKitSrcSet,
  resolvePublicMediaUrl,
  transformImageKitUrl,
} from "../lib/imagekit";

interface ProfileHeaderProps {
  userCount?: number;
  munchingCount?: number;
  photoCount?: number;
  coverImages?: string[];
  avatarImage?: string;
  currentPath?: string;
}

const DEFAULT_COVER_URL =
  "https://images.unsplash.com/photo-1449844908441-8829872d2607?q=80&w=1400&auto=format&fit=crop";
const HERO_WIDTHS = [640, 960, 1280, 1600] as const;
const SLIDE_INTERVAL_MS = 6000;

// Zero-hydration cover crossfade: toggles inline opacity on the stacked cover
// images from a tiny inline script (this component renders as static SSR HTML,
// so no React bundle is added).
const COVER_SLIDESHOW_SCRIPT = `
(function () {
  var root = document.querySelector('[data-cover-slider]');
  if (!root) { return; }
  var slides = root.querySelectorAll('[data-cover-slide]');
  var dots = root.querySelectorAll('[data-cover-dot]');
  if (slides.length < 2) { return; }
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }
  var current = 0;
  function show(index) {
    for (var i = 0; i < slides.length; i++) {
      slides[i].style.opacity = (i === index) ? '1' : '0';
    }
    for (var d = 0; d < dots.length; d++) {
      dots[d].style.opacity = (d === index) ? '1' : '0.4';
    }
    current = index;
  }
  window.setInterval(function () {
    if (document.hidden) { return; }
    show((current + 1) % slides.length);
  }, ${SLIDE_INTERVAL_MS});
})();
`;

export default function ProfileHeader({
  userCount = 0,
  munchingCount = 0,
  photoCount = 0,
  coverImages = [],
  avatarImage = "",
  currentPath = "/",
}: ProfileHeaderProps) {
  const resolvedCovers =
    coverImages.length > 0
      ? coverImages.map((url) => resolvePublicMediaUrl(url, DEFAULT_COVER_URL))
      : [DEFAULT_COVER_URL];
  const hasMultiple = resolvedCovers.length > 1;

  return (
    <div className={styles.container}>
      <div className={styles.cover} data-cover-slider="">
        {resolvedCovers.map((rawUrl, index) => {
          const isActive = index === 0;
          return (
            <img
              key={`cover-${index}`}
              data-cover-slide=""
              src={transformImageKitUrl(rawUrl, "w-1280,c-at_max,q-80,f-auto")}
              srcSet={buildImageKitSrcSet(rawUrl, HERO_WIDTHS, 80)}
              sizes="100vw"
              width={1400}
              height={800}
              fetchPriority={isActive ? "high" : undefined}
              loading={isActive ? "eager" : "lazy"}
              decoding="async"
              alt={isActive ? "Photorium community cover" : `Photorium community cover ${index + 1}`}
              className={styles.coverImg}
              style={{ opacity: isActive ? 1 : 0 }}
            />
          );
        })}

        {hasMultiple && (
          <div className={styles.slideDots} aria-hidden="true">
            {resolvedCovers.map((_, index) => (
              <span
                key={`dot-${index}`}
                data-cover-dot=""
                className={styles.slideDot}
                style={{ opacity: index === 0 ? 1 : 0.4 }}
              />
            ))}
          </div>
        )}

        <div className={styles.overlay}>
          <div className={styles.profileInfo}>
            <div className={styles.avatarContainer}>
              {avatarImage ? (
                <img src={avatarImage} alt="Photorium" className={styles.avatarImg} />
              ) : (
                <div className={styles.avatar}>
                  <span className={styles.potatoChip}></span>
                  <span className={styles.cheddarChip}></span>
                </div>
              )}
            </div>
            <div className={styles.details}>
              <div className={styles.nameRow}>
                <a href="/" style={{ textDecoration: "none", color: "inherit" }}>
                  <h1 className={styles.name}>Photorium</h1>
                </a>
                <a href="/signup" className={styles.followBtn}>
                  Sign Up
                </a>
              </div>
              <div className={styles.statsRow}>
                <span className={styles.username}>Photorium</span>
                <span className={styles.stat}>
                  {userCount.toLocaleString()} Members
                </span>
                <span className={styles.dot}>•</span>
                <span className={styles.stat}>
                  {munchingCount.toLocaleString()} Munching
                </span>
              </div>
            </div>
          </div>
          <div className={styles.rightStats}>
            <span>{photoCount.toLocaleString()} Photos</span>
          </div>
        </div>
      </div>

      <div className={styles.navBar}>
        <div className={styles.navLinks}>
          <a href="/" className={`${styles.navLink} ${currentPath === "/" ? styles.active : ""}`}>
            Galleries
          </a>
          <a href="/hash-brown-hub" className={`${styles.navLink} ${currentPath === "/hash-brown-hub" ? styles.active : ""}`}>
            Hash Brown Hub
          </a>
          <a href="/dashboard" className={`${styles.navLink} ${currentPath === "/dashboard" ? styles.active : ""}`}>
            Your Stash
          </a>
        </div>
      </div>

      {hasMultiple && (
        <script dangerouslySetInnerHTML={{ __html: COVER_SLIDESHOW_SCRIPT }} />
      )}
    </div>
  );
}