'use client';

import Image from 'next/image';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

import { useFramed } from '@/components/mobile/MobileChrome';
import { ServicesFaq } from '@/components/sheet/ServicesFaq';
import { ServicesVenn } from '@/components/sheet/ServicesVenn';
import { ServicesHands } from '@/components/sheet/ServicesHands';
import { Sheet } from '@/components/sheet/Sheet';
import { TeamBio } from './TeamBio';
import { TeamFilm } from './TeamFilm';
import { useMobileSpotlight } from '@/lib/chrome/useMobileSpotlight';
import { isUnoptimizedSrc } from '@/lib/content/mediaSrc';
import { MOTION } from '@/lib/motion/tokens';
import { EDITORIAL_LINE } from '@/lib/type/display';
import type {
  AboutSection,
  Faq,
  ImageAsset,
  PortableText,
  ProcessStep,
  ServiceOffering,
  ServicesLede,
} from '@/types/content';

const PROCESS_INTRO = 'From brief to delivery, with the numbers kept honest.';

function TeamPortrait({
  member,
  cellClass,
  mobile,
  spotlighted,
  index,
  setNode,
  open,
  onToggle,
  onClose,
  side,
}: {
  member: { name: string; role: string; portrait: ImageAsset };
  cellClass: string;
  mobile: boolean;
  spotlighted: boolean;
  index: number;
  setNode: (index: number, node: HTMLElement | null) => void;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  side?: 'left' | 'right';
}) {
  const reduced = useReducedMotion() ?? false;
  const [hover, setHover] = useState(false);
  // An open bio holds the name and role up on the portrait it belongs to.
  const active = open || (mobile ? spotlighted : hover);

  const copy = {
    off: { transition: { staggerChildren: 0 } },
    on: { transition: { staggerChildren: reduced ? 0 : 0.07 } },
  };
  const line = {
    off: { y: '110%', transition: { duration: MOTION.reduced } },
    on: {
      y: '0%',
      transition: {
        duration: reduced ? MOTION.reduced : 0.55,
        ease: MOTION.easeOut,
      },
    },
  };
  const tag = {
    off: {
      opacity: 0,
      y: reduced ? 0 : 6,
      transition: { duration: MOTION.reduced },
    },
    on: {
      opacity: 1,
      y: 0,
      transition: {
        duration: reduced ? MOTION.reduced : 0.45,
        ease: MOTION.easeOut,
      },
    },
  };

  return (
    <li
      ref={(node) => setNode(index, node)}
      className={`flex flex-col ${cellClass}`}
      onPointerEnter={mobile ? undefined : () => setHover(true)}
      onPointerLeave={mobile ? undefined : () => setHover(false)}
      onFocus={mobile ? undefined : () => setHover(true)}
      onBlur={mobile ? undefined : () => setHover(false)}
    >
      <motion.div
        className="relative aspect-[4/5] overflow-hidden bg-paper"
        initial={false}
        animate={active ? 'on' : 'off'}
      >
        <Image
          src={member.portrait.src}
          alt={member.portrait.alt}
          fill
          sizes="(min-width: 768px) 340px, 45vw"
          quality={90}
          unoptimized={isUnoptimizedSrc(member.portrait.src)}
          className="object-cover"
        />
        {/* With the bio open the label leaves for it, sideways, and the cell
            clips it at the gutter. A plain transition, so the hover
            variants below still reach the lines. */}
        <div
          className="absolute inset-x-0 bottom-0 transition-transform ease-in"
          style={{
            // On a phone it drops out through the bottom edge instead, to
            // head the bio that opens underneath.
            transform: !open
              ? 'translate(0, 0)'
              : mobile
                ? 'translate(0, 100%)'
                : side
                  ? `translate(${side === 'right' ? '100%' : '-100%'}, 0)`
                  : 'translate(0, 0)',
            transitionDuration: reduced ? '0ms' : '450ms',
          }}
        >
          <motion.div
            variants={copy}
            className="flex flex-col items-start p-[clamp(0.85rem,1.8cqi,1.35rem)] pb-[clamp(2rem,4cqi,3.5rem)] pl-[clamp(2rem,4cqi,3.5rem)] text-white"
          >
            <span className="block overflow-hidden pt-[0.12em] pb-[0.05em]">
              <motion.span
                variants={line}
                className="font-display block leading-tight"
                style={{ fontSize: EDITORIAL_LINE }}
              >
                {member.name}
              </motion.span>
            </span>
            <motion.span
              variants={tag}
              className="mt-0 block font-sans text-[0.85rem] leading-snug text-white/80"
            >
              {member.role}
            </motion.span>
          </motion.div>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-label={`${open ? 'Close' : 'Read'} ${member.name}’s bio`}
          className="absolute inset-0 cursor-pointer"
          onClick={onToggle}
        />
      </motion.div>
      {/* On a phone there are no neighbours to take over, so the bio opens
          under the portrait instead. */}
      <AnimatePresence initial={false}>
        {mobile && open ? (
          <TeamBio
            key="bio"
            name={member.name}
            role={member.role}
            from="top"
            onClose={onClose}
            className="relative"
          />
        ) : null}
      </AnimatePresence>
    </li>
  );
}

