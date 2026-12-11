import Image from 'next/image';
import { Fragment } from 'react';

import { CollabFooter } from '../Collab/CollabFooter';
import { EpisodePosters } from './EpisodePosters';
import { ScrollMotion } from './ScrollMotion';
import btsImages from './bts.json';
import { ReferenceStrip } from './ReferenceStrip';
import { SocialVideo } from './SocialVideo';
import { LandscapeVideo } from './LandscapeVideo';
import styles from './lifestyle.module.css';
import references from './references.json';

import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Wellness Episodic Proposal — ThirdKind',
  robots: { index: false, follow: false },
};

const interviewStills = [
  { height: 731, alt: 'Wide interview shot beside a window and shelves' },
  {
    height: 717,
    alt: 'Seated interview against a dark wall with a warm table lamp',
  },
  { height: 708, alt: 'Close portrait against a bright window' },
  { height: 533, alt: 'Wide interview on an olive sofa beneath green artwork' },
  { height: 800, alt: 'Warm side view of a speaker wearing glasses' },
  { height: 711, alt: 'Softly side-lit close-up of a woman speaking' },
  { height: 710, alt: 'Backlit profile of a smiling interview subject' },
];

const interviewWords = [
  'An athlete',
  'A\u00a0nutritionist',
  'A sleep expert',
  'Cinematic',
  'Real',
  'Organic',
];

const topics = [
  {
    id: 'nutrition',
    title: 'Nutrition',
    episode: 1,
  },
  {
    id: 'movement',
    title: 'Movement',
    episode: 2,
  },
  {
    id: 'sleep',
    title: 'Sleep',
    episode: 3,
  },
] as const;

export default function LifestylePage() {
  return (
    <main className={styles.page}>
      <ScrollMotion />
      <section
        className={`${styles.panel} ${styles.headerPanel}`}
        aria-labelledby="wellness-title"
      >
        <div className={styles.headerBackground} aria-hidden="true">
          <video
            src="/lifestyle/header.mp4"
            poster="/lifestyle/movement/07.webp"
            autoPlay
            muted
            loop
            playsInline
          />
        </div>
        <h1 id="wellness-title" className={styles.openingTitle}>
          <span className={styles.headerWord}>Wellness</span>{' '}
          <span className={styles.serifTitle}>
            <span className={styles.headerWord}>Episodic</span>{' '}
            <span className={styles.headerWord}>Proposal</span>
          </span>
        </h1>
        <a
          href="#episodes"
          className={styles.headerScroll}
          aria-label="Scroll to episodes"
        >
          <svg
            viewBox="0 0 24 32"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 3v25M4 20l8 8 8-8" />
          </svg>
        </a>
      </section>

      <EpisodePosters />

      <section
        className={`${styles.panel} ${styles.interviewPanel}`}
        aria-label="Interview subjects and approach"
      >
        <ul className={styles.interviewIndex} aria-label="Interview references">
          {interviewStills.map(({ alt, height }, index) => (
            <Fragment key={alt}>
              <li className={styles.indexImage}>
                <Image
                  src={`/lifestyle/interview/${index + 1}.webp`}
                  alt={alt}
                  width={960}
                  height={height}
                  sizes="(max-width: 600px) 80vw, (max-width: 1200px) 40vw, 480px"
                />
              </li>
              {interviewWords[index] && (
                <li className={styles.indexWord}>{interviewWords[index]}</li>
              )}
            </Fragment>
          ))}
        </ul>
      </section>

      {topics.map((topic) => {
        const { id, title } = topic;
        const { palette, images } = references[id];

        return (
          <Fragment key={id}>
            <section
              className={`${styles.panel} ${styles.episodeIntro}`}
              aria-labelledby={id}
            >
              <h2 id={id} className={styles.episodeHeading}>
                <span className={styles.episodeLabel}>
                  Episode {topic.episode} ~
                </span>
                {title}
              </h2>
              <ul className={styles.palette} aria-label="Color palette">
                {palette.map((color) => (
                  <li
                    key={color}
                    aria-label={color}
                    title={color}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </ul>
            </section>
            <ReferenceStrip title={title} images={images} />
          </Fragment>
        );
      })}

      <section
        className={`${styles.panel} ${styles.servicePanel}`}
        aria-labelledby="service"
      >
        <h2 id="service">Service</h2>
        <p>
          <a
            href="https://thirdkindcreative.com"
            target="_blank"
            rel="noopener noreferrer"
            className={styles.serviceLink}
          >
            ThirdKind
          </a>{' '}
          will direct and produce the episodes, using a consistent cinematic
          style and storytelling approach to bring the different voices and
          topics together as one series.
        </p>
      </section>
      <ReferenceStrip title="Behind the scenes" images={btsImages} singleRow />

      <section
        className={`${styles.panel} ${styles.deliverablesPanel}`}
        aria-labelledby="deliverables"
      >
        <h2 id="deliverables">Deliverables</h2>
        <p>
          Three complete, finished episodes as part of the beginning of the
          series, delivered in all relevant formats for the appropriate release
          in all channels.
        </p>
        <div className={styles.deliverablesGrid}>
          <SocialVideo />
          <LandscapeVideo />
        </div>
      </section>

      <section
        className={`${styles.panel} ${styles.timelinePanel}`}
        aria-labelledby="timeline"
      >
        <h2 id="timeline">Timeline</h2>
        <ol className={styles.timeline}>
          <li>
            <strong>2 weeks</strong>
            <span>Pre-production</span>
          </li>
          <li>
            <strong>4 days</strong>
            <span>Filming</span>
          </li>
          <li>
            <strong>2 weeks</strong>
            <span>Post-production</span>
          </li>
        </ol>
      </section>

      <CollabFooter centered />
    </main>
  );
}
