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

export default function ProfileHeader({
  userCount = 0,
  munchingCount = 0,
  photoCount = 0,
  coverImages = [],
  avatarImage = "",
  currentPath = "/",
}: ProfileHeaderProps) {
  const rawCoverUrl =
    coverImages.length > 0
      ? resolvePublicMediaUrl(coverImages[0], DEFAULT_COVER_URL)
      : DEFAULT_COVER_URL;
  const coverUrl = transformImageKitUrl(rawCoverUrl, "w-1280,c-at_max,q-80,f-auto");
  const coverSrcSet = buildImageKitSrcSet(rawCoverUrl, HERO_WIDTHS, 80);

  return (
    <div className={styles.container}>
      <div className={styles.cover}>
        <img
          src={coverUrl}
          srcSet={coverSrcSet}
          sizes="100vw"
          width={1400}
          height={800}
          fetchPriority="high"
          loading="eager"
          decoding="async"
          alt="Photorium community cover"
          className={styles.coverImg}
        />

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
    </div>
  );
}
