'use client';

import { useEffect, useRef } from 'react';

import { createGrainRenderer } from '@/lib/film-grain/renderer';
import type { FilmGrainOptions } from '@/lib/film-grain/config';

import styles from './TeamFilm.module.css';

const teamGrain: FilmGrainOptions = {
  stock: '500T',
  grainStrength: [0.6, 0.5, 0.7],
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
      renderer = createGrainRenderer(canvas, { ...options, monochrome: true });
    } catch {
      return;
    }
    let request = 0;
    let videoRequest = 0;
    let lastFrame = -1;
    let visible = false;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const renderFrame = (mediaTime: number) => {
      const frame = Math.round(mediaTime * 24);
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
          return false;
        }
      }
      return true;
    };
    const tick = () => {
      if (renderFrame(video.currentTime)) request = requestAnimationFrame(tick);
    };
    const videoTick: VideoFrameRequestCallback = (_now, metadata) => {
      if (renderFrame(metadata.mediaTime))
        videoRequest = video.requestVideoFrameCallback(videoTick);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
    });
    observer.observe(video);
    if ('requestVideoFrameCallback' in video)
      videoRequest = video.requestVideoFrameCallback(videoTick);
    else request = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(request);
      if (videoRequest) video.cancelVideoFrameCallback(videoRequest);
      observer.disconnect();
      renderer.dispose();
      canvas.style.opacity = '0';
    };
  }, [options]);

  return (
    <div className={styles.film}>
      <video
        ref={videoRef}
        src="/team/playback-sequence-bw.mp4"
        poster="/team/playback-sequence-bw.png"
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
