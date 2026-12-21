'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

import type { CrmState } from '../core/types';

export class CallError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function answer<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as T & {
    error?: string;
  };
  if (!response.ok)
    throw new CallError(
      data.error ?? 'The CRM did not answer.',
      response.status,
    );
  return data;
}

export async function load<T>(path: string): Promise<T> {
  return answer<T>(await fetch(`/CRM/api/${path}`, { cache: 'no-store' }));
}

export async function call<T = unknown>(
  action: string,
  input: object = {},
): Promise<T> {
  return answer<T>(
    await fetch(`/CRM/api/act/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      // Lets the last words typed finish saving as the page closes.
      keepalive: JSON.stringify(input).length < 60_000,
    }),
  );
}

export type Crm = {
  state: CrmState;
  now: Date;
  /** Runs an action, reloads, and reports a failure. Undefined means it failed. */
  act: <T = unknown>(action: string, input?: object) => Promise<T | undefined>;
  /** For autosave: failures are thrown to the field that is saving. */
  save: <T = unknown>(action: string, input: object) => Promise<T>;
  refresh: () => Promise<void>;
  notify: (message: string) => void;
  open: (id: string, panel: 'person' | 'updates') => void;
};

export const CrmContext = createContext<Crm | null>(null);

export function useCrm(): Crm {
  const crm = useContext(CrmContext);
  if (!crm) throw new Error('Outside the CRM');
  return crm;
}

/**
 * A field that saves itself: shortly after typing stops, and at once on leaving
 * it. What is being typed is never replaced by something arriving from elsewhere.
 */
export function useAutosave(
  value: string,
  save: (text: string) => Promise<void>,
) {
  const [text, setText] = useState(value);
  const [problem, setProblem] = useState('');
  const [seen, setSeen] = useState(value);
  const [dirty, setDirty] = useState(false);
  const latest = useRef({ text, saved: value, value, missed: false, save });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const queue = useRef<Promise<void>>(Promise.resolve());

  if (value !== seen) {
    setSeen(value);
    if (!dirty) setText(value);
  }
  useEffect(() => {
    latest.current.save = save;
    if (latest.current.value === value) return;
    latest.current.value = value;
    if (!dirty) {
      latest.current.text = value;
      latest.current.saved = value;
    } else if (value !== latest.current.saved) latest.current.missed = true;
  });

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      const { text: now, saved, save: run } = latest.current;
      if (now === saved) {
        if (latest.current.missed) {
          // Typed back to where it was, and a newer value came in meanwhile.
          latest.current.missed = false;
          latest.current.text = latest.current.value;
          latest.current.saved = latest.current.value;
          setText(latest.current.value);
        }
        return setDirty(false);
      }
      try {
        await run(now);
        latest.current.saved = now;
        latest.current.missed = false;
        setProblem('');
        if (latest.current.text === now) setDirty(false);
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Not saved');
      }
    });
    return queue.current;
  }, []);

  useEffect(() => {
    const leave = () => void flush();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [flush]);

  return {
    text,
    problem,
    dirty,
    change(next: string) {
      setText(next);
      setDirty(true);
      latest.current.text = next;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
    },
    flush,
    /** Gives up what was typed here for what is stored. */
    discard() {
      clearTimeout(timer.current);
      latest.current.text = value;
      latest.current.saved = value;
      setText(value);
      setProblem('');
      setDirty(false);
    },
  };
}
