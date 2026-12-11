'use client';

import Image from 'next/image';
import { useState } from 'react';

import styles from './lifestyle.module.css';

const episodes = [
  {
    topic: 'Nutrition',
    number: 1,
    title: ['Fuel for', 'the afternoon'],
    src: '/lifestyle/nutrition/poster.webp',
    alt: 'Elle & Vire, In The Raw nutrition reference',
  },
  {
    topic: 'Movement',
    number: 2,
    title: ['Find your', 'everyday rhythm'],
    src: '/lifestyle/movement/13.webp',
    alt: 'Runners silhouetted against a pale monochrome background',
  },
  {
    topic: 'Sleep',
    number: 3,
    title: ['The art of', 'switching off'],
    src: '/lifestyle/sleep/poster.webp',
    alt: 'A woman resting in soft blue evening light',
  },
];

const columns = [
  '1.65fr 1.1fr 0.85fr',
  '0.85fr 1.65fr 1.1fr',
  '1.1fr 0.85fr 1.65fr',
];

export function EpisodePosters() {
  const [selected, setSelected] = useState(0);

  return (
    <section
      className={`${styles.panel} ${styles.episodesPanel}`}
      aria-labelledby="episodes"
    >
      <h2 id="episodes">Episodes</h2>
      <p>
        Three or more episodes, each starting with an everyday question about
        movement, nutrition, sleep, or recovery.
      </p>
      <div
        className={styles.episodePosters}
        style={{ gridTemplateColumns: columns[selected] }}
      >
        {episodes.map((episode, index) => (
          <button
            key={episode.topic}
            type="button"
            className={`${styles.indexImage} ${styles.episodePoster}`}
            aria-pressed={selected === index}
            onMouseEnter={() => setSelected(index)}
            onFocus={() => setSelected(index)}
            onClick={() => setSelected(index)}
          >
            <Image
              src={episode.src}
              alt={episode.alt}
              fill
              sizes="(max-width: 600px) 60vw, 55vw"
            />
            <span className={styles.posterNumber}>
              Episode {episode.number}
            </span>
            <span className={styles.posterCopy}>
              <span className={styles.posterTopic}>{episode.topic}</span>
              <span className={styles.posterTitle}>
                {episode.title.map((line) => (
                  <span key={line}>{line}</span>
                ))}
              </span>
            </span>
            <span className={styles.posterPlay} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="m9 5 11 7-11 7z" />
              </svg>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
