'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

import s from './crm.module.css';

import { isTemplate, personLabel } from '../core/letters';

import type { Contact, LetterHead, LetterItem, List } from '../core/types';

type Person = Pick<Contact, 'id' | 'name' | 'company'>;

/** The title, or failing that who it is for. */
export function letterName(letter: LetterHead, people: Person[]): string {
  const person = people.find((one) => one.id === letter.contact_id);
  return letter.title || (person && personLabel(person)) || 'Untitled letter';
}

/** The batches letters have been written for. */
export function foldersOf(
  letters: LetterHead[],
  lists: Pick<List, 'id' | 'name' | 'section'>[],
) {
  return lists
    .map(({ id, name }) => ({
      id,
      name,
      count: letters.filter((one) => one.contact_id && one.list_id === id)
        .length,
    }))
    .filter((one) => one.count);
}

/** Where people with no batch are kept. It is not a batch, so it keeps its name. */
const UNBATCHED = 'letters-unbatched';

/** A batch's name being changed: Enter or leaving saves it, Escape does not. */
function Rename({
  name,
  taken,
  onSave,
  onDone,
}: {
  name: string;
  taken: string[];
  onSave: (name: string) => Promise<unknown>;
  onDone: () => void;
}) {
  const [text, setText] = useState(name);
  const over = useRef(false);
  const next = text.trim();
  const used = taken.some((one) => one.toLowerCase() === next.toLowerCase());
  const finish = async (save: boolean) => {
    if (over.current) return;
    over.current = true;
    // Stays on screen until saved, so the old name does not flash back.
    if (save && next && next !== name && !used) await onSave(next);
    onDone();
  };
  return (
    <div>
      <input
        className={`${s.place} ${s.renaming}`}
        aria-label={`New name for ${name}`}
        aria-invalid={used}
        autoFocus
        maxLength={80}
        value={text}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => void finish(true)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') void finish(false);
          if (event.key === 'Enter' && !event.nativeEvent.isComposing && !used)
            void finish(true);
        }}
      />
      {used ? (
        <div className={`${s.alert} ${s.renameNote}`} role="alert">
          Already used
        </div>
      ) : null}
    </div>
  );
}

/** Where everything is: the same on the table and on the letter page. */
export function SideNav({
  lists,
  current,
  onGo,
  onNewBatch,
  onRename,
  letters,
  people,
  letter,
  folder,
  inFolder = [],
  onLetter,
  onFolder,
  onNewLetter,
}: {
  lists: Pick<List, 'id' | 'name' | 'section'>[];
  /** 'letters', 'kind', 'write' or a list id. */
  current: string;
  /** Absent on the letter page, where each place is a link to the table. */
  onGo?: (to: string) => void;
  onNewBatch: () => void;
  /** Settles once the new name is in `lists`, or could not be saved. */
  onRename: (id: string, name: string) => Promise<unknown>;
  letters: LetterHead[];
  people: Person[];
  /** The letter open on the page, if any. */
  letter?: string | null;
  /** Absent on the table, where each letter is a link to its page. */
  onLetter?: (id: string) => void;
  /** The batch whose letters are listed, and those letters. */
  folder?: string | null;
  inFolder?: (LetterItem & { name: string })[];
  onFolder?: (id: string) => void;
  onNewLetter: () => void;
}) {
  const router = useRouter();
  const [renaming, setRenaming] = useState('');
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  const place = (to: string, name: string, batch = false) => {
    if (batch && renaming === to)
      return (
        <Rename
          key={to}
          name={name}
          taken={of('letters')
            .filter((one) => one.id !== to)
            .map((one) => one.name)}
          onSave={(next) => onRename(to, next)}
          onDone={() => setRenaming('')}
        />
      );
    const look = {
      className: s.place,
      'aria-current': current === to,
      ...(batch && {
        title: 'Double-click to rename',
        onDoubleClick: () => {
          clearTimeout(leaving.current);
          setRenaming(to);
        },
      }),
    };
    const href = `/CRM?list=${encodeURIComponent(to)}`;
    return onGo ? (
      <button key={to} type="button" {...look} onClick={() => onGo(to)}>
        {name}
      </button>
    ) : (
      <Link
        key={to}
        {...look}
        href={href}
        onClick={(event) => {
          // A plain click waits a moment: a second one means rename, not leave.
          if (
            !batch ||
            !event.detail ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          event.preventDefault();
          clearTimeout(leaving.current);
          if (event.detail === 1)
            leaving.current = setTimeout(() => router.push(href), 300);
        }}
      >
        {name}
      </Link>
    );
  };
  const heading = (name: string, add: string, onAdd: () => void) => (
    <div className={s.group}>
      <span>{name}</span>
      <button type="button" aria-label={add} title={add} onClick={onAdd}>
        +
      </button>
    </div>
  );
  const of = (section: string) =>
    lists.filter((one) => one.section === section);
  return (
    <nav className={`${s.side} ${s.noprint}`} aria-label="CRM">
      {heading('Batches', 'New batch', onNewBatch)}
      {place('letters', 'All companies')}
      {of('letters').map((one) =>
        place(one.id, one.name, one.id !== UNBATCHED),
      )}
      {heading('Letters', 'New letter', onNewLetter)}
      {letters.filter(isTemplate).map((one) => {
        const name = letterName(one, people);
        const look = {
          className: `${s.place} ${s.clip}`,
          title: name,
          'aria-current': one.id === letter,
        };
        return onLetter ? (
          <button
            key={one.id}
            type="button"
            {...look}
            onClick={() => onLetter(one.id)}
          >
            {name}
          </button>
        ) : (
          <Link key={one.id} {...look} href={`/CRM/write?letter=${one.id}`}>
            {name}
          </Link>
        );
      })}
      {foldersOf(letters, lists).map((one) => {
        const inside = (
          <>
            <span className={s.clip}>{one.name}</span>
            <span>{one.count}</span>
          </>
        );
        const look = {
          className: `${s.place} ${s.folder}`,
          'aria-label': `${one.name} letters, ${one.count}`,
        };
        return onFolder ? (
          <div key={one.id}>
            <button
              type="button"
              {...look}
              aria-expanded={folder === one.id}
              onClick={() => onFolder(one.id)}
            >
              {inside}
            </button>
            {folder === one.id
              ? inFolder.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`${s.place} ${s.clip} ${s.inside}`}
                    title={
                      item.blank ? `${item.name}. Not finished` : item.name
                    }
                    aria-current={item.id === letter}
                    onClick={() => onLetter?.(item.id)}
                  >
                    {item.blank ? <span className={s.unfinished} /> : null}
                    {item.name}
                  </button>
                ))
              : null}
          </div>
        ) : (
          <Link key={one.id} {...look} href={`/CRM/write?folder=${one.id}`}>
            {inside}
          </Link>
        );
      })}
      <div className={s.apart}>{place('kind', 'Kind follow-ups')}</div>
    </nav>
  );
}
