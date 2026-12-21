'use client';

import { useEffect, useRef } from 'react';

import { useAutosave, useCrm } from './client';
import s from './crm.module.css';

import type { Label } from '../core/types';

export function Panel({
  title,
  note,
  onClose,
  wide,
  children,
}: {
  title: string;
  note?: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => before?.focus?.();
  }, []);
  return (
    <aside
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label={title}
      className={`${s.panel} ${wide ? s.wide : ''}`}
      style={{ outline: 'none' }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <div className={s.head}>
        <div>
          <h2>{title}</h2>
          {note ? <div className={s.soft}>{note}</div> : null}
        </div>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      {children}
    </aside>
  );
}

export function Tag({ label }: { label: Label }) {
  return (
    <span className={s.tag} style={{ background: label.color }}>
      {label.name}
    </span>
  );
}

/** One self-saving line or block of a person's details. */
export function Field({
  label,
  value,
  onSave,
  multiline,
  type = 'text',
  placeholder,
  list,
}: {
  label: string;
  value: string;
  onSave: (text: string) => Promise<unknown>;
  multiline?: boolean;
  type?: string;
  placeholder?: string;
  list?: string;
}) {
  const field = useAutosave(value, async (text) => {
    await onSave(text);
  });
  const props = {
    value: field.text,
    placeholder,
    onChange: (
      event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => field.change(event.target.value),
    onBlur: () => void field.flush(),
  };
  return (
    <label className={s.field}>
      <span>{label}</span>
      <span style={{ color: '#000' }}>
        {multiline ? (
          <textarea rows={2} {...props} />
        ) : (
          <input type={type} list={list} {...props} />
        )}
        {field.problem ? (
          <span className={s.alert}>{field.problem}</span>
        ) : null}
      </span>
    </label>
  );
}

/** Ticks labels on one person, or on everyone selected. */
export function LabelMenu({
  ids,
  current,
  children,
}: {
  ids: string[];
  current: string[];
  children: React.ReactNode;
}) {
  const { state, act } = useCrm();
  return (
    <Menu label={children}>
      {state.labels
        .filter((label) => !label.auto)
        .map((label) => {
          const on = current.includes(label.id);
          return (
            <label key={label.id} className={s.check}>
              <input
                type="checkbox"
                checked={on}
                onChange={() =>
                  void act('changeLabels', {
                    ids,
                    add: on ? [] : [label.id],
                    remove: on ? [label.id] : [],
                  })
                }
              />
              <Tag label={label} />
            </label>
          );
        })}
    </Menu>
  );
}

export function Menu({
  label,
  start = false,
  children,
}: {
  label: React.ReactNode;
  /** Open as soon as it appears. */
  start?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!start || !ref.current) return;
    ref.current.open = true;
    ref.current.querySelector<HTMLElement>('input, select')?.focus();
  }, [start]);
  useEffect(() => {
    const close = (event: PointerEvent | KeyboardEvent) => {
      const menu = ref.current;
      if (!menu?.open) return;
      if (
        event instanceof KeyboardEvent
          ? event.key === 'Escape'
          : !menu.contains(event.target as Node)
      )
        menu.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);
  return (
    <details ref={ref} className={s.menu}>
      <summary>{label}</summary>
      <div>{children}</div>
    </details>
  );
}

const ZONES =
  typeof Intl.supportedValuesOf === 'function'
    ? Intl.supportedValuesOf('timeZone')
    : [];

export function ZoneList() {
  return (
    <datalist id="crm-zones">
      {ZONES.map((zone) => (
        <option key={zone} value={zone} />
      ))}
    </datalist>
  );
}

/** What to hand to ChatGPT once a task is prepared. */
export function Prompt({
  task,
  action,
  count,
}: {
  task: string;
  action: string;
  count: number;
}) {
  const { notify } = useCrm();
  const text = `Use the ThirdKind CRM. Read its rules first, then run the prepared task "${action}" for ${count} ${count === 1 ? 'person' : 'people'}. Task id: ${task}`;
  return (
    <>
      <p>Ready. Paste this into ChatGPT to run it.</p>
      <div className={s.prompt}>{text}</div>
      <button
        type="button"
        className={`${s.button} ${s.primary}`}
        onClick={() =>
          void navigator.clipboard.writeText(text).then(
            () => notify('Copied'),
            () => notify('Select the text and copy it'),
          )
        }
      >
        Copy
      </button>
    </>
  );
}

export function FolderIcon() {
  return (
    <svg width="18" height="15" viewBox="0 0 18 15" aria-hidden>
      <path
        d="M1 14V1.5h5.5l2 2.5H17v10z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function LetterIcon() {
  return (
    <svg width="14" height="17" viewBox="0 0 14 17" aria-hidden>
      <path
        d="M1 1h8l4 4v11H1zM9 1v4h4M3.8 8.2h6.4M3.8 10.6h6.4M3.8 13h4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CopyIcon() {
  return (
    <svg width="12" height="13" viewBox="0 0 12 13" aria-hidden>
      <path
        d="M3.5 3.5h8v9h-8zM8.5 3.5v-3h-8v9h3"
        fill="none"
        stroke="currentColor"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const BAR_ICONS = {
  saved:
    'M16.5 9a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0zM5.8 9.2l2.3 2.3 4.2-4.8',
  saving:
    'M16.5 9a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0zM5.6 9h.01M9 9h.01M12.4 9h.01',
  undo: 'M5.5 2.5 2 6l3.5 3.5M2 6h9a4.5 4.5 0 0 1 0 9H6',
  redo: 'M12.5 2.5 16 6l-3.5 3.5M16 6H7a4.5 4.5 0 0 0 0 9h5',
  report: 'M1.5 16.5h15M4 16.5V10M9 16.5V2.5M14 16.5V6.5',
  tasks: 'M1.5 4l1.4 1.4L5.5 2.6M1.5 12.5l1.4 1.4 2.6-2.8M8.5 4.5h8M8.5 13h8',
  history: 'M2 3v4h4M2.3 7A7.2 7.2 0 1 1 1.8 9.8M9 5v4.4l3 1.8',
  settings:
    'M1.5 5h7M12.5 5h4M1.5 13h4M9.5 13h7M12.5 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM9.5 13a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
};

export function BarIcon({ name }: { name: keyof typeof BAR_ICONS }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <path
        d={BAR_ICONS[name]}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
