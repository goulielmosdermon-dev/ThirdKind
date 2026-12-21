'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { load, useCrm } from './client';
import s from './crm.module.css';
import { LetterEditor } from './LetterEditor';
import { letterFont } from './letterFont';
import { letterName } from './SideNav';

import type { Typing } from './LetterEditor';
import type { Letter } from '../core/types';

const SLIDE = 450; // As long as the movement in the stylesheet.

/** A letter over the table: it rises from the foot of the page, and goes back. */
export function LetterWindow({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const { state, refresh, notify } = useCrm();
  const [letter, setLetter] = useState<Letter | null>(null);
  const [status, setStatus] = useState('Saved');
  const [shown, setShown] = useState(false);
  const typingRef = useRef<Typing | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);

  const leave = useCallback(() => {
    leaving.current = true;
    setShown(false);
    void refresh().catch(() => undefined);
    setTimeout(onClose, SLIDE);
  }, [onClose, refresh]);

  const close = useCallback(async () => {
    if (leaving.current) return;
    await typingRef.current?.flush();
    // Not saved: it stays open, with the reason beside its tools.
    if (typingRef.current?.dirty()) return;
    leave();
  }, [leave]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    // Two frames, so it is first drawn below the page and then rises.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setShown(true));
    });
    return () => {
      cancelAnimationFrame(frame);
      before?.focus?.();
    };
  }, []);

  useEffect(() => {
    let current = true;
    load<Letter>(`letter?id=${encodeURIComponent(id)}`).then(
      (found) => current && setLetter(found),
      (error: Error) => {
        if (!current) return;
        notify(error.message);
        onClose();
      },
    );
    return () => {
      current = false;
    };
  }, [id, notify, onClose]);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') void close();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [close]);

  const name = letter ? letterName(letter, state.contacts) : 'Letter';
  return (
    <div className={`${s.over} ${letterFont.variable}`} data-open={shown}>
      <div className={s.shade} onClick={() => void close()} />
      <div
        ref={box}
        className={s.window}
        role="dialog"
        aria-modal="true"
        aria-label={name}
        tabIndex={-1}
      >
        {letter ? (
          <LetterEditor
            letter={letter}
            name={name}
            batches={state.lists}
            typingRef={typingRef}
            onSaved={() => undefined}
            status={status}
            onStatus={setStatus}
            onDelete={() => {
              notify(`${name} deleted. Undo brings it back`);
              leave();
            }}
            onClose={() => void close()}
          />
        ) : null}
      </div>
    </div>
  );
}
