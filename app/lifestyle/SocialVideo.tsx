'use client';

import Image from 'next/image';
import { useState } from 'react';

import styles from './lifestyle.module.css';

export function SocialVideo() {
  const [liked, setLiked] = useState(false);
  const [burst, setBurst] = useState(0);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [shared, setShared] = useState(false);

  const like = () => {
    setLiked(true);
    setBurst((value) => value + 1);
  };

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setShared(true);
    } catch {
      setShared(false);
    }
  };

  return (
    <div
      className={`${styles.indexImage} ${styles.socialVideo}`}
      onDoubleClick={like}
    >
      <video
        src="/lifestyle/movement/01.mp4"
        poster="/lifestyle/movement/01.webp"
        aria-label="Vertical 9:16 social video reference"
        autoPlay
        loop
        muted
        playsInline
      />
      <div className={styles.socialTop}>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="m15 4-8 8 8 8" />
        </svg>
        For you
      </div>
      <div className={styles.socialActions}>
        <button
          type="button"
          aria-label="Like video"
          aria-pressed={liked}
          onClick={like}
        >
          <svg
            viewBox="0 0 24 24"
            fill={liked ? '#ff365e' : 'none'}
            stroke={liked ? '#ff365e' : 'currentColor'}
            strokeWidth="1.7"
          >
            <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />
          </svg>
          <span>{liked ? '90.1k' : '90k'}</span>
        </button>
        <button
          type="button"
          aria-label="Show comments"
          aria-expanded={commentsOpen}
          onClick={() => setCommentsOpen(!commentsOpen)}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          >
            <path d="M21 11.5a9 9 0 1 0-5.3 8.2L21 21l-1.3-5.3a9 9 0 0 0 1.3-4.2Z" />
          </svg>
          <span>702</span>
        </button>
        <button type="button" aria-label="Copy video link" onClick={share}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          >
            <path d="m22 2-8 20-4-9-9-4 21-7Z M10 13 22 2" />
          </svg>
          <span>{shared ? 'Copied' : '1.2k'}</span>
        </button>
      </div>
      <div className={styles.socialCaption}>
        <div className={styles.socialAvatars} aria-hidden="true">
          {[3, 6].map((image, index) => (
            <span key={image} style={{ animationDelay: `${index * 350}ms` }}>
              <Image
                src={`/lifestyle/interview/${image}.webp`}
                alt=""
                width={40}
                height={40}
              />
              <svg
                className={styles.avatarHeart}
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient
                    id={`avatar-heart-${image}`}
                    x1="0"
                    y1="0"
                    x2="0.5"
                    y2="1"
                  >
                    <stop stopColor="#ff63d5" />
                    <stop offset="0.5" stopColor="#ff3284" />
                    <stop offset="1" stopColor="#ff963c" />
                  </linearGradient>
                </defs>
                <path
                  fill={`url(#avatar-heart-${image})`}
                  d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"
                />
              </svg>
            </span>
          ))}
        </div>
        <strong>@wellness</strong>
        <p>Everyday questions. A new perspective.</p>
      </div>
      {burst > 0 && (
        <div key={burst} className={styles.heartBurst} aria-hidden="true">
          {[0, 1, 2, 3, 4].map((heart) => (
            <span
              key={heart}
              style={{
                animationDelay: `${heart * 85}ms`,
                left: `${20 + heart * 14}%`,
              }}
            >
              ♥
            </span>
          ))}
        </div>
      )}
      {commentsOpen && (
        <div className={styles.socialComments}>
          <button
            type="button"
            onClick={() => setCommentsOpen(false)}
            aria-label="Close comments"
          >
            ×
          </button>
          <strong>Comments</strong>
          <p>Be the first to join the conversation.</p>
        </div>
      )}
    </div>
  );
}
