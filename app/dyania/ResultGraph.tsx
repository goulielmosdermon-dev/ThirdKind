'use client';

import { useEffect, useRef, useState } from 'react';

// The result as a line map: the five parts on the left run into one line,
// communication, which branches out to the people Dyania needs to reach and
// what each brings back. It draws itself left to right when scrolled to.

const INPUT = '#4a7fa3';
const MAIN = '#a6dcec';

const parts = [
  'Pure storytelling',
  'Proof',
  'Technology',
  'Leadership',
  'Partnerships',
];

// [audience, result, colour, path from the branch point, label positions]
const branches: {
  audience: string;
  result: string;
  colour: string;
  d: string;
  audienceAt: [number, number];
  end: [number, number];
  stops: [number, number][];
  /** Set the result under its line, when it's too long to share the top. */
  below?: boolean;
}[] = [
  {
    audience: 'Hospitals',
    result: 'Sales',
    colour: '#c98cf5',
    d: 'M600 320 L680 160 L900 160 L960 110 L1166 110',
    audienceAt: [705, 145],
    end: [1176, 110],
    stops: [
      [860, 160],
      [1080, 110],
    ],
  },
  {
    audience: 'Investors',
    result: 'Confidence in the raise',
    colour: '#6fb4ff',
    d: 'M600 320 L650 230 L1166 230',
    audienceAt: [705, 215],
    end: [1176, 230],
    stops: [
      [700, 230],
      [980, 230],
      [1010, 230],
    ],
  },
  {
    audience: 'Clinicians & partners',
    result: 'Adoption',
    colour: '#8fd0ff',
    d: 'M600 320 L1166 320',
    audienceAt: [705, 305],
    end: [1176, 320],
    stops: [
      [690, 320],
      [930, 320],
    ],
  },
  {
    audience: 'Patients',
    result: 'Trust',
    colour: '#c8fdd9',
    d: 'M600 320 L650 410 L1166 410',
    audienceAt: [705, 395],
    end: [1176, 410],
    stops: [
      [880, 410],
      [910, 410],
      [1100, 410],
    ],
  },
  {
    audience: 'The market',
    result: 'A presence that matches the technology',
    colour: '#4ee08a',
    d: 'M600 320 L680 500 L1166 500',
    audienceAt: [705, 485],
    end: [1176, 500],
    stops: [[820, 500]],
    below: true,
  },
];

const inputY = [140, 230, 320, 410, 500];

const LABEL =
  'The five parts, pure storytelling, proof, technology, leadership and partnerships, run into one line of communication. It branches out to hospitals, investors, clinicians and partners, patients and the market, bringing sales, confidence in the raise, adoption, trust and a presence that matches the technology. Together: trust building.';

// A stop that travels its line back and forth, like traffic between the
// parts and the people they reach. `at` is where it rests when motion is
// reduced; `phase` (0 to 1) staggers stops sharing a line.
function Traveller({
  d,
  at,
  dur,
  phase,
  delay,
  still,
}: {
  d: string;
  at: [number, number];
  dur: number;
  phase: number;
  delay: string;
  still: boolean;
}) {
  return (
    <circle
      className="dyania-graph-stop"
      style={{ ['--d' as string]: delay }}
      cx={still ? at[0] : 0}
      cy={still ? at[1] : 0}
      r={4.5}
    >
      {still ? null : (
        <animateMotion
          path={d}
          dur={`${dur}s`}
          begin={`${-phase * dur}s`}
          repeatCount="indefinite"
          keyPoints="0;1;0"
          keyTimes="0;0.5;1"
          calcMode="spline"
          keySplines="0.45 0 0.55 1;0.45 0 0.55 1"
        />
      )}
    </circle>
  );
}

