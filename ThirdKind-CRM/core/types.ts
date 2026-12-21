export type Section = 'letters' | 'kind';
export type Outcome = 'not_replied' | 'no' | 'pending' | 'yes';
export type Step =
  'email1' | 'email2' | 'email3' | 'images' | 'kind' | 'custom';

type Row = { id: string; version: number; updated_at: string };

export type Contact = Row & {
  name: string;
  greeting: string;
  company: string;
  email: string;
  other_emails: string[];
  role: string;
  language: string;
  timezone: string;
  relationship: string;
  notes: string;
  labels: string[];
  summary: string;
  summary_at: string | null;
  review_reason: string;
  first_contact: string | null;
  last_contact: string | null;
  source_url: string;
  phone: string;
  address: string;
  website: string;
  country: string;
  industry: string;
  next_step: string;
  origin: string;
  removed_at: string | null;
  removed_reason: string;
  synced: Record<string, string>;
};

/** One row of the original spreadsheet, as it was. */
export type Detail = Row & {
  contact_id: string;
  tab: string;
  position: number;
  fields: [string, string][];
};

/** What the Forbes list says about someone, for filtering. */
export type Facts = {
  rank: number | null;
  /** Billions of US dollars. */
  worth: number | null;
  source: string;
  /** YYYY-MM-DD, or empty. */
  born: string;
};

export type Stage =
  '' | 'not_written' | 'rewrite' | 'written' | 'posted' | 'sent';

export type List = Row & {
  section: Section | 'other';
  name: string;
  position: number;
  rows: number;
};

export type Membership = Row & {
  contact_id: string;
  list_id: string;
  position: number;
  posted_on: string | null;
  outcome: Outcome | null;
  stage: Stage;
};

export type Label = Row & {
  name: string;
  color: string;
  auto: boolean;
  system: boolean;
  position: number;
};

/** The frozen version that was reviewed and approved for scheduling. */
export type Approval = {
  hash: string;
  account: string;
  to: string;
  subject: string;
  body: string;
  attachments: string[];
  thread_id: string | null;
  send_at: string;
  timezone: string;
  step: Step;
  section: Section;
  task_id: string;
  /** The recent email the user saw and accepted when approving, if any. */
  recent: string | null;
};

export type Draft = Row & {
  contact_id: string;
  section: Section;
  step: Step;
  subject: string;
  body: string;
  attachments: string[];
  update_ids: string[];
  account: string;
  status: 'draft' | 'approved' | 'claimed' | 'failed' | 'uncertain';
  approved: Approval | null;
  problem: string;
  edited_by: string;
};

export type MessageKind =
  'sent' | 'reply' | 'scheduled' | 'cancelled' | 'bounce' | 'auto_reply';

export type MessageAttachment = {
  name: string;
  mime?: string;
  size?: number;
  gmail_attachment?: string;
  file?: string;
};

export type Message = {
  id: string;
  contact_id: string;
  account: string;
  kind: MessageKind;
  section: Section | null;
  step: Step | null;
  sender: string;
  recipients: string[];
  cc: string[];
  subject: string;
  body: string;
  attachments: MessageAttachment[];
  at: string | null;
  gmail_id: string | null;
  thread_id: string | null;
  rfc_id: string | null;
  meta: Record<string, unknown>;
};

/** A message without its text: all the table needs. */
export type MessageHead = Pick<
  Message,
  | 'id'
  | 'contact_id'
  | 'account'
  | 'kind'
  | 'section'
  | 'step'
  | 'at'
  | 'thread_id'
>;

export type Update = Row & {
  contact_id: string;
  relevant: boolean;
  person: string;
  company: string;
  summary: string;
  event_date: string | null;
  published_date: string | null;
  source_url: string;
  checked_at: string;
  used_at: string | null;
};

export type FilePurpose = 'email1' | 'letter' | 'other';

export type CrmFile = Row & {
  contact_id: string;
  purpose: FilePurpose;
  name: string;
  mime: string;
  size: number;
  path: string;
  position: number;
};

export type Letter = Row & {
  title: string;
  body: string;
  contact_id: string | null;
  list_id: string | null;
  /** The template it was written from. Null on a template itself. */
  template_id: string | null;
  /** What approving the template wrote, to tell whether it was edited since. */
  written: string;
  archived: boolean;
};

/** What the sidebar needs to list a letter. */
export type LetterHead = Pick<
  Letter,
  'id' | 'title' | 'contact_id' | 'list_id'
>;

export type LetterItem = LetterHead &
  Pick<Letter, 'template_id' | 'version'> & {
    edited: boolean;
    /** Something in it is still in braces. */
    blank: boolean;
  };

export type TaskAction =
  'refresh_conversations' | 'check_updates' | 'draft_kind' | 'schedule';

export type Task = Row & {
  action: TaskAction;
  contact_ids: string[];
  draft_ids: string[];
  status: 'prepared' | 'running' | 'done' | 'failed' | 'cancelled';
  result: string;
  created_at: string;
};

export type Account = {
  id: string;
  connected: boolean;
  last_sync: string | null;
  problem: string;
};

/** A logo kept in a batch's folder. */
export type Logo = {
  id: string;
  list_id: string;
  name: string;
  version: number;
};

export type CrmState = {
  contacts: Contact[];
  /** By contact id; only people from the Forbes list have any. */
  facts: Record<string, Facts>;
  lists: List[];
  memberships: Membership[];
  labels: Label[];
  drafts: Draft[];
  messages: MessageHead[];
  updates: Update[];
  files: CrmFile[];
  letters: LetterHead[];
  logos: Logo[];
  tasks: Task[];
  accounts: Account[];
  intervalMonths: number;
  undo: string | null;
  redo: string | null;
  gmailConfigured: boolean;
};
