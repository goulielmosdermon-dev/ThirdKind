'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import { isTemplate, letterItem } from '../core/letters';
import { call, load } from './client';
import s from './crm.module.css';
import { LetterEditor } from './LetterEditor';
import { letterFont } from './letterFont';
import { SideNav, letterName } from './SideNav';

import type { Typing } from './LetterEditor';
import type { Contact, Letter, LetterItem, List } from '../core/types';

type Person = Pick<Contact, 'id' | 'name' | 'company'>;

type Approved = {
  batch: string;
  added: number;
  renewed: number;
  edited: number;
  deleted: number;
  blank: number;
};

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

function outcome(result: Approved): string {
  const { added, renewed, edited, deleted, blank, batch } = result;
  const parts = [
    added ? `${count(added, 'letter', 'letters')} written for ${batch}` : '',
    renewed ? `${count(renewed, 'letter', 'letters')} renewed` : '',
    !added && !renewed ? `Nothing new to write for ${batch}` : '',
    edited ? `${edited} you edited left as they are` : '',
    deleted ? `${deleted} you deleted left out` : '',
    blank ? `${blank} missing a detail, marked orange` : '',
  ];
  return parts.filter(Boolean).join('. ');
}

/**
 * Templates, and the letters written from them, on a page set like the ones
 * already posted.
 */
