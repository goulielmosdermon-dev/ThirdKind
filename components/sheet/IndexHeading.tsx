import type { ReactNode } from 'react';

/**
 * The heading both index sheets share. It is kept for screen readers only:
 * the pages open straight on the work itself, with no visible title.
 */
export function IndexHeading({
  name,
  standfirst,
}: {
  name: string;
  standfirst?: ReactNode;
}) {
  return (
    <h1 className="sr-only">
      {name}.
      {standfirst ? (
        <>
          {' '}
          <span className="text-ink/70">{standfirst}</span>
        </>
      ) : null}
    </h1>
  );
}
