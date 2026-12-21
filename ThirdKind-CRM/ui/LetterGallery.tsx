'use client';

import { Fragment, useEffect, useRef, useState } from 'react';

import { load, useCrm } from './client';
import s from './crm.module.css';
import { Pages, pagesIn } from './LetterEditor';
import { letterFont } from './letterFont';
import { LogoFolder } from './LogoFolder';
import { FolderIcon } from './parts';
import { foldersOf, letterName } from './SideNav';

import type { LetterItem } from '../core/types';

type Page = LetterItem & { body: string };

/**
 * Letters as the pages they are: the batches along the top, then every letter
 * of the one chosen. With no batch chosen, the templates.
 */
export function LetterGallery({
  list,
  only,
  onFolder,
  onOpen,
  onTemplate,
}: {
  list: string;
  /** The people left by the search and filters, when there are any. */
  only: Set<string> | null;
  onFolder: (id: string) => void;
  onOpen: (id: string) => void;
  onTemplate: (id: string) => void;
}) {
  const { state, now, act, notify } = useCrm();
  const [found, setFound] = useState<{ list: string; pages: Page[] }>();
  const [problem, setProblem] = useState('');
  // Kept with its folder, so nothing stays selected in one that is not shown.
  const [picked, setPicked] = useState({ list, ids: new Set<string>() });
  const [deleting, setDeleting] = useState(false);
  // The batch whose logos are open, so another batch opens on its letters.
  const [logosOf, setLogosOf] = useState('');

  // Again whenever the table is refreshed: after an edit here or by ChatGPT.
  useEffect(() => {
    let current = true;
    load<Page[]>(`letter-pages?list=${encodeURIComponent(list)}`).then(
      (pages) => {
        if (!current) return;
        setFound({ list, pages });
        setProblem('');
      },
      (error: Error) => current && setProblem(error.message),
    );
    return () => {
      current = false;
    };
  }, [list, now]);

  const pages = (found?.list === list ? found.pages : [])
    .filter((one) => !only || !list || only.has(one.contact_id ?? ''))
    .map((one) => ({ ...one, name: letterName(one, state.contacts) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const logos = Boolean(list) && logosOf === list;
  const folders = foldersOf(state.letters, state.lists);
  // The open batch is there before it has letters: logos can come first.
  const open = state.lists.find(
    (one) => one.id === list && one.section === 'letters',
  );
  const tiles =
    open && !folders.some((one) => one.id === list)
      ? [{ id: open.id, name: open.name, count: 0 }, ...folders]
      : folders;
  const ids = picked.list === list ? picked.ids : new Set<string>();
  // Only what is on screen: a letter hidden by the search is never deleted.
  const chosen = pages.filter((one) => ids.has(one.id));
  const pick = (next: Iterable<string>) =>
    setPicked({ list, ids: new Set(next) });
  // The last number stays readable while the bar slides away.
  const [count, setCount] = useState(0);
  if (chosen.length && chosen.length !== count) setCount(chosen.length);

  const remove = async () => {
    setDeleting(true);
    const done = await act<{ deleted: number }>('deleteLetters', {
      letters: chosen.map((one) => ({ id: one.id, base: one.version })),
    });
    setDeleting(false);
    if (!done) return;
    pick([]);
    notify(
      done.deleted === 1
        ? '1 letter deleted. Undo brings it back'
        : `${done.deleted} letters deleted. Undo brings them back`,
    );
  };

  return (
    <div className={`${s.gallery} ${letterFont.variable}`}>
      {tiles.length ? (
        <div className={s.folders}>
          {tiles.map((one) => (
            <Fragment key={one.id}>
              <button
                type="button"
                aria-pressed={one.id === list && !logos}
                onClick={() => {
                  setLogosOf('');
                  if (one.id !== list) onFolder(one.id);
                }}
              >
                <FolderIcon />
                <span className={s.clip}>{one.name}</span>
                <span className={s.soft}>{one.count}</span>
              </button>
              {one.id === list ? (
                <button
                  type="button"
                  aria-pressed={logos}
                  onClick={() => setLogosOf(list)}
                >
                  <FolderIcon />
                  <span className={s.clip}>Logos</span>
                  <span className={s.soft}>
                    {state.logos.filter((logo) => logo.list_id === list).length}
                  </span>
                </button>
              ) : null}
            </Fragment>
          ))}
        </div>
      ) : null}
      {logos ? (
        <LogoFolder key={list} list={list} />
      ) : (
        <>
          {problem ? (
            <p className={s.alert}>{problem}</p>
          ) : found?.list === list && !pages.length ? (
            <p className={s.soft}>
              {only && list
                ? 'No letters match.'
                : 'No letters here yet. Open a template under Letters, choose this batch and approve it.'}
            </p>
          ) : null}
          {pages.length ? (
            <label className={s.pickAll}>
              <input
                type="checkbox"
                checked={chosen.length === pages.length}
                onChange={() =>
                  pick(
                    chosen.length === pages.length
                      ? []
                      : pages.map((one) => one.id),
                  )
                }
              />
              Select all {pages.length}
            </label>
          ) : null}
          <div className={s.cards}>
            {pages.map((one) => (
              <Card
                key={one.id}
                page={one}
                name={one.name}
                picked={ids.has(one.id)}
                onPick={() =>
                  pick(
                    ids.has(one.id)
                      ? [...ids].filter((id) => id !== one.id)
                      : [...ids, one.id],
                  )
                }
                onOpen={() =>
                  one.contact_id ? onOpen(one.id) : onTemplate(one.id)
                }
              />
            ))}
          </div>
          <div
            className={s.actions}
            role="toolbar"
            aria-label="Selected letters"
            data-open={chosen.length > 0}
            inert={!chosen.length}
          >
            <span>{count} selected</span>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void remove()}
            >
              {deleting ? 'Deleting' : 'Delete'}
            </button>
            <button type="button" onClick={() => pick([])}>
              Clear
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Card({
  page,
  name,
  picked,
  onPick,
  onOpen,
}: {
  page: Page;
  name: string;
  picked: boolean;
  onPick: () => void;
  onOpen: () => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(1);
  useEffect(() => {
    const measure = () => {
      if (sheet.current) setCount(pagesIn(sheet.current));
    };
    measure();
    void document.fonts.ready.then(measure);
  }, [page.body]);
  return (
    <div className={s.slot} data-picked={picked}>
      <label className={s.pick}>
        <input
          type="checkbox"
          aria-label={`Select ${name}`}
          checked={picked}
          onChange={onPick}
        />
      </label>
      <button type="button" className={s.card} onClick={onOpen}>
        <span className={s.thumb} aria-hidden>
          <Pages count={count}>
            <span
              ref={sheet}
              className={s.sheet}
              // Reduced by the server to paragraphs, emphasis and its own images.
              dangerouslySetInnerHTML={{ __html: page.body }}
            />
          </Pages>
        </span>
        <span className={s.clip} title={name}>
          {page.blank ? (
            <span className={s.unfinished} title="Not finished" />
          ) : null}
          {name}
        </span>
        <span className={s.soft}>Page 1 of {count}</span>
      </button>
    </div>
  );
}
