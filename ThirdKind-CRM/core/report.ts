import {
  dossiers,
  inSection,
  isStopped,
  nextAction,
  outcomeOf,
  sequenceOf,
  updateCheckDue,
} from './sequence';
import { DAY, formatAt, formatDay } from './time';

import type { CrmState } from './types';

export type ReportRow = {
  contact_id: string;
  name: string;
  company: string;
  note: string;
};
export type Report = {
  overdue: ReportRow[];
  due: ReportRow[];
  unanswered: ReportRow[];
  replies: ReportRow[];
  scheduled: ReportRow[];
  review: ReportRow[];
  updateChecksDue: number;
};

export const REPORT_TITLES: [
  Exclude<keyof Report, 'updateChecksDue'>,
  string,
][] = [
  ['overdue', 'Overdue'],
  ['due', 'Due now'],
  ['replies', 'New replies this week'],
  ['unanswered', 'Unanswered outreach'],
  ['scheduled', 'Scheduled'],
  ['review', 'Needs review'],
];

export function buildReport(state: CrmState, now: Date): Report {
  const report: Report = {
    overdue: [],
    due: [],
    unanswered: [],
    replies: [],
    scheduled: [],
    review: [],
    updateChecksDue: 0,
  };
  for (const item of dossiers(state).values()) {
    const { contact } = item;
    if (isStopped(contact)) continue;
    const add = (key: (typeof REPORT_TITLES)[number][0], note: string) =>
      report[key].push({
        contact_id: contact.id,
        name: contact.name,
        company: contact.company,
        note,
      });
    const letters = inSection(item, 'letters', state.lists);
    const kind = inSection(item, 'kind', state.lists);
    const seen = new Set<string>();
    for (const section of ['letters', 'kind'] as const) {
      if (section === 'letters' ? !letters : !kind) continue;
      const next = nextAction(item, section, state.intervalMonths, now);
      if (seen.has(next.text)) continue;
      seen.add(next.text);
      if (next.tone === 'overdue') add('overdue', next.text);
      else if (next.tone === 'review') add('review', next.text);
      else if (next.tone === 'due') add('due', next.text);
    }
    if (!letters && !kind && contact.labels.includes('review'))
      add('review', contact.review_reason || 'Review');
    const reply = item.messages.findLast((row) => row.kind === 'reply');
    if (reply?.at && now.valueOf() - new Date(reply.at).valueOf() < 7 * DAY)
      add('replies', formatDay(reply.at));
    const sequence = sequenceOf(item);
    if (letters && outcomeOf(item, sequence) !== 'no' && !sequence.replied) {
      const last = item.messages.findLast(
        (row) => row.kind === 'sent' && row.step,
      );
      if (last?.at) add('unanswered', `Last email ${formatDay(last.at)}`);
    }
    for (const row of item.messages)
      if (row.kind === 'scheduled')
        add('scheduled', row.at ? formatAt(row.at) : 'Send time not recorded');
    if (kind && updateCheckDue(item, state.intervalMonths, now))
      report.updateChecksDue += 1;
  }
  return report;
}
