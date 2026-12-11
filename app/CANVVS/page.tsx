import Image from 'next/image';
import localFont from 'next/font/local';
import type { Metadata } from 'next';
import { ReferenceGallery } from '../Collab/ReferenceGallery';
import { StorySequence } from './StorySequence';
import references from './references.json';
import '../Collab/collab.css';
import './canvvs.css';

const helixa = localFont({
  src: '../MTH/Helixa-Bold.otf',
  weight: '700',
  display: 'swap',
});
export const metadata: Metadata = {
  title: 'CANVVS — GIANT',
  robots: { index: false, follow: false },
};

const story = [
  'Two giant, plain white sneakers mysteriously appear in two different parts of the city…',
  'People gather around, wondering… the size of them is mindblowing, and all wonder the same thing.',
  'How the hell did they get there in the first place?',
  'Police arrive, lock the sites, and start investigating. News report, protests start… this site should be for everyone…',
  'Until a team of talented artists manages to break in with buckets of paint…',
  'On a silent night, they paint both shoes at the same time.',
  'Being in different parts of the city each shoe is transformed to a unique cultural work of art.',
  'The next morning, the whole world wakes up to find these wonderful works of art!',
  'Two Giant sneakers have become the staple of the city, and no one can keep the public away from them now…',
];

export default function CanvvsPage() {
  return (
    <main className={`canvvs-page ${helixa.className}`}>
      <header className="canvvs-hero">
        <Image
          src="/CANVVS/hero.png"
          alt="Artists with ladders and paint buckets on a city rooftop at night"
          fill
          priority
          unoptimized
          sizes="100vw"
        />
        <div className="canvvs-hero-brand">
          <h1>GIANT</h1>
          <div className="canvvs-hero-logos" aria-label="Nike x CANVVS">
            <Image
              src="/CANVVS/nike-white.svg"
              alt="Nike"
              width={900}
              height={320}
              unoptimized
              className="canvvs-nike-logo"
            />
            <span aria-hidden="true">×</span>
            <Image
              src="/CANVVS/canvvs-white.svg"
              alt="CANVVS"
              width={1066}
              height={1280}
              unoptimized
              className="canvvs-canvvs-logo"
            />
          </div>
        </div>
        <a
          className="canvvs-scroll-cue"
          href="#giant-story"
          aria-label="Scroll to the story"
        >
          <svg viewBox="0 0 32 40" fill="none" aria-hidden="true">
            <path d="M5 15l11 11 11-11" stroke="currentColor" strokeWidth="2" />
          </svg>
        </a>
      </header>
      <StorySequence passages={story} />
      <section
        className="canvvs-references"
        aria-labelledby="canvvs-references-title"
      >
        <ReferenceGallery
          images={references}
          headingId="canvvs-references-title"
        />
      </section>
    </main>
  );
}
