'use client';

import { useState } from 'react';

import { AppLink, useFramed } from '@/components/mobile/MobileChrome';
import { IndexHeading } from '@/components/sheet/IndexHeading';
import { Sheet } from '@/components/sheet/Sheet';
import { isLightCover, ThoughtCover } from '@/components/sheet/ThoughtCover';
import { useMobileSpotlight } from '@/lib/chrome/useMobileSpotlight';
import { readMinutes, splitTitle } from '@/lib/content/articleTitle';
import { EDITORIAL_LINE } from '@/lib/type/display';
import type { Article } from '@/types/content';

/**
 * One line of the reading list: what kind of piece, the title, how long it
 * takes. A rule between lines, no buttons — the whole line is the link.
 * On hover the cover follows the pointer along the line and the other lines
 * fall back, so the one under the pointer is the only one at full tone.
 */
function ArticleRow({ article }: { article: Article }) {
  const [hover, setHover] = useState(false);
  const [x, setX] = useState(0);
  const [lead, rest] = splitTitle(article.title);
  const kind = article.tags?.[0] ?? 'Thought';
  const minutes = readMinutes(article);

  return (
    <AppLink
      href={`/thoughts/${article.slug.current}`}
      className="group relative grid w-full transition-opacity duration-300 group-hover/list:[&:not(:hover)]:opacity-30 grid-cols-[minmax(7rem,14%)_1fr_auto] items-baseline gap-x-[3cqi] py-[clamp(0.9rem,1.6cqi,1.4rem)] text-ink no-underline max-md:grid-cols-1 max-md:gap-y-1"
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onPointerMove={(e) =>
        setX(e.clientX - e.currentTarget.getBoundingClientRect().left)
      }
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
    >
      <span className="font-sans text-sm opacity-60">{kind}</span>

      <span
        className="relative z-10 leading-snug"
        style={{ fontSize: EDITORIAL_LINE }}
      >
        <span className="font-sans font-medium">{lead}</span>
        {rest && <span className="font-display"> {rest}</span>}
      </span>

      <span className="font-sans text-sm whitespace-nowrap max-md:hidden">
        <span className="font-medium">{minutes} min</span>{' '}
        <span className="opacity-60">read</span>
      </span>

      <span
        aria-hidden
        className={`pointer-events-none absolute top-1/2 left-0 z-20 hidden w-[min(28cqi,18rem)] overflow-hidden bg-hairline transition-opacity duration-300 md:block ${
          hover ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          aspectRatio: '16 / 9',
          transform: `translate(calc(${x}px - 50%), -50%)`,
        }}
      >
        <ThoughtCover cover={article.coverImage} alt="" fill sizes="18rem" />
      </span>
    </AppLink>
  );
}

/**
 * On a phone the list is simply its pictures: every cover edge to edge at its
 * own height, one under the next with the Work page's gap between, and the
 * kind and title set in its
 * bottom-left corner. Nothing opens or moves; the reader scrolls past them.
 */
function MobileArticleRow({ article }: { article: Article }) {
  const [lead, rest] = splitTitle(article.title);
  const kind = article.tags?.[0] ?? 'Thought';
  return (
    <AppLink
      href={`/thoughts/${article.slug.current}`}
      className="relative block w-full no-underline"
    >
      <ThoughtCover cover={article.coverImage} alt="" sizes="100vw" />
      {/* A light shade up from the foot of a photograph, enough to hold the
          title without hiding the picture. The pale designed covers carry
          dark type and need none. */}
      {isLightCover(article.coverImage) ? null : (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/45 via-black/15 to-transparent"
        />
      )}
      <span
        className={`absolute inset-x-0 bottom-0 block pt-6 pr-12 pb-[clamp(2rem,4cqi,3.5rem)] pl-[clamp(2rem,4cqi,3.5rem)] ${
          isLightCover(article.coverImage) ? 'text-ink' : 'text-white'
        }`}
      >
        <span className="block font-sans text-sm opacity-60">{kind}</span>
        <span
          className="mt-1 block leading-snug"
          style={{ fontSize: EDITORIAL_LINE }}
        >
          <span className="font-sans font-medium">{lead}</span>
          {rest && <span className="font-display"> {rest}</span>}
        </span>
      </span>
    </AppLink>
  );
}

export function ThoughtsIndexSheet({ articles }: { articles: Article[] }) {
  const framed = useFramed();
  const { mobile } = useMobileSpotlight(0);

  return (
    <Sheet title="Thoughts" tone="editorial">
      <div data-surface="light" className="bg-paper">
        <div
          className={`px-[3cqi] max-md:px-12 ${
            framed ? 'pt-[6.5rem]' : 'pt-20 @md:pt-24'
          }`}
        >
          <IndexHeading name="Thoughts" />
        </div>

        <div
          className={
            mobile ? 'pb-[8cqi]' : 'px-[3cqi] pt-[1cqi] pb-[8cqi] max-md:px-12'
          }
        >
          <ul
            className={`group/list m-0 list-none p-0 ${
              mobile ? 'flex flex-col gap-12' : ''
            }`}
          >
            {articles.map((article) => (
              <li
                key={article._id}
                className={
                  mobile ? undefined : 'border-b border-ink last:border-b-0'
                }
              >
                {mobile ? (
                  <MobileArticleRow article={article} />
                ) : (
                  <ArticleRow article={article} />
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Sheet>
  );
}
