'use client';

import { useEffect, useState } from 'react';

import { REPORT_TITLES } from '../core/report';
import {
  hardBlockers,
  readyUpdates,
  recentContact,
  stepProblems,
} from '../core/sequence';
import { LETTER_STEPS } from '../core/templates';
import { GREECE, dayIn, formatAt, formatDay, zonedToUtc } from '../core/time';

import { load, useCrm } from './client';
import s from './crm.module.css';
import { Field, Panel, Prompt } from './parts';

import type { Report } from '../core/report';
import type { Dossier } from '../core/sequence';
import type { LetterStep } from '../core/templates';
import type { Label, Section, TaskAction } from '../core/types';

function nextWeekday(): string {
  const day = new Date();
  do day.setDate(day.getDate() + 1);
  while (day.getDay() === 0 || day.getDay() === 6);
  return dayIn(GREECE, day);
}

/** Shows exactly what will be scheduled, for whom and when, before approving it. */
export function ScheduleDialog({
  items,
  section,
  onClose,
}: {
  items: Dossier[];
  section: Section;
  onClose: () => void;
}) {
  const { act, save, now } = useCrm();
  const [day, setDay] = useState(nextWeekday);
  const [time, setTime] = useState('08:22');
  const [own, setOwn] = useState<
    Record<string, { day?: string; time?: string }>
  >({});
  const [left, setLeft] = useState<string[]>([]);
  const [anyway, setAnyway] = useState<string[]>([]);
  const [task, setTask] = useState<{ id: string; count: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const rows = items.map((item) => {
    const draft = item.drafts.find(
      (one) => one.section === section && one.body.trim(),
    );
    const at = {
      day: own[item.contact.id]?.day ?? day,
      time: own[item.contact.id]?.time ?? time,
    };
    const when = zonedToUtc(at.day, at.time, item.contact.timezone);
    const recent = recentContact(item, section, when ?? now);
    const step = LETTER_STEPS.includes(draft?.step as LetterStep)
      ? (draft!.step as LetterStep)
      : null;
    const problem = !draft
      ? 'No draft'
      : draft.status === 'approved'
        ? 'Already approved'
        : draft.status === 'claimed' || draft.status === 'uncertain'
          ? 'May already be in Gmail'
          : (hardBlockers(item, section)[0] ??
            (section === 'letters' && step
              ? stepProblems(item, step)[0]
              : undefined) ??
            (!item.contact.timezone
              ? 'Time zone not known'
              : !when
                ? 'Set a day and time'
                : when <= now
                  ? 'That time has passed'
                  : recent && !anyway.includes(item.contact.id)
                    ? `Emailed on ${formatDay(recent.at!)}`
                    : ''));
    return { item, draft, at, when, recent, problem };
  });
  const ready = rows.filter(
    (row) => !row.problem && !left.includes(row.item.contact.id),
  );

  async function approve() {
    setBusy(true);
    const result = await act<{ task_id: string }>('approve', {
      items: ready.map(({ draft, at, recent }) => ({
        draft_id: draft!.id,
        base: draft!.version,
        ...at,
        recent_ok: Boolean(recent),
      })),
    });
    setBusy(false);
    if (result) setTask({ id: result.task_id, count: ready.length });
  }

  if (task)
    return (
      <Panel title="Approved to schedule" onClose={onClose}>
        <p style={{ marginBottom: 10 }}>
          These exact versions are frozen. Nothing is in Gmail until ChatGPT
          schedules it there and the CRM has matched it.
        </p>
        <Prompt task={task.id} action="Schedule" count={task.count} />
      </Panel>
    );

  return (
    <Panel
      wide
      title="Schedule in Gmail"
      note="Times are on each recipient’s clock"
      onClose={onClose}
    >
      <div className={s.row} style={{ marginBottom: 12 }}>
        <label>
          Day{' '}
          <input
            type="date"
            value={day}
            onChange={(event) => setDay(event.target.value)}
          />
        </label>
        <label>
          Time{' '}
          <input
            type="time"
            value={time}
            onChange={(event) => setTime(event.target.value)}
          />
        </label>
        <button
          type="button"
          className={s.link}
          onClick={() => setTime('08:22')}
        >
          8:22 am
        </button>
      </div>
      {rows.map(({ item, draft, at, when, recent, problem }) => {
        const { contact } = item;
        const change = (patch: { day?: string; time?: string }) =>
          setOwn({ ...own, [contact.id]: { ...own[contact.id], ...patch } });
        return (
          <div key={contact.id} className={s.entry}>
            <div className={s.row}>
              <input
                type="checkbox"
                aria-label={`Include ${contact.name}`}
                disabled={Boolean(problem)}
                checked={!problem && !left.includes(contact.id)}
                onChange={() =>
                  setLeft(
                    left.includes(contact.id)
                      ? left.filter((id) => id !== contact.id)
                      : [...left, contact.id],
                  )
                }
              />
              <strong style={{ fontWeight: 500 }}>
                {contact.name || contact.company}
              </strong>
              <span className={s.soft}>{contact.email}</span>
              <span className={s.grow} />
              {problem ? <span className={s.alert}>{problem}</span> : null}
            </div>
            {draft ? (
              <>
                <div className={s.soft} style={{ margin: '6px 0' }}>
                  From {draft.account} · {draft.subject || 'no subject'}
                  {draft.attachments.length
                    ? ` · ${draft.attachments.map((id) => item.files.find((file) => file.id === id)?.name ?? 'missing file').join(', ')}`
                    : ''}
                </div>
                <p>{draft.body}</p>
                <div className={s.row} style={{ marginTop: 6 }}>
                  <input
                    type="date"
                    aria-label="Day"
                    value={at.day}
                    onChange={(event) => change({ day: event.target.value })}
                  />
                  <input
                    type="time"
                    aria-label="Time"
                    value={at.time}
                    onChange={(event) => change({ time: event.target.value })}
                  />
                  <span style={{ width: 300 }}>
                    <Field
                      label="Time zone"
                      list="crm-zones"
                      value={contact.timezone}
                      placeholder="Choose one"
                      onSave={(text) =>
                        save('updateContacts', {
                          ids: [contact.id],
                          patch: { timezone: text },
                        })
                      }
                    />
                  </span>
                  {when ? (
                    <span className={s.soft}>
                      {formatAt(when, GREECE)} in Greece
                    </span>
                  ) : null}
                </div>
                {recent?.at ? (
                  <label className={s.check}>
                    <input
                      type="checkbox"
                      checked={anyway.includes(contact.id)}
                      onChange={() =>
                        setAnyway(
                          anyway.includes(contact.id)
                            ? anyway.filter((id) => id !== contact.id)
                            : [...anyway, contact.id],
                        )
                      }
                    />
                    Emailed on {formatDay(recent.at)}. Include them anyway
                  </label>
                ) : null}
              </>
            ) : null}
          </div>
        );
      })}
      <div className={s.row} style={{ marginTop: 18 }}>
        <button
          type="button"
          className={`${s.button} ${s.primary}`}
          disabled={!ready.length || busy}
          onClick={() => void approve()}
        >
          Approve {ready.length} of {rows.length}
        </button>
        <span className={s.soft}>The rest stay as drafts.</span>
      </div>
    </Panel>
  );
}

const ABOUT: Partial<Record<TaskAction, [string, string]>> = {
  refresh_conversations: [
    'Refresh conversations',
    'ChatGPT reads their email history and updates each conversation summary. It writes to nobody.',
  ],
  check_updates: [
    'Check updates',
    'ChatGPT looks for news about each person and company since the last check and saves what it finds, with sources.',
  ],
  draft_kind: [
    'Draft kind emails',
    'ChatGPT writes a short draft into the first column. People who already have a draft or a scheduled email are skipped.',
  ],
};

export function TaskDialog({
  action,
  items,
  onClose,
}: {
  action: TaskAction;
  items: Dossier[];
  onClose: () => void;
}) {
  const { act, now } = useCrm();
  const [task, setTask] = useState('');
  const [title, about] = ABOUT[action]!;
  const rows = items.map((item) => ({
    item,
    problem:
      action === 'draft_kind'
        ? item.drafts.some(
            (draft) => draft.section === 'kind' && draft.body.trim(),
          )
          ? 'Already has a draft'
          : (hardBlockers(item, 'kind')[0] ??
            (recentContact(item, 'kind', now) ? 'Emailed recently' : ''))
        : item.contact.labels.includes('do_not_contact') ||
            item.contact.removed_at
          ? 'Excluded'
          : '',
  }));
  const ready = rows.filter((row) => !row.problem);
  return (
    <Panel
      title={title}
      note={`${ready.length} of ${rows.length} selected people`}
      onClose={onClose}
    >
      {task ? (
        <Prompt task={task} action={title} count={ready.length} />
      ) : (
        <>
          <p>{about}</p>
          <button
            type="button"
            className={`${s.button} ${s.primary}`}
            style={{ margin: '12px 0' }}
            disabled={!ready.length}
            onClick={() =>
              void act<{ task_id: string }>('createTask', {
                action,
                ids: ready.map((row) => row.item.contact.id),
              }).then((result) => result && setTask(result.task_id))
            }
          >
            Prepare for {ready.length}
          </button>
        </>
      )}
      {rows.map(({ item, problem }) => (
        <div
          key={item.contact.id}
          className={`${s.entry} ${s.row}`}
          style={{ padding: '6px 0' }}
        >
          <span className={problem ? s.soft : undefined}>
            {[item.contact.name, item.contact.company]
              .filter(Boolean)
              .join(', ')}
          </span>
          <span className={s.grow} />
          <span className={s.soft}>
            {problem ||
              (action === 'draft_kind' && readyUpdates(item).length
                ? 'New update'
                : '')}
          </span>
        </div>
      ))}
    </Panel>
  );
}

type Saved = { id: string; created_at: string; data: Report };

export function ReportPanel({ onClose }: { onClose: () => void }) {
  const { act, open } = useCrm();
  const [reports, setReports] = useState<Saved[]>([]);
  const [shown, setShown] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    load<Saved[]>('reports').then(setReports, () => undefined);
  }, []);
  const report = reports[shown];
  return (
    <Panel title="Weekly review" onClose={onClose}>
      <div className={s.row}>
        <button
          type="button"
          className={`${s.button} ${s.primary}`}
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void act<Saved>('weeklyReview').then((made) => {
              setBusy(false);
              if (!made) return;
              setReports((all) => [made, ...all]);
              setShown(0);
            });
          }}
        >
          Run the review
        </button>
        {reports.length ? (
          <select
            aria-label="Earlier reviews"
            value={shown}
            onChange={(event) => setShown(Number(event.target.value))}
          >
            {reports.map((one, index) => (
              <option key={one.id} value={index}>
                {formatAt(one.created_at)}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      {report
        ? REPORT_TITLES.map(([key, title]) => (
            <section key={key}>
              <h3>
                {title}{' '}
                <span className={s.soft}>{report.data[key].length}</span>
              </h3>
              {report.data[key].map((row, index) => (
                <div
                  key={`${row.contact_id}${index}`}
                  className={s.row}
                  style={{ padding: '3px 0' }}
                >
                  <button
                    type="button"
                    className={s.name}
                    onClick={() => open(row.contact_id, 'person')}
                  >
                    {[row.name, row.company].filter(Boolean).join(', ')}
                  </button>
                  <span className={s.grow} />
                  <span className={s.soft}>{row.note}</span>
                </div>
              ))}
            </section>
          ))
        : null}
      {report ? (
        <p style={{ marginTop: 20 }}>
          Update check due for {report.data.updateChecksDue} people.
        </p>
      ) : null}
    </Panel>
  );
}

type Step = {
  id: number;
  at: string;
  actor: string;
  label: string;
  undone: boolean;
  undoable: boolean;
};
const WHO: Record<string, string> = {
  website: 'You',
  chatgpt: 'ChatGPT',
  gmail: 'Gmail',
  import: 'Import',
  system: 'CRM',
};

export function HistoryPanel({ onClose }: { onClose: () => void }) {
  const { state } = useCrm();
  const [steps, setSteps] = useState<Step[]>([]);
  useEffect(() => {
    load<Step[]>('history').then(setSteps, () => undefined);
  }, [state]);
  return (
    <Panel title="History" note="The last 200 changes" onClose={onClose}>
      {steps.map((step) => (
        <div key={step.id} className={s.row} style={{ padding: '5px 0' }}>
          <span className={step.undone ? s.soft : undefined}>
            {step.label}
            {step.undone ? ' (undone)' : ''}
          </span>
          <span className={s.grow} />
          <span className={s.soft}>
            {WHO[step.actor] ?? step.actor}, {formatAt(step.at)}
          </span>
        </div>
      ))}
    </Panel>
  );
}

export function TasksPanel({ onClose }: { onClose: () => void }) {
  const { state, act } = useCrm();
  return (
    <Panel title="Tasks for ChatGPT" onClose={onClose}>
      {state.tasks.length ? null : <p className={s.soft}>Nothing prepared.</p>}
      {state.tasks.slice(0, 50).map((task) => {
        const open = task.status === 'prepared' || task.status === 'running';
        const name = ABOUT[task.action]?.[0] ?? 'Schedule';
        return (
          <div key={task.id} className={s.entry}>
            <div className={s.row}>
              {name}, {task.contact_ids.length}
              <span className={s.soft}>
                {task.status}, {formatAt(task.created_at)}
              </span>
              <span className={s.grow} />
              {open ? (
                <button
                  type="button"
                  className={s.link}
                  onClick={() => void act('cancelTask', { id: task.id })}
                >
                  Cancel
                </button>
              ) : null}
            </div>
            {task.result ? <p>{task.result}</p> : null}
            {open ? (
              <Prompt
                task={task.id}
                action={name}
                count={task.contact_ids.length}
              />
            ) : null}
          </div>
        );
      })}
    </Panel>
  );
}

function LabelRow({ label }: { label: Label }) {
  const { save, act } = useCrm();
  return (
    <div className={s.row}>
      <input
        type="color"
        aria-label={`Colour of ${label.name}`}
        style={{ width: 22, height: 22 }}
        defaultValue={label.color}
        onBlur={(event) => {
          if (event.target.value !== label.color)
            void act('saveLabel', { id: label.id, color: event.target.value });
        }}
      />
      <span className={s.grow}>
        <Field
          label={
            label.auto ? 'Automatic' : label.system ? 'Built in' : 'By hand'
          }
          value={label.name}
          onSave={(name) => save('saveLabel', { id: label.id, name })}
        />
      </span>
      {label.system ? null : (
        <button
          type="button"
          className={s.link}
          onClick={() => void act('deleteLabel', { id: label.id })}
        >
          Delete
        </button>
      )}
    </div>
  );
}

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const { state, act } = useCrm();
  return (
    <Panel title="Settings" onClose={onClose}>
      <h3>Gmail</h3>
      {state.accounts.map((account) => (
        <div key={account.id} className={s.row} style={{ padding: '4px 0' }}>
          {account.id}
          <span className={account.problem ? s.alert : s.soft}>
            {account.problem ||
              (account.connected
                ? account.last_sync
                  ? `Synced ${formatAt(account.last_sync)}`
                  : 'Connected, not synced yet'
                : 'Not connected')}
          </span>
          <span className={s.grow} />
          {state.gmailConfigured ? (
            <a
              href={`/CRM/api/gmail-connect?account=${encodeURIComponent(account.id)}`}
            >
              {account.connected ? 'Reconnect' : 'Connect'}
            </a>
          ) : null}
        </div>
      ))}
      <p className={s.soft}>
        {state.gmailConfigured
          ? 'The CRM can only read these mailboxes. It cannot send.'
          : 'Google has to be set up first: see ThirdKind-CRM/README.md.'}
      </p>
      <h3>Update checks</h3>
      <label>
        Remind me every{' '}
        <select
          value={state.intervalMonths}
          onChange={(event) =>
            void act('setInterval', { months: Number(event.target.value) })
          }
        >
          <option value={1}>month</option>
          <option value={2}>two months</option>
        </select>
      </label>
      <h3>Labels</h3>
      {state.labels.map((label) => (
        <LabelRow key={label.id} label={label} />
      ))}
      <button
        type="button"
        className={s.link}
        style={{ marginTop: 8 }}
        onClick={() => void act('saveLabel', { name: 'New label' })}
      >
        Add a label
      </button>
      <h3>Session</h3>
      <form action="/CRM/api/sign-out" method="post">
        <button type="submit" className={s.link}>
          Sign out
        </button>
      </form>
    </Panel>
  );
}