export function ResultGraph() {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  const [still, setStill] = useState(false);

  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    setStill(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setShown(true);
          watch.disconnect();
        }
      },
      { rootMargin: '0px 0px -25% 0px' },
    );
    watch.observe(box);
    return () => watch.disconnect();
  }, []);

  return (
    <div ref={ref} className="dyania-graph">
      <svg
        className="dyania-graph-desktop"
        viewBox="0 0 1200 560"
        role="img"
        aria-label={LABEL}
        data-shown={shown ? '' : undefined}
      >
        {/* Trust building, bracketing every result. */}
        <g className="dyania-graph-label" style={{ ['--d' as string]: '2.2s' }}>
          <path
            d="M640 62 V48 H1186 V62"
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.45}
            strokeWidth={1.5}
          />
          <rect x={810} y={34} width={206} height={28} fill="#0f1115" />
          <text x={913} y={55} textAnchor="middle" className="dyania-graph-big">
            Trust building
          </text>
        </g>

        {/* The five parts, converging. */}
        {parts.map((part, i) => {
          const y = inputY[i]!;
          return (
            <g key={part}>
              <text
                x={0}
                y={y + 5}
                className="dyania-graph-label dyania-graph-caps"
                style={{ ['--d' as string]: `${i * 0.08}s` }}
              >
                {part}
              </text>
              <path
                className="dyania-graph-line"
                style={{ ['--d' as string]: `${0.2 + i * 0.08}s` }}
                d={`M195 ${y} L280 ${y} L360 320`}
                pathLength={1}
                stroke={INPUT}
              />
              <Traveller
                d={`M195 ${y} L280 ${y} L360 320`}
                at={[240, y]}
                dur={4.2}
                phase={i * 0.19}
                delay={`${0.5 + i * 0.08}s`}
                still={still}
              />
            </g>
          );
        })}

        {/* Communication: one line. */}
        <path
          className="dyania-graph-line"
          style={{ ['--d' as string]: '0.9s' }}
          d="M380 320 L600 320"
          pathLength={1}
          stroke={MAIN}
        />
        {[440, 500, 560].map((x, k) => (
          <Traveller
            key={x}
            d="M394 320 L586 320"
            at={[x, 320]}
            dur={3.4}
            phase={k / 3}
            delay="1.2s"
            still={still}
          />
        ))}
        <circle
          className="dyania-graph-node"
          style={{ ['--d' as string]: '0.85s' }}
          cx={380}
          cy={320}
          r={13}
        />
        <g className="dyania-graph-label" style={{ ['--d' as string]: '1.1s' }}>
          <rect
            x={408}
            y={256}
            width={176}
            height={40}
            rx={8}
            fill="#0f1115"
            stroke="currentColor"
            strokeWidth={2}
          />
          <text
            x={496}
            y={283}
            textAnchor="middle"
            className="dyania-graph-big"
          >
            Communication
          </text>
          <text
            x={490}
            y={358}
            textAnchor="middle"
            className="dyania-graph-caps dyania-graph-dim"
          >
            One body of work
          </text>
        </g>

        {/* The branches: who it reaches, and what comes back. */}
        {branches.map((b, i) => (
          <g key={b.audience} style={{ color: b.colour }}>
            <path
              className="dyania-graph-line"
              style={{ ['--d' as string]: `${1.4 + i * 0.1}s` }}
              d={b.d}
              pathLength={1}
              stroke={b.colour}
            />
            {b.stops.map(([x, y], k) => (
              <Traveller
                key={x}
                d={b.d}
                at={[x, y]}
                dur={6 + i * 0.7}
                phase={k / b.stops.length + i * 0.13}
                delay={`${1.9 + i * 0.1}s`}
                still={still}
              />
            ))}
            <circle
              className="dyania-graph-end"
              style={{ ['--d' as string]: `${2 + i * 0.1}s` }}
              cx={b.end[0]}
              cy={b.end[1]}
              r={11}
              stroke={b.colour}
            />
            <text
              x={b.audienceAt[0]}
              y={b.audienceAt[1]}
              className="dyania-graph-label dyania-graph-caps"
              style={{ ['--d' as string]: `${1.8 + i * 0.1}s` }}
              fill="currentColor"
            >
              {b.audience}
            </text>
            <text
              x={1188}
              y={b.end[1] + (b.below ? 38 : -22)}
              textAnchor="end"
              className="dyania-graph-label dyania-graph-caps"
              style={{ ['--d' as string]: `${2.1 + i * 0.1}s` }}
              fill="currentColor"
            >
              {b.result}
            </text>
          </g>
        ))}

        <circle
          className="dyania-graph-node"
          style={{ ['--d' as string]: '1.35s' }}
          cx={600}
          cy={320}
          r={11}
        />
      </svg>
      <MobileGraph shown={shown} still={still} label={LABEL} />
    </div>
  );
}

// Phones: the same map turned to run down the screen. The parts converge at
// the top, communication runs down, and each branch drops on its own track
// before turning right into its row, so no line crosses another.
const M_INPUT_Y = [36, 82, 128, 174, 220];
const M_MERGE: [number, number] = [262, 128];
const M_BRANCH: [number, number] = [262, 404];
const M_ROW_Y = [520, 600, 680, 760, 840];
const M_END_X = 332;

function mobileBranch(k: number) {
  const x = 52 - k * 8;
  const y = M_ROW_Y[k]!;
  return {
    x,
    y,
    d: `M${M_BRANCH[0]} ${M_BRANCH[1]} L${x} 466 L${x} ${y - 24} L${x + 24} ${y} L${M_END_X} ${y}`,
  };
}

