'use client';

import Image from 'next/image';
import type { CSSProperties } from 'react';

import { isUnoptimizedAsset, isUnoptimizedSrc } from '@/lib/content/mediaSrc';
import type { ImageAsset } from '@/types/content';

const FIELD =
  'radial-gradient(75% 60% at 50% 48%, #f1f3f2 0%, #e6ece9 55%, #cddbd5 100%)';

const HEARTBEAT =
  'M0 150.8 L12 149.1 L24 149.3 L36 150.3 L48 151.1 L60 150 L74 140 L88 150.2 L100 150 L106 164 L116 30 L126 190 L134 149.8 L152 150 L170 128 L188 151.1 L200 148.9 L212 150.9 L224 149.5 L236 149.1 L248 149.1 L260 150 L274 144.5 L288 149.5 L300 150 L306 157.7 L316 84 L326 172 L334 150.8 L352 150 L370 137.9 L388 149.2 L401 150.2 L414 150.3 L427 149.7 L440 150.1 L454 147.2 L468 148.9 L480 149.3 L486 152.5 L496 128.4 L506 157.2 L514 150.4 L532 149.8 L550 145.6 L568 150.2 L584 149.9 L600 149.5 L600 150.1 L612 149.6 L624 148.3 L636 149.9 L648 150.5 L660 150.5 L672 149.2 L684 148.9 L696 151.3 L708 148.9 L720 149.4 L732 149.7 L744 147.8 L756 149.3 L768 148.9 L780 149.7 L792 149.2 L804 149.3 L816 150.7 L828 148.8 L840 149.1 L852 148.9 L864 148.9 L876 149.1 L888 150.6 L888 150';

function designedKind(src: string): 'heartbeat' | 'ten' | null {
  if (src.includes('corporate-lifeless')) {
    return 'heartbeat';
  }
  if (src.includes('ten-ways')) {
    return 'ten';
  }
  return null;
}

/** Designed covers are set on a pale field, so copy laid over them is dark. */
export function isLightCover(cover: ImageAsset): boolean {
  return designedKind(cover.src) !== null;
}

/**
 * Thought covers that are compositions rather than photographs. Same field
 * for both: a soft green-grey radial, with either a fading heartbeat or a
 * single large figure from the display face.
 */
export function ThoughtCover({
  cover,
  alt,
  fill = false,
  priority = false,
  sizes,
  className,
  style,
}: {
  cover: ImageAsset;
  alt: string;
  fill?: boolean;
  priority?: boolean;
  sizes?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const kind = designedKind(cover.src);
  const frame = fill
    ? 'absolute inset-0'
    : 'relative aspect-[1080/1350] w-full';

  if (kind === 'ten') {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`${frame} flex items-center justify-center overflow-hidden [container-type:size] ${className ?? ''}`}
        style={{ backgroundImage: FIELD, ...style }}
      >
        <span
          className="font-display font-light leading-none text-ink select-none"
          style={{
            fontSize: '60.7cqh',
            letterSpacing: '-0.05em',
            transform: 'translate(-1.85cqw, 5.2cqh)',
          }}
        >
          10
        </span>
      </div>
    );
  }

  if (kind === 'heartbeat') {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`${frame} flex items-center justify-center overflow-hidden ${className ?? ''}`}
        style={{ backgroundImage: FIELD, ...style }}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 888 220"
          fill="none"
          className="h-[16.3%] w-[82.2%]"
          aria-hidden
        >
          <path
            d={HEARTBEAT}
            stroke="#0B0B0B"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }

  if (fill) {
    return (
      <Image
        src={cover.src}
        alt={alt}
        fill
        priority={priority}
        sizes={sizes}
        unoptimized={isUnoptimizedAsset(cover)}
        className={`object-cover ${className ?? ''}`}
        style={style}
      />
    );
  }

  return (
    <Image
      src={cover.src}
      alt={alt}
      width={cover.width}
      height={cover.height}
      priority={priority}
      sizes={sizes}
      quality={95}
      unoptimized={isUnoptimizedSrc(cover.src) || isUnoptimizedAsset(cover)}
      className={`h-auto w-full ${className ?? ''}`}
      style={style}
    />
  );
}
