'use client';

import Image from 'next/image';
import { motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';

import { useFramed } from '@/components/mobile/MobileChrome';
import { ServicesFaq } from '@/components/sheet/ServicesFaq';
import { ServicesVenn } from '@/components/sheet/ServicesVenn';
import { ServicesHands } from '@/components/sheet/ServicesHands';
import { Sheet } from '@/components/sheet/Sheet';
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
}: {
  member: { name: string; role: string; portrait: ImageAsset };
  cellClass: string;
  mobile: boolean;
  spotlighted: boolean;
  index: number;
  setNode: (index: number, node: HTMLElement | null) => void;
}) {
  const reduced = useReducedMotion() ?? false;
  const [hover, setHover] = useState(false);
  const active = mobile ? spotlighted : hover;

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
          unoptimized={isUnoptimizedSrc(member.portrait.src)}
          className="object-cover"
        />
        <motion.div
          variants={copy}
          className="absolute inset-x-0 bottom-0 flex flex-col items-start p-[clamp(0.85rem,1.8cqi,1.35rem)] text-white"
        >
          <span className="block overflow-hidden pt-[0.12em] pb-[0.26em]">
            <motion.span
              variants={line}
              className="font-display block leading-snug"
              style={{ fontSize: EDITORIAL_LINE }}
            >
              {member.name}
            </motion.span>
          </span>
          <motion.span
            variants={tag}
            className="mt-1 block font-sans text-[0.85rem] leading-snug text-white/80"
          >
            {member.role}
          </motion.span>
        </motion.div>
      </motion.div>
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
        <h1 className="font-display w-full max-w-[40ch] text-[clamp(2.25rem,4.6cqi,3.85rem)] leading-[1.08] text-balance text-ink">
          {title}.
        </h1>

        {/* One offer, said once. What follows is not a list of things to buy;
          it is the order the one thing gets made in. */}
        {lede ? (
          <div className="mt-[4cqi] max-md:mt-12">
            <h2 className="font-sans text-[1.65rem] leading-snug font-semibold text-ink">
              {lede.headline}
            </h2>
            {lede.body.map((paragraph) => (
              <p
                key={paragraph}
                className="mt-[2cqi] text-[clamp(1.2rem,2.2cqi,1.45rem)] leading-[1.45] text-ink"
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
  // The full stop is the heading's, not the section's. Why carries no heading
  // at all: the page opens on the argument itself. The tab, the nav and the
  // canvas still read the plain title.
  const heading =
    section.key === 'team'
      ? `${section.title}.`
      : section.key === 'why'
        ? ''
        : section.title;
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

  return (
    <Sheet
      title={poemPage ? 'Remember' : section.title}
      tone="editorial"
      panelClassName={process ? 'bg-black text-white' : undefined}
    >
      <article
        data-surface={process ? 'dark' : 'light'}
        // Services is told to be at least as tall as the sheet and to lay its
        // children out in a column, so a short page still fills the panel. The
        // sheet's own height is a real one, so the percentage lands.
        className={`${process ? 'bg-black text-white' : 'bg-paper'} ${
          section.key === 'services' ? 'flex min-h-full flex-col' : ''
        }`}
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
              ) : null}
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
                <ul className="grid grid-cols-1 gap-x-6 gap-y-12 @md:grid-cols-4">
                  {section.teamMembers.map((member, index) => (
                    <TeamPortrait
                      key={member.name}
                      member={member}
                      cellClass={CELL[index] ?? ''}
                      mobile={teamMobile}
                      spotlighted={teamActive === index}
                      index={index}
                      setNode={setTeamNode}
                    />
                  ))}
                </ul>
              ) : null}
              {section.key === 'team' ? (
                <>
                  <p className="mt-20 font-sans text-[clamp(2rem,4.8vw,4.5rem)] leading-[1.16] tracking-[-0.015em] text-ink @md:mt-24">
                    {TEAM_NAME}
                  </p>
                  <TeamFilm />
                  <p className="mt-10 font-sans text-[clamp(2rem,4.8vw,4.5rem)] leading-[1.16] tracking-[-0.015em] text-ink">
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
