'use client';

import { useEffect, useRef } from 'react';

import { ACCOUNTS, DEFAULT_ACCOUNT, STEP_NAMES } from '../core/templates';
import { formatAt } from '../core/time';

import { useAutosave, useCrm } from './client';
import s from './crm.module.css';

import type { Dossier } from '../core/sequence';
import type { Draft, Section } from '../core/types';

/** The first column: a draft that is written in place and saves itself. */
export function DraftCell({
  item,
  section,
}: {
  item: Dossier;
  section: Section;
}) {
  const { save, act, notify } = useCrm();
  const draft = item.drafts.find((row) => row.section === section);
  const latest = draft?.version ?? null;
  const version = useRef<number | null>(latest);
  const arrived = useRef<number | null>(latest);
  const held = useRef(draft?.id);

  async function write(key: 'body' | 'subject' | 'account', text: string) {
    // Clearing an unwritten row is nothing to save.
    if (version.current === null && !text.trim()) return;
    const saved = await save<Draft>('saveDraft', {
      contact_id: item.contact.id,
      section,
      base: version.current,
      patch: { [key]: text },
    });
    version.current = saved.version;
    held.current = saved.id;
  }
  const body = useAutosave(draft?.body ?? '', (text) => write('body', text));
  const subject = useAutosave(draft?.subject ?? '', (text) =>
    write('subject', text),
  );
  const typing = body.dirty || subject.dirty;
  const id = draft?.id;
  useEffect(() => {
    // A version that lands mid-sentence is not adopted: saving on top of it
    // would silently replace what someone else wrote. The server refuses that
    // save, and the choice is offered instead.
    if (typing || arrived.current === latest) return;
    arrived.current = latest;
    // The table can lag behind what this cell has just saved.
    const behind =
      id === held.current && (latest ?? 0) < (version.current ?? 0);
    if (behind) return;
    version.current = latest;
    held.current = id;
  }, [id, latest, typing]);
  const problem = body.problem || subject.problem;
  const locked = draft?.status === 'claimed' || draft?.status === 'uncertain';
  const who = item.contact.name || item.contact.company;

  return (
    <td className={s.draft}>
      {draft ? (
        <input
          className={s.subject}
          aria-label={`Subject to ${who}`}
          placeholder="Subject"
          value={subject.text}
          readOnly={locked}
          onChange={(event) => subject.change(event.target.value)}
          onBlur={() => void subject.flush()}
        />
      ) : null}
      <textarea
        aria-label={`Draft to ${who}`}
        rows={1}
        value={body.text}
        readOnly={locked}
        onChange={(event) => body.change(event.target.value)}
        onBlur={() => void body.flush()}
      />
      {problem ? (
        <div className={`${s.meta} ${s.alert}`}>
          {problem}
          {problem.startsWith('This changed') ? (
            <>
              <button
                type="button"
                onClick={() => {
                  version.current = latest;
                  void body.flush();
                  void subject.flush();
                }}
              >
                Keep mine
              </button>
              <button
                type="button"
                onClick={() => {
                  body.discard();
                  subject.discard();
                }}
              >
                Use the latest
              </button>
            </>
          ) : null}
        </div>
      ) : null}
      {draft ? (
        <div className={s.meta}>
          <span>{STEP_NAMES[draft.step]}</span>
          <select
            aria-label="Sending account"
            value={draft.account || DEFAULT_ACCOUNT}
            disabled={locked}
            onChange={(event) =>
              void write('account', event.target.value).catch((error: Error) =>
                notify(error.message),
              )
            }
          >
            {ACCOUNTS.map((account) => (
              <option key={account}>{account}</option>
            ))}
          </select>
          {draft.attachments.length ? (
            <span>
              {draft.attachments
                .map(
                  (id) =>
                    item.files.find((file) => file.id === id)?.name ??
                    'missing file',
                )
                .join(', ')}
            </span>
          ) : null}
          {draft.approved ? (
            <span>Approved for {formatAt(draft.approved.send_at)} Greece</span>
          ) : null}
          {draft.status === 'approved' ? (
            <button
              type="button"
              onClick={() =>
                void act('unapprove', { id: draft.id, base: draft.version })
              }
            >
              Withdraw
            </button>
          ) : null}
          {locked ? (
            <>
              <span className={s.alert}>
                {draft.problem || 'Being scheduled'}
              </span>
              <button
                type="button"
                onClick={() =>
                  void act('resolveUncertain', {
                    id: draft.id,
                    scheduled: true,
                  })
                }
              >
                It is scheduled in Gmail
              </button>
              <button
                type="button"
                onClick={() =>
                  void act('resolveUncertain', {
                    id: draft.id,
                    scheduled: false,
                  })
                }
              >
                It is not
              </button>
            </>
          ) : draft.problem ? (
            <span className={s.alert}>{draft.problem}</span>
          ) : null}
          {draft.status === 'draft' || draft.status === 'failed' ? (
            <button
              type="button"
              onClick={() =>
                void act('deleteDraft', { id: draft.id, base: draft.version })
              }
            >
              Delete
            </button>
          ) : null}
        </div>
      ) : null}
    </td>
  );
}
