'use client';

import { useEffect, useState } from 'react';

import { counts, outcomeOf, sequenceOf } from '../core/sequence';
import { GREECE, formatAt, formatDay, isTimeZone } from '../core/time';

import { load, useCrm } from './client';
import s from './crm.module.css';
import { Field, LabelMenu, Panel, Tag } from './parts';

import type { Dossier } from '../core/sequence';
import type { Detail, FilePurpose, Message } from '../core/types';

export const OUTCOMES = [
  ['not_replied', 'Not replied', '#f0a24a'],
  ['no', 'No', '#e05a5a'],
  ['pending', 'Pending', '#ecc94b'],
  ['yes', 'Yes', '#5aa96a'],
] as const;

const KINDS = {
  sent: 'Sent',
  reply: 'Reply',
  scheduled: 'Scheduled',
  cancelled: 'Cancelled',
  bounce: 'Delivery failed',
  auto_reply: 'Out of office',
};

export function PersonPanel({
  item,
  onClose,
}: {
  item: Dossier;
  onClose: () => void;
}) {
  const { state, act, save, refresh, notify } = useCrm();
  const { contact } = item;
  const [timeline, setTimeline] = useState<Message[] | null>(null);
  const [busy, setBusy] = useState('');
  const [details, setDetails] = useState<Detail[]>([]);
  const mark = item.messages
    .map((row) => `${row.id}${row.kind}${row.at}`)
    .join();

  useEffect(() => {
    let live = true;
    load<Message[]>(`timeline?contact=${encodeURIComponent(contact.id)}`).then(
      (rows) => live && setTimeline(rows),
      () => live && setTimeline([]),
    );
    load<Detail[]>(`details?contact=${encodeURIComponent(contact.id)}`).then(
      (rows) => live && setDetails(rows),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [contact.id, mark]);

  const set = (key: string) => (text: string) =>
    save('updateContacts', { ids: [contact.id], patch: { [key]: text } });
  const total = counts(item);
  const letters = item.memberships.filter(
    (row) =>
      state.lists.find((list) => list.id === row.list_id)?.section ===
      'letters',
  );

  async function upload(files: FileList | null, purpose: FilePurpose) {
    for (const file of Array.from(files ?? [])) {
      setBusy(`Uploading ${file.name}`);
      try {
        const place = await save<{ path: string; url: string }>('startUpload', {
          contact_id: contact.id,
          name: file.name,
          size: file.size,
        });
        const sent = await fetch(place.url, {
          method: 'PUT',
          body: file,
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
        });
        if (!sent.ok) throw new Error(`${file.name} did not upload`);
        await save('addFile', {
          contact_id: contact.id,
          path: place.path,
          name: file.name,
          mime: file.type,
          size: file.size,
          purpose,
        });
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Upload failed');
      }
    }
    setBusy('');
    await refresh();
  }

  const entries = [
    ...(timeline ?? []).map((message) => ({
      key: message.id,
      at: message.at,
      message,
    })),
    ...letters
      .filter((row) => row.posted_on)
      .map((row) => ({ key: row.id, at: row.posted_on, message: null })),
  ].sort((a, b) => (b.at ?? '9').localeCompare(a.at ?? '9'));

  return (
    <Panel
      title={contact.name || contact.company || 'No name'}
      note={[contact.name && contact.company, contact.email]
        .filter(Boolean)
        .join(' · ')}
      onClose={onClose}
    >
      <div className={s.tags}>
        {state.labels
          .filter((label) => contact.labels.includes(label.id))
          .map((label) => (
            <Tag key={label.id} label={label} />
          ))}
        <LabelMenu ids={[contact.id]} current={contact.labels}>
          Edit labels
        </LabelMenu>
      </div>
      {contact.removed_at ? (
        <p className={s.alert}>
          Removed. {contact.removed_reason}{' '}
          <button
            type="button"
            className={s.link}
            onClick={() =>
              void act('setRemoved', { ids: [contact.id], removed: false })
            }
          >
            Restore
          </button>
        </p>
      ) : null}

      <h3>Details</h3>
      <Field label="Name" value={contact.name} onSave={set('name')} />
      <Field label="Company" value={contact.company} onSave={set('company')} />
      <Field
        label="Email"
        type="email"
        value={contact.email}
        onSave={set('email')}
      />
      <Field
        label="Other emails"
        value={contact.other_emails.join(', ')}
        onSave={(text) =>
          save('updateContacts', {
            ids: [contact.id],
            patch: { other_emails: text.split(/[,\s]+/).filter(Boolean) },
          })
        }
      />
      <Field
        label="Greeting"
        value={contact.greeting}
        placeholder="Name used after Hi"
        onSave={set('greeting')}
      />
      <Field label="Role" value={contact.role} onSave={set('role')} />
      <Field
        label="Language"
        value={contact.language}
        onSave={set('language')}
      />
      <Field
        label="Time zone"
        value={contact.timezone}
        list="crm-zones"
        placeholder="Not known"
        onSave={async (text) => {
          if (text && !isTimeZone(text))
            throw new Error('Choose one from the list');
          await set('timezone')(text);
        }}
      />
      <Field
        label="Relationship"
        value={contact.relationship}
        onSave={set('relationship')}
      />
      <Field label="Phone" value={contact.phone} onSave={set('phone')} />
      <Field
        label="Address"
        multiline
        value={contact.address}
        onSave={set('address')}
      />
      <Field label="Website" value={contact.website} onSave={set('website')} />
      <Field label="Country" value={contact.country} onSave={set('country')} />
      <Field
        label="Industry"
        value={contact.industry}
        onSave={set('industry')}
      />
      <Field
        label="Next action"
        multiline
        value={contact.next_step}
        onSave={set('next_step')}
      />
      <Field
        label="Notes"
        multiline
        value={contact.notes}
        onSave={set('notes')}
      />
      {contact.source_url ? (
        <a href={contact.source_url} target="_blank" rel="noreferrer">
          Original email evidence
        </a>
      ) : null}

      {letters.length ? (
        <>
          <h3>Letters</h3>
          {letters.map((row) => (
            <div key={row.id} className={s.field}>
              <span>
                {state.lists.find((list) => list.id === row.list_id)?.name}
              </span>
              <div className={s.row}>
                <label>
                  Posted{' '}
                  <input
                    type="date"
                    style={{ width: 'auto' }}
                    value={row.posted_on ?? ''}
                    onChange={(event) =>
                      void act('updateMemberships', {
                        ids: [row.id],
                        patch: { posted_on: event.target.value || null },
                      })
                    }
                  />
                </label>
                {row.posted_on ? null : (
                  <select
                    aria-label="Letter stage"
                    style={{ width: 'auto' }}
                    value={row.stage}
                    onChange={(event) =>
                      void act('updateMemberships', {
                        ids: [row.id],
                        patch: { stage: event.target.value },
                      })
                    }
                  >
                    <option value="">Stage not set</option>
                    <option value="not_written">Not written</option>
                    <option value="rewrite">To rewrite</option>
                    <option value="written">Written</option>
                    <option value="posted">Posted, date not known</option>
                  </select>
                )}
                <select
                  aria-label="Outcome"
                  style={{ width: 'auto' }}
                  value={row.outcome ?? ''}
                  onChange={(event) =>
                    void act('updateMemberships', {
                      ids: [row.id],
                      patch: { outcome: event.target.value || null },
                    })
                  }
                >
                  <option value="">
                    Automatic:{' '}
                    {
                      OUTCOMES.find(
                        ([id]) => id === outcomeOf(item, sequenceOf(item)),
                      )?.[1]
                    }
                  </option>
                  {OUTCOMES.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))}
        </>
      ) : null}

      {details.length ? <h3>Where this came from</h3> : null}
      {details.map((row) => (
        <details key={row.id} className={s.sheetRow}>
          <summary>{row.tab}</summary>
          {row.fields.map(([name, value], index) => (
            <div key={index} className={s.field}>
              <span>{name}</span>
              <div className={s.body}>
                {/^https?:\/\/\S+$/.test(value) ? (
                  <a href={value} target="_blank" rel="noreferrer">
                    {value}
                  </a>
                ) : (
                  value
                )}
              </div>
            </div>
          ))}
        </details>
      ))}

      <h3>Attachments</h3>
      <div className={s.files}>
        {item.files.map((file) => (
          <div key={file.id}>
            <a
              href={`/CRM/api/file?id=${file.id}`}
              target="_blank"
              rel="noreferrer"
              title={file.name}
            >
              {file.mime.startsWith('image/') ? (
                // Private files behind the sign-in: the image optimiser cannot reach them.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/CRM/api/file?id=${file.id}`}
                  alt={file.name}
                  loading="lazy"
                />
              ) : (
                file.name
              )}
            </a>
            <select
              aria-label={`Use of ${file.name}`}
              value={file.purpose}
              onChange={(event) =>
                void act('updateFile', {
                  id: file.id,
                  purpose:
                    event.target.value === 'delete' ? null : event.target.value,
                })
              }
            >
              <option value="email1">Email 1 image</option>
              <option value="letter">Letter photo</option>
              <option value="other">Other</option>
              <option value="delete">Delete</option>
            </select>
          </div>
        ))}
      </div>
      <div className={s.row} style={{ marginTop: 8 }}>
        {(
          [
            ['email1', 'Add Email 1 image'],
            ['letter', 'Add letter photos'],
            ['other', 'Add other file'],
          ] as const
        ).map(([purpose, name]) => (
          <label key={purpose} className={s.link} style={{ cursor: 'pointer' }}>
            {name}
            <input
              type="file"
              hidden
              multiple
              accept={purpose === 'other' ? undefined : 'image/*'}
              onChange={(event) => {
                void upload(event.target.files, purpose);
                event.target.value = '';
              }}
            />
          </label>
        ))}
        <span className={s.soft}>{busy}</span>
      </div>

      <h3>Conversation</h3>
      <div className={s.soft}>
        {total.sent} sent, {total.replies}{' '}
        {total.replies === 1 ? 'reply' : 'replies'}, {total.scheduled}{' '}
        scheduled, {total.drafts} {total.drafts === 1 ? 'draft' : 'drafts'}
      </div>
      {contact.summary ? (
        <p style={{ marginTop: 8 }}>
          {contact.summary}{' '}
          {contact.summary_at ? (
            <span className={s.soft}>({formatDay(contact.summary_at)})</span>
          ) : null}
        </p>
      ) : null}
      {timeline === null ? <p className={s.soft}>Loading</p> : null}
      {timeline && !entries.length ? (
        <p className={s.soft}>
          Nothing recorded yet.
          {contact.last_contact
            ? ` Last reply found: ${formatDay(contact.last_contact)}.`
            : ''}
        </p>
      ) : null}
      {entries.map(({ key, at, message }) =>
        message ? (
          <Entry key={key} message={message} />
        ) : (
          <div key={key} className={s.entry}>
            Letter posted{' '}
            <span className={s.soft}>{at ? formatDay(at) : ''}</span>
          </div>
        ),
      )}

      {!contact.removed_at ? (
        <div style={{ marginTop: 28 }}>
          <button
            type="button"
            className={s.link}
            onClick={() =>
              void act('setRemoved', {
                ids: [contact.id],
                removed: true,
                reason: 'Removed by hand',
              })
            }
          >
            Remove from the CRM
          </button>
        </div>
      ) : null}
    </Panel>
  );
}

function Entry({ message }: { message: Message }) {
  const { act } = useCrm();
  const note = typeof message.meta.note === 'string' ? message.meta.note : '';
  const [time, setTime] = useState('');
  return (
    <div className={s.entry}>
      <details open={message.kind !== 'sent' || message.body.length < 400}>
        <summary>
          {KINDS[message.kind]}{' '}
          <span className={s.soft}>
            {message.at
              ? `${formatAt(message.at)} Greece`
              : 'time not recorded'}
          </span>
          {message.subject ? ` · ${message.subject}` : ''}
        </summary>
        <div className={s.soft} style={{ margin: '4px 0 8px' }}>
          From {message.sender || message.account} to{' '}
          {message.recipients.join(', ')}
          {message.cc.length ? `, copied ${message.cc.join(', ')}` : ''}
        </div>
        <p>{message.body}</p>
        {note ? <p className={s.soft}>{note}</p> : null}
      </details>
      <div className={s.meta}>
        {message.attachments.map((file, index) =>
          file.file || file.gmail_attachment ? (
            <a
              key={index}
              href={`/CRM/api/attachment?message=${encodeURIComponent(message.id)}&index=${index}`}
              target="_blank"
              rel="noreferrer"
            >
              {file.name}
            </a>
          ) : (
            <span key={index}>{file.name}</span>
          ),
        )}
        {message.thread_id ? (
          <a
            href={`https://mail.google.com/mail/u/?authuser=${encodeURIComponent(message.account)}#all/${message.thread_id}`}
            target="_blank"
            rel="noreferrer"
          >
            Open in Gmail
          </a>
        ) : null}
        {message.kind === 'scheduled' ? (
          <>
            <label>
              Send time in Gmail{' '}
              <input
                type="datetime-local"
                value={time}
                onChange={(event) => setTime(event.target.value)}
              />
            </label>
            <button
              type="button"
              disabled={!time}
              onClick={() =>
                void act('updateScheduled', {
                  id: message.id,
                  at: new Date(time).toISOString(),
                })
              }
            >
              Save time
            </button>
            <button
              type="button"
              onClick={() =>
                void act('updateScheduled', { id: message.id, cancelled: true })
              }
            >
              I cancelled it in Gmail
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

export function UpdatesPanel({
  item,
  onClose,
}: {
  item: Dossier;
  onClose: () => void;
}) {
  return (
    <Panel
      title="Updates"
      note={[item.contact.name, item.contact.company]
        .filter(Boolean)
        .join(' · ')}
      onClose={onClose}
    >
      {item.updates.length ? null : <p className={s.soft}>Not checked yet.</p>}
      {item.updates.map((row) => (
        <div key={row.id} className={s.entry}>
          <div className={s.soft}>
            {row.event_date
              ? `Happened ${formatDay(row.event_date, 'UTC')}`
              : row.relevant
                ? 'Event date not recorded'
                : ''}
            {row.published_date
              ? `, published ${formatDay(row.published_date, 'UTC')}`
              : ''}
            {row.relevant
              ? ` · ${[row.person, row.company].filter(Boolean).join(', ')}`
              : ''}
          </div>
          <p>{row.summary}</p>
          <div className={s.meta}>
            <span>Checked {formatDay(row.checked_at, GREECE)}</span>
            {row.relevant ? (
              <span>
                {row.used_at ? 'Already used' : 'New: ready to draft'}
              </span>
            ) : null}
            {/^https?:/.test(row.source_url) ? (
              <a href={row.source_url} target="_blank" rel="noreferrer">
                Source
              </a>
            ) : null}
          </div>
        </div>
      ))}
    </Panel>
  );
}