/**
 * Where each portrait sits in the five-column field.
 *
 * The point of the run is the cells nobody is in. A team of five laid out
 * left to right fills one row and starts a second, which reads as a list that
 * ran out; set into a field with the gaps chosen, the same five read as an
 * arrangement.
 *
 * The shape is deliberately uneven rather than alternating: two together, a
 * hole, one alone at the end of the row, then two more below sitting under
 * the hole the first pair left. An even scatter is just a pattern at half
 * density — it is the run of two, and the column that goes twice empty, that
 * keep this from reading as a rule.
 *
 * Written out rather than computed: these are class names, and a name a build
 * cannot see in the source is a name it does not ship. A sixth member and
 * beyond falls through to ordinary placement, which is the right answer until
 * someone chooses their cells too.
 */
const CELL = [
  // A pair, together.
  '@md:col-start-1 @md:row-start-1',
  '@md:col-start-2 @md:row-start-1',
  // A column skipped, then one on its own at the end of the row.
  '@md:col-start-4 @md:row-start-1',
  // And below, under the gap the pair left, a second pair offset from the
  // first — so the two rows lean opposite ways instead of lining up.
  '@md:col-start-3 @md:row-start-2',
  '@md:col-start-4 @md:row-start-2',
];

/**
 * Where a member's bio opens: the two cells beside them on their own row,
 * taken from the right when there are two there and from the left when there
 * are not. The panel lies over whatever those cells hold, portrait or gap.
 * Written out for the same reason as CELL, and in the same order.
 */
const BIO_CELLS = [
  // Goulielmos, col 1: the two to his right.
  '@md:col-start-2 @md:col-span-2 @md:row-start-1',
  // Gonçalo, col 2: the gap and Daria.
  '@md:col-start-3 @md:col-span-2 @md:row-start-1',
  // Daria, col 4: nothing to her right, so Gonçalo and the gap.
  '@md:col-start-2 @md:col-span-2 @md:row-start-1',
  // Tejas, col 3: one to his right only, so the two gaps to his left.
  '@md:col-start-1 @md:col-span-2 @md:row-start-2',
  // Carrie, col 4: Tejas and the gap beside him.
  '@md:col-start-2 @md:col-span-2 @md:row-start-2',
];

// Which side of each member their bio opens on, in the same order: the label
// leaves the portrait towards it and enters the panel from the other side.
const BIO_SIDE: ('left' | 'right')[] = [
  'right',
  'right',
  'left',
  'left',
  'left',
];

const TEAM_NAME =
  'A close encounter of the third kind, in Hynek’s classification, popularised by Close Encounters of the Third Kind (1977), is contact with an unidentified presence. The name is the brief: make something that feels like it arrived from slightly elsewhere.';

function poemLines(value: PortableText): string[] {
  return value
    .flatMap((block) =>
      block._type === 'block'
        ? [
            block.children
              .map((child) => child.text)
              .join('')
              .trim(),
          ]
        : [],
    )
    .filter(Boolean);
}

