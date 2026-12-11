'use client';

import { useEffect, useRef } from 'react';

import { createGrainRenderer } from '@/lib/film-grain/renderer';
import type { FilmGrainOptions } from '@/lib/film-grain/config';

import styles from './TeamFilm.module.css';

const teamGrain: FilmGrainOptions = {
  stock: '500T',
  grainStrength: [1.2, 1, 1.4],
  softness: 3,
};

export function TeamFilm({
  options = teamGrain,
}: {
  options?: FilmGrainOptions;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    let renderer: ReturnType<typeof createGrainRenderer>;
    try {
      renderer = createGrainRenderer(canvas, options);
    } catch {
      return;
    }
    let request = 0;
    let lastFrame = -1;
    let visible = false;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const tick = (now: number) => {
      const frame = Math.floor((now * 24) / 1000);
      if (
        visible &&
        !document.hidden &&
        video.readyState >= 2 &&
        frame !== lastFrame
      ) {
        try {
          renderer.render(video, reduced.matches ? 0 : frame);
          canvas.style.opacity = '1';
          lastFrame = frame;
        } catch {
          canvas.style.opacity = '0';
          renderer.dispose();
          return;
        }
      }
      request = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
    });
    observer.observe(video);
    request = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(request);
      observer.disconnect();
      renderer.dispose();
      canvas.style.opacity = '0';
    };
  }, [options]);

  return (
    <div className={styles.film}>
      <video
        ref={videoRef}
        src="/team/playback.mp4?v=2"
        poster="/team/playback-poster.webp?v=2"
        aria-label="ThirdKind team film"
        autoPlay
        muted
        loop
        playsInline
        disablePictureInPicture
        disableRemotePlayback
        preload="metadata"
      />
      <canvas
        ref={canvasRef}
        className={styles.grainCanvas}
        aria-hidden="true"
      />
    </div>
  );
}
