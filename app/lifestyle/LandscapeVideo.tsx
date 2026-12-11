'use client';

import { useEffect, useRef, useState } from 'react';

import styles from './lifestyle.module.css';

const duration = 142;

function timestamp(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

export function LandscapeVideo() {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(true);
  const [time, setTime] = useState(0);

  useEffect(() => {
    let frame = 0;
    let previous: number | undefined;
    const update = (now: number) => {
      const elapsed = previous === undefined ? 0 : (now - previous) / 1000;
      previous = now;
      if (
        videoRef.current &&
        !videoRef.current.paused &&
        document.visibilityState === 'visible'
      ) {
        setTime((current) => (current + Math.min(elapsed, 0.1)) % duration);
      }
      frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, []);

  const togglePlayback = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().catch(() => setPlaying(false));
    else video.pause();
  };

  return (
    <div
      ref={containerRef}
      className={`${styles.indexImage} ${styles.landscapePlayer}`}
    >
      <video
        ref={videoRef}
        src="/lifestyle/movement/sequence.mp4"
        poster="/lifestyle/movement/08.webp"
        aria-label="Landscape 16:9 format reference"
        autoPlay
        loop
        muted={muted}
        playsInline
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onLoadedMetadata={(event) => {
          event.currentTarget.playbackRate = 0.5;
        }}
      />
      <div className={styles.playerTitle}>Episode 2. Movement</div>
      <div className={styles.playerControls}>
        <div
          className={styles.progressTrack}
          style={{
            background: `linear-gradient(to right, #f13232 ${(time / duration) * 100}%, #e5e5e5 ${(time / duration) * 100}%)`,
          }}
        >
          <input
            aria-label="Seek landscape video"
            type="range"
            min="0"
            max={duration}
            step="0.05"
            value={time}
            onChange={(event) => {
              const value = Number(event.target.value);
              const video = videoRef.current;
              if (video && Number.isFinite(video.duration)) {
                video.currentTime = (value / duration) * video.duration;
              }
              setTime(value);
            }}
          />
        </div>
        <div className={styles.playerButtons}>
          <button
            type="button"
            onClick={togglePlayback}
            aria-label={playing ? 'Pause' : 'Play'}
          >
            {playing ? (
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <rect x="4" y="6" width="6" height="12" rx="0.5" />
                <rect x="14" y="6" width="6" height="12" rx="0.5" />
              </svg>
            ) : (
              '▶'
            )}
          </button>
          <button
            type="button"
            onClick={() => setMuted(!muted)}
            aria-label={muted ? 'Unmute' : 'Mute'}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
            >
              <path d="m11 5-6 4H2v6h3l6 4V5Z" />
              {muted ? (
                <path d="m16 9 6 6m0-6-6 6" />
              ) : (
                <path d="M15 8c3 2 3 6 0 8m3-11c5 4 5 10 0 14" />
              )}
            </svg>
          </button>
          <span>
            {timestamp(time)} / {timestamp(duration)}
          </span>
          <button
            className={styles.fullscreenButton}
            type="button"
            aria-label="Fullscreen"
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen();
              else void containerRef.current?.requestFullscreen();
            }}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
            >
              <path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