function PoemReveal({ lines, framed }: { lines: string[]; framed: boolean }) {
  const reduced = useReducedMotion();

  return (
    <div
      className={`flex min-h-[var(--frame-h,calc(100dvh-5rem))] items-center justify-center px-12 @md:px-[8cqi] pb-24 ${
        framed ? 'pt-[6.5rem]' : 'pt-20'
      }`}
    >
      <div className="text-center">
        {lines.map((line, index) => (
          <motion.p
            key={`${index}-${line}`}
            initial={reduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: reduced ? MOTION.reduced : 0.95,
              delay: reduced ? 0 : 0.08 + index * 0.16,
              ease: MOTION.easeOut,
            }}
            // Set like the Why page: the sans at the manifesto's size, centred.
            className="font-sans text-[clamp(2rem,4.8vw,4.5rem)] leading-[1.16] tracking-[-0.015em] text-ink"
          >
            {line}
          </motion.p>
        ))}
        <motion.p
          initial={reduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduced ? MOTION.reduced : 0.95,
            // Lands after the last line, so the poem finishes before the
            // credit arrives.
            delay: reduced ? 0 : 0.08 + lines.length * 0.16,
            ease: MOTION.easeOut,
          }}
          className="mt-8 text-[0.85rem] tracking-[0.06em] text-mute"
        >
          Felix Dennis
        </motion.p>
      </div>
    </div>
  );
}