function MobileGraph({
  shown,
  still,
  label,
}: {
  shown: boolean;
  still: boolean;
  label: string;
}) {
  return (
    <svg
      className="dyania-graph-mobile"
      viewBox="0 0 360 930"
      role="img"
      aria-label={label}
      data-shown={shown ? '' : undefined}
    >
      {parts.map((part, i) => {
        const y = M_INPUT_Y[i]!;
        const d = `M172 ${y} L210 ${y} L${M_MERGE[0]} ${M_MERGE[1]}`;
        return (
          <g key={part}>
            <text
              x={0}
              y={y + 4}
              className="dyania-graph-label dyania-graph-caps"
              style={{ ['--d' as string]: `${i * 0.08}s` }}
            >
              {part}
            </text>
            <path
              className="dyania-graph-line"
              style={{ ['--d' as string]: `${0.2 + i * 0.08}s` }}
              d={d}
              pathLength={1}
              stroke={INPUT}
            />
            <Traveller
              d={d}
              at={[190, y]}
              dur={4.2}
              phase={i * 0.19}
              delay={`${0.5 + i * 0.08}s`}
              still={still}
            />
          </g>
        );
      })}

      <path
        className="dyania-graph-line"
        style={{ ['--d' as string]: '0.9s' }}
        d={`M${M_MERGE[0]} ${M_MERGE[1] + 12} L${M_BRANCH[0]} ${M_BRANCH[1]}`}
        pathLength={1}
        stroke={MAIN}
      />
      {[200, 270, 340].map((y, k) => (
        <Traveller
          key={y}
          d={`M${M_MERGE[0]} ${M_MERGE[1] + 14} L${M_BRANCH[0]} ${M_BRANCH[1] - 12}`}
          at={[M_MERGE[0], y]}
          dur={3.4}
          phase={k / 3}
          delay="1.2s"
          still={still}
        />
      ))}
      <circle
        className="dyania-graph-node"
        style={{ ['--d' as string]: '0.85s' }}
        cx={M_MERGE[0]}
        cy={M_MERGE[1]}
        r={11}
      />
      <g className="dyania-graph-label" style={{ ['--d' as string]: '1.1s' }}>
        <rect
          x={62}
          y={300}
          width={164}
          height={36}
          rx={8}
          fill="#0f1115"
          stroke="currentColor"
          strokeWidth={2}
        />
        <text x={144} y={324} textAnchor="middle" className="dyania-graph-big">
          Communication
        </text>
        <text
          x={144}
          y={362}
          textAnchor="middle"
          className="dyania-graph-caps dyania-graph-dim"
        >
          One body of work
        </text>
      </g>

      {branches.map((b, k) => {
        const { x, y, d } = mobileBranch(k);
        return (
          <g key={b.audience} style={{ color: b.colour }}>
            <path
              className="dyania-graph-line"
              style={{ ['--d' as string]: `${1.4 + k * 0.1}s` }}
              d={d}
              pathLength={1}
              stroke={b.colour}
            />
            {b.stops.map((_, j) => (
              <Traveller
                key={j}
                d={d}
                at={[x + 60 + j * 70, y]}
                dur={6 + k * 0.7}
                phase={j / b.stops.length + k * 0.13}
                delay={`${1.9 + k * 0.1}s`}
                still={still}
              />
            ))}
            <circle
              className="dyania-graph-end"
              style={{ ['--d' as string]: `${2 + k * 0.1}s` }}
              cx={M_END_X + 9}
              cy={y}
              r={9}
              stroke={b.colour}
            />
            <text
              x={x + 34}
              y={y - 12}
              className="dyania-graph-label dyania-graph-caps"
              style={{ ['--d' as string]: `${1.8 + k * 0.1}s` }}
              fill="currentColor"
            >
              {b.audience}
            </text>
            <text
              x={M_END_X + 18}
              y={y + 30}
              textAnchor="end"
              className="dyania-graph-label dyania-graph-caps"
              style={{ ['--d' as string]: `${2.1 + k * 0.1}s` }}
              fill="currentColor"
            >
              {b.result}
            </text>
          </g>
        );
      })}

      <circle
        className="dyania-graph-node"
        style={{ ['--d' as string]: '1.35s' }}
        cx={M_BRANCH[0]}
        cy={M_BRANCH[1]}
        r={10}
      />

      <g className="dyania-graph-label" style={{ ['--d' as string]: '2.2s' }}>
        <path
          d="M8 888 V902 H352 V888"
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.45}
          strokeWidth={1.5}
        />
        <rect x={116} y={890} width={128} height={26} fill="#0f1115" />
        <text x={180} y={908} textAnchor="middle" className="dyania-graph-big">
          Trust building
        </text>
      </g>
    </svg>
  );
}
