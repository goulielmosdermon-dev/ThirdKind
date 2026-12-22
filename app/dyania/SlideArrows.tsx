'use client';

// Large previous / next arrows for the pinned sections. They move the page
// to the neighbouring slide's scroll position, so scrolling and clicking
// always agree on which slide is showing.
function Arrow({ flip }: { flip?: boolean }) {
  return (
    <svg
      viewBox="0 0 64 32"
      aria-hidden="true"
      style={flip ? { transform: 'scaleX(-1)' } : undefined}
    >
      <path
        d="M2 16 H60 M46 3 L60 16 L46 29"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function SlideArrows({
  index,
  count,
  onGo,
  label,
  className = '',
}: {
  index: number;
  count: number;
  onGo: (index: number) => void;
  label: string;
  className?: string;
}) {
  const at = Math.max(0, index);
  return (
    <div
      className={`dyania-arrows ${className}`}
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        className="dyania-arrow"
        aria-label="Previous"
        disabled={at <= 0}
        onClick={() => onGo(at - 1)}
      >
        <Arrow flip />
      </button>
      <button
        type="button"
        className="dyania-arrow"
        aria-label="Next"
        disabled={at >= count - 1}
        onClick={() => onGo(at + 1)}
      >
        <Arrow />
      </button>
    </div>
  );
}
