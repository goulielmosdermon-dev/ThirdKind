'use client';

import { useEffect, useRef } from 'react';

import { createGrainRenderer } from '@/lib/film-grain/renderer';
import type { FilmGrainOptions } from '@/lib/film-grain/config';

import styles from './TeamFilm.module.css';

const teamGrain: FilmGrainOptions = {
  stock: '500T',
  // Heavier than the stock's own: the grain should read as part of the
  // look, not a texture you have to look for.
  grainStrength: [0.62, 0.55, 0.7],
  // Scanned smaller than 16 mm so each crystal is big enough to see on a
  // Retina screen, where a Super 35 crystal falls below a single pixel.
  gauge: 8000,
  softness: 1,
};

export function TeamFilm({
  options = teamGrain,
}: {
  options?: FilmGrainOptions;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fallbackRef = useRef<HTMLDivElement>(null);

  // A plain noise tile for browsers where the WebGL grain can't run, such as
  // an editor's embedded preview. It stays on until the GPU grain draws.
  useEffect(() => {
    const layer = fallbackRef.current;
    if (!layer) return;
    const size = 256;
    const tile = document.createElement('canvas');
    tile.width = size;
    tile.height = size;
    const context = tile.getContext('2d');
    if (!context) return;
    const pixels = context.createImageData(size, size);
    for (let i = 0; i < pixels.data.length; i += 4) {
      // Sum of three uniforms: a cheap, roughly Gaussian grain.
      const value = ((Math.random() + Math.random() + Math.random()) / 3) * 255;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value;
      pixels.data[i + 3] = 255;
    }
    context.putImageData(pixels, 0, 0);
    layer.style.backgroundImage = `url(${tile.toDataURL()})`;
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const film = canvas.parentElement;
    const gpu = (on: boolean) => {
      canvas.style.opacity = on ? '1' : '0';
      if (film) film.dataset.gpu = on ? 'on' : 'off';
    };
    let renderer: ReturnType<typeof createGrainRenderer> | null = null;
    const build = () => {
      try {
        renderer = createGrainRenderer(canvas, {
          ...options,
          monochrome: true,
        });
      } catch {
        renderer = null;
      }
    };
    build();
    if (!renderer) return;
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
        frame !== lastFrame &&
        renderer
      ) {
        // A failed frame only hides the grain until the next one: the loop
        // keeps running so a passing GPU hiccup doesn't strip it for good.
        try {
          renderer.render(video, reduced.matches ? 0 : frame);
          gpu(true);
          lastFrame = frame;
        } catch {
          gpu(false);
        }
      }
    };
    const tick = () => {
      renderFrame(video.currentTime);
      request = requestAnimationFrame(tick);
    };
    const videoTick: VideoFrameRequestCallback = (_now, metadata) => {
      renderFrame(metadata.mediaTime);
      videoRequest = video.requestVideoFrameCallback(videoTick);
    };
    const onLost = (event: Event) => {
      event.preventDefault();
      gpu(false);
      renderer = null;
    };
    const onRestored = () => {
      build();
      lastFrame = -1;
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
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
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      renderer?.dispose();
      gpu(false);
    };
  }, [options]);

  return (
    <div className={styles.film}>
      <video
        ref={videoRef}
        src="/team/playback-sequence-bw.mp4?v=2560"
        poster="/team/playback-sequence-bw.jpg"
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
      <div
        ref={fallbackRef}
        className={styles.grainFallback}
        aria-hidden="true"
      />
    </div>
  );
}