function ProcessView({
  title,
  intro,
  steps,
  framed,
}: {
  title: string;
  intro: string;
  steps: ProcessStep[];
  framed: boolean;
}) {
  const ordered = steps.slice().sort((a, b) => a.step - b.step);

  return (
    <div className="px-12 pb-28 @md:px-[8cqi]">
      <header className={`pb-10 ${framed ? 'pt-[6.5rem]' : 'pt-20 @md:pt-24'}`}>
        <h1 className="font-display mt-4 w-full max-w-[40ch] text-[clamp(2.25rem,4.6cqi,3.85rem)] leading-[1.08] text-balance text-white">
          {title}
        </h1>
        {intro ? (
          <p className="mt-6 max-w-[36rem] text-[1.05rem] leading-snug text-white/70">
            {intro}
          </p>
        ) : null}
      </header>
      {/* Two across: the whole process is on screen when the page opens, so
          there is nothing to scroll through to see it. */}
      <ol className="grid grid-cols-1 gap-x-12 gap-y-14 pt-8 @md:grid-cols-2">
        {ordered.map((step) => (
          <li key={step.step} className="flex flex-col">
            <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/80 text-sm text-white">
              {step.step}
            </span>
            <h2 className="font-display mt-6 text-[clamp(1.5rem,2.6cqi,2.25rem)] leading-tight text-white">
              {step.title}
            </h2>
            <p className="mt-5 text-[clamp(1.15rem,1.9cqi,1.5rem)] leading-[1.4] text-white">
              {step.description}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * One discipline, dressed like the FAQ rows beside it. The panel still opens
 * over whatever sits below it in the grid so the other column never reflows.
 */
function ServicesView({
  title,
  lede,
  faqs,
  framed,
}: {
  title: string;
  lede?: ServicesLede;
  services: ServiceOffering[];
  faqs: Faq[];
  framed: boolean;
}) {
  // Same shape as the Work index: one left-aligned column inset by the page
  // gutter, with the image filling the width between those gutters.
  return (
    <div className="flex flex-1 flex-col pb-28">
      <div
        className={`px-12 @md:px-[5cqi] ${
          framed ? 'pt-[6.5rem]' : 'pt-20 @md:pt-[5cqi]'
        }`}
      >
        <h1 className="sr-only">{title}</h1>

        {/* One offer, said once. What follows is not a list of things to buy;
          it is the order the one thing gets made in. */}
        {lede ? (
          <div>
            <h2 className="font-sans text-[clamp(2rem,4.8vw,4.5rem)] leading-[1.16] tracking-[-0.015em] text-ink">
              {lede.headline}
            </h2>
            {lede.body.map((paragraph) => (
              <p
                key={paragraph}
                className="mt-[0.9em] font-sans text-[clamp(2rem,4.8vw,4.5rem)] leading-[1.16] tracking-[-0.015em] text-ink"
              >
                {paragraph}
              </p>
            ))}
          </div>
        ) : null}

        <div className="mt-[6cqi]">
          <ServicesVenn />
        </div>
      </div>

      {/* The hands get a band of black to themselves between the offer and
          the questions. The gutters are set on the hands, not the band: on a
          wide screen they run the full width of the black, and a negative
          margin to get there would make the page wider than the window. On a
          phone the container units come to almost nothing, so the black gets
          real gaps above and below it. */}
      <div
        data-surface="dark"
        className="mt-[8cqi] bg-black px-12 py-[6cqi] max-md:mt-16 max-md:py-16 @md:px-0"
      >
        <ServicesHands />
      </div>

      <section className="mt-[6cqi] px-12 max-md:mt-16 @md:px-[5cqi]">
        <ServicesFaq faqs={faqs} />
      </section>
    </div>
  );
}

export function AboutSheet({
  section,
  poem,
}: {
  section: AboutSection;
  poem: PortableText;
}) {
  // Why opens its body with the same line as an h2, so a standfirst would repeat it.
  let intro = section.hoverDescription;
  // Team opens straight onto the portraits, with no line under its heading.
  if (section.key === 'team') {
    intro = '';
  } else if (section.key === 'process') {
    intro = PROCESS_INTRO;
  } else if (section.key === 'why') {
    intro = '';
  }
  // Why and Team carry no visible heading: the pages open on the argument and
  // the portraits themselves. The tab, the nav, the canvas and screen readers
  // still read the plain title.
  const heading =
    section.key === 'team' || section.key === 'why' ? '' : section.title;
  const process = section.key === 'process';
  const poemPage = section.key === 'poem';
  const services = section.key === 'services';
  const framed = useFramed();
  const {
    mobile: teamMobile,
    activeIndex: teamActive,
    setNode: setTeamNode,
  } = useMobileSpotlight(
    section.key === 'team' ? section.teamMembers.length : 0,
  );
  const [bioOpen, setBioOpen] = useState<number | null>(null);
  // Team goes dark as the close-encounter paragraph comes up the screen, and
  // stays dark below it; scrolling back above it brings the paper back.
  const encounterRef = useRef<HTMLParagraphElement>(null);
  const [teamDark, setTeamDark] = useState(false);
  useEffect(() => {
    const node = encounterRef.current;
    if (!node) {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) {
          return;
        }
        const top = entry.rootBounds?.top ?? 0;
        setTeamDark(entry.isIntersecting || entry.boundingClientRect.top < top);
      },
      { rootMargin: '0px 0px -35% 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [section.key]);
  const teamGridRef = useRef<HTMLUListElement>(null);
  // An open bio closes on Escape before the sheet does, and on any press
  // outside the team grid.
  useEffect(() => {
    if (bioOpen === null) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setBioOpen(null);
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (!teamGridRef.current?.contains(event.target as Node)) {
        setBioOpen(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [bioOpen]);

  return (
    <Sheet
      title={poemPage ? 'Remember' : section.title}
      tone="editorial"
      panelClassName={process ? 'bg-black text-white' : undefined}
    >
      <article
        data-surface={process || teamDark ? 'dark' : 'light'}
        // Services is told to be at least as tall as the sheet and to lay its
        // children out in a column, so a short page still fills the panel. The
        // sheet's own height is a real one, so the percentage lands.
        className={`transition-colors duration-700 ease-out ${
          process
            ? 'bg-black text-white'
            : teamDark
              ? 'bg-night text-white'
              : 'bg-paper'
        } ${section.key === 'services' ? 'flex min-h-full flex-col' : ''}`}
      >
        {poemPage ? (
          <PoemReveal lines={poemLines(poem)} framed={framed} />
        ) : process && section.key === 'process' ? (
          <ProcessView
            title={section.title}
            intro={intro}
            steps={section.processSteps}
            framed={framed}
          />
        ) : services && section.key === 'services' ? (
          <ServicesView
            title={section.title}
            lede={section.lede}
            services={section.services}
            faqs={section.faqs}
            framed={framed}
          />
        ) : (
          <>
            <header
              className={`snap-start pl-[8cqi] pr-4 pb-10 ${
                framed ? 'pt-[6.5rem]' : 'pt-20 @md:pt-24'
              }`}
            >
              {heading ? (
                <h1 className="font-display mt-4 w-full max-w-[40ch] text-[clamp(2.25rem,4.6cqi,3.85rem)] leading-[1.08] text-balance text-ink">
                  {heading}
                </h1>
              ) : (
                <h1 className="sr-only">{section.title}</h1>
              )}
              {intro ? (
                <p className="mt-6 max-w-[36rem] text-[1.05rem] leading-snug text-mute">
                  {intro}
                </p>
              ) : null}
            </header>

            <div
              className={
                // Prose is a centred measure. The team grid is not prose: it
                // reads as part of the page, so it keeps the header's own left
                // inset instead of floating in the middle of the panel.
                section.key === 'team'
                  ? // No measure at all: the run is a field of portraits across
                    // the panel, not prose, and it is the empty cells in it
                    // that do the work. Capped, there was not enough width for
                    // the gaps to read as anything but leftovers.
                    'px-12 pb-24 @md:px-[8cqi] @md:pb-28'
                  : section.key === 'why'
                    ? // Set like the manifesto band on the home page: the
                      // same type, the same inset, read as one argument.
                      'px-12 pb-48 @md:px-[12vw] @md:pb-56'
                    : 'mx-auto max-w-[42rem] px-12 pb-24 @md:px-0 @md:pb-28'
              }
            >
              {section.key === 'team' ? (
                <ul
                  ref={teamGridRef}
                  // On a phone the portraits run edge to edge, out of the
                  // gutter the copy around them keeps.
                  className="-mx-12 grid grid-cols-1 gap-x-6 gap-y-12 @md:mx-0 @md:grid-cols-4"
                >
                  {section.teamMembers.map((member, index) => (
                    <TeamPortrait
                      key={member.name}
                      member={member}
                      cellClass={CELL[index] ?? ''}
                      mobile={teamMobile}
                      spotlighted={teamActive === index}
                      index={index}
                      setNode={setTeamNode}
                      open={bioOpen === index}
                      onToggle={() =>
                        setBioOpen((open) => (open === index ? null : index))
                      }
                      onClose={() => setBioOpen(null)}
                      side={BIO_SIDE[index]}
                    />
                  ))}
                  {/* Placed after the portraits so it paints over the two
                      cells it takes; absolutely filled so a long bio can
                      never make the row taller than the portraits. */}
                  <AnimatePresence>
                    {!teamMobile &&
                    bioOpen !== null &&
                    section.teamMembers[bioOpen] &&
                    BIO_CELLS[bioOpen] ? (
                      <li
                        key={bioOpen}
                        className={`relative z-10 ${BIO_CELLS[bioOpen]}`}
                      >
                        <TeamBio
                          name={section.teamMembers[bioOpen].name}
                          role={section.teamMembers[bioOpen].role}
                          from={
                            BIO_SIDE[bioOpen] === 'right' ? 'left' : 'right'
                          }
                          onClose={() => setBioOpen(null)}
                          className="absolute inset-0"
                        />
                      </li>
                    ) : null}
                  </AnimatePresence>
                </ul>
              ) : null}
              {section.key === 'team' ? (
                <>
                  <p
                    ref={encounterRef}
                    className={`mt-20 font-sans text-[clamp(2rem,4.8vw,4.5rem)] leading-[1.16] tracking-[-0.015em] transition-colors duration-700 ease-out @md:mt-24 ${
                      teamDark ? 'text-white' : 'text-ink'
                    }`}
                  >
                    {TEAM_NAME}
                  </p>
                  <TeamFilm />
                  <p
                    className={`mt-10 font-sans text-[clamp(2rem,4.8vw,4.5rem)] leading-[1.16] tracking-[-0.015em] transition-colors duration-700 ease-out ${
                      teamDark ? 'text-white' : 'text-ink'
                    }`}
                  >
                    Gonçalo and Goulielmos are not traditional ad men, and that
                    gives them a competitive advantage. They think differently
                    from your average creative director. Their passion is
                    cinema, and their values are honesty, transparency and
                    independence. They believe communication deserves to go
                    beyond ordinary media and today’s AI slop. While most look
                    at the moon, they often find themselves gazing at the stars.
                  </p>
                </>
              ) : null}

              {section.key === 'why'
                ? poemLines(section.pageBody ?? section.body).map((line) => (
                    <p
                      key={line}
                      className="mb-[0.9em] font-sans text-[clamp(2rem,4.8vw,4.5rem)] leading-[1.16] tracking-[-0.015em] text-ink last:mb-0"
                    >
                      {line}
                    </p>
                  ))
                : null}
            </div>
          </>
        )}
      </article>
    </Sheet>
  );
}
