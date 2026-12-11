'use client';

import Image from 'next/image';
import {
  useCallback,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';

import { ExploreCursor } from '@/components/canvas/ExploreCursor';
import { HeroMotto } from '@/components/canvas/HeroMotto';
import { InquiryProvider } from '@/components/inquiry/InquiryProvider';
import { isUnoptimizedAsset } from '@/lib/content/mediaSrc';
import type { ImageAsset } from '@/types/content';

type TrailImage = ImageAsset & { title: string; label: string };

type TrailItem = {
  id: number;
  image: TrailImage;
  x: number;
  y: number;
  /** Display size that keeps the photograph's own proportions. */
  w: number;
  h: number;
  /** True once the still has started its exit fade. */
  leaving: boolean;
};

const TRAIL_LIMIT = 10;
/** How far the pointer must travel before the next still is laid down. */
const SPAWN_GAP = 72;
/** Longest edge of a still on the band, in px. */
const MAX_EDGE = 320;
/** How long a still holds before it starts to fade out. */
const HOLD_MS = 2200;
/** Length of the exit fade. */
const FADE_MS = 800;

function displaySize(image: TrailImage): { w: number; h: number } {
  const long = Math.max(image.width, image.height) || 1;
  const scale = Math.min(1, MAX_EDGE / long);
  return {
    w: Math.round(image.width * scale),
    h: Math.round(image.height * scale),
  };
}

function TrailBand({ images }: { images: TrailImage[] }) {
  const [trail, setTrail] = useState<TrailItem[]>([]);
  const [cursorLabel, setCursorLabel] = useState(() => images[0]?.label ?? '');
  const last = useRef<{ x: number; y: number } | null>(null);
  const nextIndex = useRef(0);
  const nextId = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>[]>());

  const clearTimers = useCallback((id: number) => {
    const pending = timers.current.get(id);
    if (!pending) {
      return;
    }
    for (const timer of pending) {
      clearTimeout(timer);
    }
    timers.current.delete(id);
  }, []);

  const onMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (images.length === 0) {
        return;
      }
      const { clientX: x, clientY: y } = event;
      const prev = last.current;
      if (prev) {
        const dx = x - prev.x;
        const dy = y - prev.y;
        if (Math.hypot(dx, dy) < SPAWN_GAP) {
          return;
        }
      }
      last.current = { x, y };

      const image = images[nextIndex.current % images.length]!;
      nextIndex.current += 1;
      const { w, h } = displaySize(image);
      const id = nextId.current++;
      setCursorLabel(image.label);

      setTrail((current) => {
        const dropped = current.length >= TRAIL_LIMIT ? current[0] : null;
        if (dropped) {
          clearTimers(dropped.id);
        }
        const next = [...current, { id, image, x, y, w, h, leaving: false }];
        return next.length > TRAIL_LIMIT ? next.slice(-TRAIL_LIMIT) : next;
      });

      const fadeTimer = setTimeout(() => {
        setTrail((current) =>
          current.map((item) =>
            item.id === id ? { ...item, leaving: true } : item,
          ),
        );
      }, HOLD_MS);

      const removeTimer = setTimeout(() => {
        setTrail((current) => current.filter((item) => item.id !== id));
        clearTimers(id);
      }, HOLD_MS + FADE_MS);

      timers.current.set(id, [fadeTimer, removeTimer]);
    },
    [clearTimers, images],
  );

  return (
    <section
      data-hero-band
      data-surface="dark"
      className="@container relative h-dvh w-full cursor-none overflow-hidden bg-black"
      onPointerMove={onMove}
      onPointerLeave={() => {
        last.current = null;
      }}
    >
      <div className="absolute inset-0" aria-hidden>
        {trail.map((item, index) => (
          <span
            key={item.id}
            className="pointer-events-none absolute overflow-hidden rounded-none transition-opacity ease-out"
            style={{
              left: item.x,
              top: item.y,
              width: item.w,
              height: item.h,
              transform: 'translate(-50%, -50%)',
              zIndex: index + 1,
              opacity: item.leaving ? 0 : 1,
              transitionDuration: `${FADE_MS}ms`,
            }}
          >
            <Image
              src={item.image.src}
              alt=""
              width={item.image.width}
              height={item.image.height}
              unoptimized={isUnoptimizedAsset(item.image)}
              className="h-full w-full rounded-none object-cover"
              sizes={`${item.w}px`}
              draggable={false}
            />
          </span>
        ))}
      </div>

      {/* Motto sits above the trail so the type stays readable. */}
      <div className="pointer-events-none absolute inset-0 z-30">
        <HeroMotto tone="paper" action lines={[1, 1]} />
      </div>

      <ExploreCursor label={cursorLabel} />
    </section>
  );
}

export function HeaderTrail({ images }: { images: TrailImage[] }) {
  return (
    <InquiryProvider>
      <main className="min-h-dvh bg-black">
        <TrailBand images={images} />
      </main>
    </InquiryProvider>
  );
}