export function WritePage({
  initial,
  first,
  people,
  lists: given,
}: {
  initial: LetterItem[];
  first: Letter | null;
  people: Person[];
  lists: Pick<List, 'id' | 'name' | 'section'>[];
}) {
  const [letters, setLetters] = useState(initial);
  const [lists, setLists] = useState(given);
  const [letter, setLetter] = useState(first);
  // Counts up when the open letter is loaded again, to show its new words.
  const [loaded, setLoaded] = useState(0);
  const [folder, setFolder] = useState<string | null>(
    first?.contact_id ? first.list_id : null,
  );
  const [status, setStatus] = useState('Saved');
  const [toast, setToast] = useState<{
    text: string;
    undo?: { id: string; version: number };
  } | null>(null);
  const router = useRouter();
  const typingRef = useRef<Typing | null>(null);
  const latest = useRef({ letter: first, version: first?.version ?? 0 });

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 10_000);
    return () => clearTimeout(timer);
  }, [toast]);

  const keep = useCallback((saved: Letter) => {
    if (latest.current.letter?.id === saved.id)
      latest.current.version = saved.version;
    const item = letterItem(saved);
    setLetters((all) =>
      all.some((one) => one.id === saved.id)
        ? all.map((one) => (one.id === saved.id ? item : one))
        : [item, ...all],
    );
  }, []);

  const put = useCallback((next: Letter | null) => {
    latest.current = { letter: next, version: next?.version ?? 0 };
    setLetter(next);
    setLoaded((n) => n + 1);
    if (next?.contact_id) setFolder(next.list_id);
    // So a reload stays on this letter.
    window.history.replaceState(
      null,
      '',
      next ? `/CRM/write?letter=${encodeURIComponent(next.id)}` : '/CRM/write',
    );
  }, []);

  /** Runs something that talks to the server, and reports a failure. */
  const attempt = useCallback(async (work: () => Promise<void>) => {
    try {
      await work();
      setStatus('Saved');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Not saved');
    }
  }, []);

  const asked = useRef('');
  const show = (id: string) => {
    asked.current = id;
    return attempt(async () => {
      // What was typed last is saved before anything is read back.
      await typingRef.current?.flush();
      if (typingRef.current?.dirty())
        throw new Error('This letter is not saved yet. Try again.');
      const next = await load<Letter>(`letter?id=${encodeURIComponent(id)}`);
      if (asked.current === id) put(next);
    });
  };
  const start = (patch: object) =>
    attempt(async () => {
      await typingRef.current?.flush();
      const made = await call<Letter>('saveLetter', { patch });
      asked.current = made.id;
      keep(made);
      put(made);
    });
  const bringBack = (one: { id: string; version: number }) => {
    setToast(null);
    return attempt(async () => {
      await typingRef.current?.flush();
      const back = await call<Letter>('saveLetter', {
        id: one.id,
        base: one.version,
        patch: { archived: false },
      });
      asked.current = back.id;
      keep(back);
      put(back);
    });
  };
  const approve = (id: string, list: string) =>
    attempt(async () => {
      await typingRef.current?.flush();
      if (typingRef.current?.dirty())
        throw new Error('This letter is not saved yet. Try again.');
      const result = await call<Approved>('approveLetter', {
        id,
        list_id: list,
      });
      setLetters(await load<LetterItem[]>('letters'));
      setFolder(list);
      setToast({ text: outcome(result) });
    });

  // ChatGPT may have edited letters while this page was in the background.
  useEffect(() => {
    const look = async () => {
      if (typingRef.current?.dirty()) return;
      try {
        const now = await load<LetterItem[]>('letters');
        if (typingRef.current?.dirty()) return;
        setLetters(now);
        const { letter: open, version } = latest.current;
        const item = now.find((one) => one.id === open?.id);
        if (!item || item.version <= version) return;
        const next = await load<Letter>(
          `letter?id=${encodeURIComponent(item.id)}`,
        );
        if (
          !typingRef.current?.dirty() &&
          latest.current.letter?.id === next.id
        )
          put(next);
      } catch {
        // The next look, or the next save, says what is wrong.
      }
    };
    const back = () => void look();
    window.addEventListener('focus', back);
    return () => window.removeEventListener('focus', back);
  }, [put]);

  const batches = lists.filter((one) => one.section === 'letters');
  const several =
    new Set(
      letters
        .filter((one) => one.contact_id && one.list_id === folder)
        .map((one) => one.template_id),
    ).size > 1;
  const inFolder = letters
    .filter((one) => one.contact_id && one.list_id === folder)
    .map((one) => {
      const from = letters.find((row) => row.id === one.template_id);
      const name = letterName(one, people);
      return {
        ...one,
        // Two templates for one batch: say which letter this is.
        name: several && from?.title ? `${name} (${from.title})` : name,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className={`${s.root} ${s.shell} ${letterFont.variable}`}>
      <SideNav
        lists={lists}
        current="write"
        letters={letters}
        people={people}
        letter={letter?.id}
        folder={folder}
        inFolder={inFolder}
        onLetter={(id) => void show(id)}
        onFolder={(id) => setFolder(folder === id ? null : id)}
        onNewBatch={() =>
          void attempt(async () => {
            await typingRef.current?.flush();
            const made = await call<{ id: string }>('createBatch');
            router.push(`/CRM?list=${encodeURIComponent(made.id)}`);
          })
        }
        onRename={async (id, name) => {
          try {
            await call('updateList', { id, name });
            setLists((all) =>
              all.map((one) => (one.id === id ? { ...one, name } : one)),
            );
          } catch (error) {
            setToast({
              text: error instanceof Error ? error.message : 'Not renamed',
            });
          }
        }}
        onNewLetter={() => void start({ title: '' })}
      />
      <main className={s.desk}>
        {letter ? (
          <LetterEditor
            key={`${letter.id}:${loaded}`}
            letter={letter}
            name={letterName(letter, people)}
            batches={batches}
            typingRef={typingRef}
            onSaved={keep}
            status={status}
            onStatus={setStatus}
            onApprove={(list) => approve(letter.id, list)}
            onCopy={(body) =>
              void start({
                title: `${letterName(letter, people)} copy`,
                body,
              })
            }
            onDelete={(version) => {
              const rest = letters.filter((one) => one.id !== letter.id);
              const at = inFolder.findIndex((one) => one.id === letter.id);
              const next =
                inFolder[at + 1] ??
                inFolder[at - 1] ??
                rest.find((one) => isTemplate(one));
              setLetters(rest);
              setToast({
                text: `${letterName(letter, people)} deleted`,
                undo: { id: letter.id, version },
              });
              if (next && next.id !== letter.id) void show(next.id);
              else put(null);
            }}
          />
        ) : (
          <p className={s.soft} style={{ padding: 24 }}>
            {status === 'Saved'
              ? 'Start a new letter and type it here.'
              : status}
          </p>
        )}
      </main>
      {toast ? (
        <div className={`${s.toast} ${s.noprint}`} role="status">
          {toast.text}{' '}
          {toast.undo ? (
            <button
              type="button"
              className={s.link}
              onClick={() => void bringBack(toast.undo!)}
            >
              Undo
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
