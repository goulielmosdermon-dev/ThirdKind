-- ThirdKind CRM. Run once in the Supabase SQL editor; safe to run again.
--
-- Every edit, from the website or from ChatGPT, goes through crm_commit, which
-- writes the rows and their before/after images in one transaction. That is
-- what makes undo, redo and the change history shared between the two.
-- Gmail facts (crm_messages) are recorded by crm_ingest / crm_settle and are
-- deliberately outside undo.

create table if not exists public.crm_contacts (
  id text primary key,
  name text not null default '',
  greeting text not null default '',
  company text not null default '',
  email text not null default '',
  other_emails jsonb not null default '[]',
  role text not null default '',
  language text not null default '',
  timezone text not null default '',
  relationship text not null default '',
  notes text not null default '',
  labels jsonb not null default '[]',
  summary text not null default '',
  summary_at timestamptz,
  review_reason text not null default '',
  first_contact date,
  last_contact date,
  source_url text not null default '',
  origin text not null default '',
  -- Kept, never deleted, so an import cannot bring the person back.
  removed_at timestamptz,
  removed_reason text not null default '',
  synced jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1
);
create unique index if not exists crm_contacts_email
  on public.crm_contacts (lower(email)) where email <> '';

-- Added with the spreadsheet import.
alter table public.crm_contacts add column if not exists phone text not null default '';
alter table public.crm_contacts add column if not exists address text not null default '';
alter table public.crm_contacts add column if not exists website text not null default '';
alter table public.crm_contacts add column if not exists country text not null default '';
alter table public.crm_contacts add column if not exists industry text not null default '';
-- The next action as written by hand. It is shown above the worked-out one.
alter table public.crm_contacts add column if not exists next_step text not null default '';

create table if not exists public.crm_lists (
  id text primary key,
  section text not null,
  name text not null,
  position int not null default 0,
  rows int not null default 20,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1
);

-- 'other' lists are people outside Letters and Kind follow-ups.
alter table public.crm_lists drop constraint if exists crm_lists_section_check;
alter table public.crm_lists add constraint crm_lists_section_check
  check (section in ('letters', 'kind', 'other'));

create table if not exists public.crm_memberships (
  id text primary key,
  contact_id text not null references public.crm_contacts (id),
  list_id text not null references public.crm_lists (id),
  position int not null default 0,
  posted_on date,
  outcome text check (outcome in ('not_replied', 'no', 'pending', 'yes')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1,
  unique (contact_id, list_id)
);

-- Where a letter stands when no postal date is known. 'sent' is for other lists.
alter table public.crm_memberships add column if not exists stage text not null default ''
  check (stage in ('', 'not_written', 'rewrite', 'written', 'posted', 'sent'));

-- Rows of the original spreadsheet, every filled cell, as [heading, value].
create table if not exists public.crm_details (
  id text primary key,
  contact_id text not null references public.crm_contacts (id),
  tab text not null,
  position int not null default 0,
  fields jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1
);
create index if not exists crm_details_contact on public.crm_details (contact_id);

create table if not exists public.crm_labels (
  id text primary key,
  name text not null,
  color text not null default '#f1f1f1',
  -- auto labels are worked out from recorded facts, never set by hand.
  auto boolean not null default false,
  system boolean not null default false,
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1
);

-- One draft per person per section: the id is "<contact>:<section>".
create table if not exists public.crm_drafts (
  id text primary key,
  contact_id text not null references public.crm_contacts (id),
  section text not null check (section in ('letters', 'kind')),
  step text not null default 'custom',
  subject text not null default '',
  body text not null default '',
  attachments jsonb not null default '[]',
  update_ids jsonb not null default '[]',
  account text not null default 'goulielmos@thirdkindcreative.com',
  status text not null default 'draft'
    check (status in ('draft', 'approved', 'claimed', 'failed', 'uncertain')),
  -- The frozen version that was reviewed: subject, body, recipient, time, hash.
  approved jsonb,
  problem text not null default '',
  edited_by text not null default 'website',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1,
  unique (contact_id, section)
);

create table if not exists public.crm_messages (
  id text primary key,
  contact_id text not null references public.crm_contacts (id),
  account text not null default '',
  kind text not null check (kind in
    ('sent', 'reply', 'scheduled', 'cancelled', 'bounce', 'auto_reply')),
  section text,
  step text,
  sender text not null default '',
  recipients jsonb not null default '[]',
  cc jsonb not null default '[]',
  subject text not null default '',
  body text not null default '',
  attachments jsonb not null default '[]',
  at timestamptz,
  gmail_id text,
  thread_id text,
  rfc_id text,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create unique index if not exists crm_messages_gmail
  on public.crm_messages (contact_id, account, gmail_id) where gmail_id is not null;
create unique index if not exists crm_messages_rfc
  on public.crm_messages (contact_id, rfc_id) where rfc_id is not null;
create index if not exists crm_messages_contact on public.crm_messages (contact_id, at);

create table if not exists public.crm_updates (
  id text primary key,
  contact_id text not null references public.crm_contacts (id),
  relevant boolean not null,
  person text not null default '',
  company text not null default '',
  summary text not null default '',
  event_date date,
  published_date date,
  source_url text not null default '',
  checked_at timestamptz not null default now(),
  used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1
);
create index if not exists crm_updates_contact on public.crm_updates (contact_id);

create table if not exists public.crm_files (
  id text primary key,
  contact_id text not null references public.crm_contacts (id),
  purpose text not null default 'other' check (purpose in ('email1', 'letter', 'other')),
  name text not null,
  mime text not null default 'application/octet-stream',
  size int not null default 0,
  path text not null,
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1
);

create table if not exists public.crm_letters (
  id text primary key,
  title text not null default '',
  body text not null default '',
  contact_id text references public.crm_contacts (id),
  list_id text references public.crm_lists (id),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1
);
-- A letter with a person is one written from a template, for their batch.
alter table public.crm_letters add column if not exists template_id text references public.crm_letters (id);
alter table public.crm_letters add column if not exists written text not null default '';

create table if not exists public.crm_settings (
  id text primary key,
  value jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1
);

create table if not exists public.crm_tasks (
  id text primary key,
  action text not null,
  contact_ids jsonb not null default '[]',
  draft_ids jsonb not null default '[]',
  status text not null default 'prepared'
    check (status in ('prepared', 'running', 'done', 'failed', 'cancelled')),
  result text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1
);

create table if not exists public.crm_reports (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.crm_accounts (
  id text primary key, -- the mailbox address
  token text not null default '', -- encrypted with CRM_SECRET
  last_sync timestamptz,
  problem text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.crm_attempts (
  id bigint generated always as identity primary key,
  source text not null,
  at timestamptz not null default now()
);

create table if not exists public.crm_history (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor text not null,
  label text not null,
  changes jsonb not null,
  coalesce_key text,
  undoable boolean not null default true,
  undone boolean not null default false,
  discarded boolean not null default false
);

-- ---------------------------------------------------------------- functions

create or replace function public.crm_tracked(p_table text) returns text
language sql immutable as $$
  select case when p_table in
    ('crm_contacts', 'crm_lists', 'crm_memberships', 'crm_labels', 'crm_drafts',
     'crm_details', 'crm_updates', 'crm_files', 'crm_letters', 'crm_settings', 'crm_tasks')
  then p_table end
$$;

-- What a row says, ignoring bookkeeping.
create or replace function public.crm_content(p_row jsonb) returns jsonb
language sql immutable as $$
  select p_row - 'version' - 'updated_at' - 'created_at' - 'synced'
$$;

create or replace function public.crm_read(p_table text, p_id text) returns jsonb
language plpgsql as $$
declare v jsonb;
begin
  execute format('select to_jsonb(t) from public.%I t where id = $1 for update', p_table)
    into v using p_id;
  return v;
end $$;

-- Makes a row equal p_row (null deletes it) and returns what was stored.
create or replace function public.crm_put(p_table text, p_id text, p_row jsonb) returns jsonb
language plpgsql as $$
declare v_cols text; v_sets text; v_version int; v jsonb; v_row jsonb;
begin
  if public.crm_tracked(p_table) is null then
    raise exception 'CRM_REFUSED unknown table %', p_table;
  end if;
  if p_row is null then
    execute format('delete from public.%I where id = $1', p_table) using p_id;
    return null;
  end if;
  execute format('select version from public.%I where id = $1', p_table)
    into v_version using p_id;
  v_row := p_row || jsonb_build_object(
    'id', p_id, 'updated_at', now(),
    'version', coalesce(v_version, (p_row->>'version')::int, 0) + 1);
  select string_agg(quote_ident(column_name), ', '),
         string_agg(format('%1$I = excluded.%1$I', column_name), ', ')
           filter (where column_name <> 'id')
    into v_cols, v_sets
    from information_schema.columns
   where table_schema = 'public' and table_name = p_table and v_row ? column_name;
  execute format(
    'insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1)
     on conflict (id) do update set %3$s returning to_jsonb(%1$I.*)', p_table, v_cols, v_sets)
    into v using v_row;
  return v;
end $$;

-- p_changes: [{table, id, patch | null (delete), base?: version, create?: true}]
create or replace function public.crm_commit(
  p_actor text, p_label text, p_changes jsonb,
  p_undoable boolean default true, p_key text default null
) returns jsonb language plpgsql as $$
declare
  c jsonb; v_before jsonb; v_after jsonb;
  -- Arrays, not one growing jsonb: thousands of rows would copy it each time.
  v_log jsonb[] := '{}'; v_rows jsonb[] := '{}';
  v_last public.crm_history;
begin
  perform pg_advisory_xact_lock(727001);
  for c in select * from jsonb_array_elements(p_changes) loop
    if public.crm_tracked(c->>'table') is null then
      raise exception 'CRM_REFUSED unknown table %', c->>'table';
    end if;
    v_before := public.crm_read(c->>'table', c->>'id');
    if coalesce((c->>'create')::boolean, false) and v_before is not null then
      raise exception 'CRM_CONFLICT % % already exists', c->>'table', c->>'id';
    end if;
    if c ? 'base' and (v_before is null or (v_before->>'version')::int <> (c->>'base')::int) then
      raise exception 'CRM_CONFLICT % % changed since it was read', c->>'table', c->>'id';
    end if;
    if jsonb_typeof(c->'patch') = 'object' then
      v_after := public.crm_put(c->>'table', c->>'id', coalesce(v_before, '{}') || (c->'patch'));
    else
      v_after := public.crm_put(c->>'table', c->>'id', null);
    end if;
    v_rows := array_append(v_rows, jsonb_build_object(
      'table', c->>'table', 'id', c->>'id', 'row', v_after));
    if public.crm_content(v_before) is distinct from public.crm_content(v_after) then
      v_log := array_append(v_log, jsonb_build_object(
        'table', c->>'table', 'id', c->>'id', 'before', v_before, 'after', v_after));
    end if;
  end loop;

  if cardinality(v_log) > 0 then
    if p_undoable then
      update public.crm_history set discarded = true where undone and not discarded;
    end if;
    select * into v_last from public.crm_history order by id desc limit 1;
    -- Typing in one field is one step of history, not one per autosave.
    if p_key is not null and p_undoable and v_last.coalesce_key = p_key and v_last.undoable
       and not v_last.undone and v_last.actor = p_actor
       and v_last.at > now() - interval '60 seconds'
       and cardinality(v_log) = 1 and jsonb_array_length(v_last.changes) = 1 then
      update public.crm_history
         set changes = jsonb_set(changes, '{0,after}', v_log[1]->'after'), at = now()
       where id = v_last.id;
    else
      insert into public.crm_history (actor, label, changes, undoable, coalesce_key)
      values (p_actor, p_label, to_jsonb(v_log), p_undoable, p_key);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'rows', to_jsonb(v_rows));
end $$;

-- Steps history back (or forward). A step whose rows have moved on since, say a
-- draft that Gmail has already scheduled, is refused and retired, never forced.
create or replace function public.crm_step(p_forward boolean) returns jsonb
language plpgsql as $$
declare
  h public.crm_history; c jsonb; v_from text; v_to text; v_ok boolean := true;
begin
  perform pg_advisory_xact_lock(727001);
  if p_forward then
    select * into h from public.crm_history
     where undone and not discarded and undoable order by id asc limit 1;
    v_from := 'before'; v_to := 'after';
  else
    select * into h from public.crm_history
     where undoable and not undone order by id desc limit 1;
    v_from := 'after'; v_to := 'before';
  end if;
  if h.id is null then
    return jsonb_build_object('ok', false, 'empty', true);
  end if;
  begin
    for c in
      select value from jsonb_array_elements(h.changes) with ordinality
       order by case when p_forward then ordinality else -ordinality end
    loop
      if public.crm_content(public.crm_read(c->>'table', c->>'id'))
         is distinct from public.crm_content(nullif(c->v_from, 'null'::jsonb)) then
        raise exception 'CRM_MOVED';
      end if;
      perform public.crm_put(c->>'table', c->>'id', nullif(c->v_to, 'null'::jsonb));
    end loop;
  exception when others then
    v_ok := false;
  end;
  if not v_ok then
    update public.crm_history set undoable = false where id = h.id;
    return jsonb_build_object('ok', false, 'conflict', true, 'label', h.label);
  end if;
  update public.crm_history set undone = not p_forward where id = h.id;
  return jsonb_build_object('ok', true, 'label', h.label, 'actor', h.actor);
end $$;

-- Records Gmail messages. A row whose id already exists may only move a
-- scheduled entry on; anything already recorded is left exactly as it was.
create or replace function public.crm_ingest(p_rows jsonb) returns jsonb
language plpgsql as $$
declare r jsonb; m public.crm_messages; v_added int := 0; v_moved int := 0; n int;
begin
  for r in select * from jsonb_array_elements(p_rows) loop
    m := jsonb_populate_record(null::public.crm_messages, r);
    update public.crm_messages set
      kind = m.kind, sender = coalesce(m.sender, sender),
      recipients = coalesce(m.recipients, recipients), cc = coalesce(m.cc, cc),
      subject = coalesce(m.subject, subject), body = coalesce(m.body, body),
      attachments = coalesce(m.attachments, attachments), at = coalesce(m.at, at),
      gmail_id = coalesce(m.gmail_id, gmail_id), thread_id = coalesce(m.thread_id, thread_id),
      rfc_id = coalesce(m.rfc_id, rfc_id), meta = meta || coalesce(m.meta, '{}')
    where id = m.id and kind = 'scheduled';
    get diagnostics n = row_count;
    if n > 0 then v_moved := v_moved + 1; continue; end if;
    insert into public.crm_messages
      (id, contact_id, account, kind, section, step, sender, recipients, cc, subject, body,
       attachments, at, gmail_id, thread_id, rfc_id, meta)
    values
      (m.id, m.contact_id, coalesce(m.account, ''), m.kind, m.section, m.step,
       coalesce(m.sender, ''), coalesce(m.recipients, '[]'), coalesce(m.cc, '[]'),
       coalesce(m.subject, ''), coalesce(m.body, ''), coalesce(m.attachments, '[]'),
       m.at, m.gmail_id, m.thread_id, m.rfc_id, coalesce(m.meta, '{}'))
    on conflict do nothing;
    get diagnostics n = row_count;
    v_added := v_added + n;
  end loop;
  return jsonb_build_object('ok', true, 'added', v_added, 'moved', v_moved);
end $$;

-- One worker may take an approved draft, once.
create or replace function public.crm_claim(p_draft text, p_hash text) returns jsonb
language plpgsql as $$
declare v jsonb;
begin
  update public.crm_drafts d set status = 'claimed', version = version + 1, updated_at = now()
   where id = p_draft and status = 'approved' and approved->>'hash' = p_hash
  returning to_jsonb(d.*) into v;
  return jsonb_build_object('ok', v is not null, 'draft', v);
end $$;

-- Gmail confirmed the approved version: keep it in the timeline, clear the draft.
create or replace function public.crm_settle(p_draft text, p_hash text, p_message jsonb)
returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform pg_advisory_xact_lock(727001);
  v := public.crm_read('crm_drafts', p_draft);
  if v is null or v->>'status' not in ('approved', 'claimed', 'uncertain')
     or v->'approved'->>'hash' is distinct from p_hash then
    return jsonb_build_object('ok', false);
  end if;
  perform public.crm_ingest(jsonb_build_array(p_message));
  update public.crm_updates set used_at = now(), version = version + 1
   where used_at is null and id in (select jsonb_array_elements_text(v->'update_ids'));
  delete from public.crm_drafts where id = p_draft;
  insert into public.crm_history (actor, label, changes, undoable)
  values ('gmail', 'Gmail confirmed a message', jsonb_build_array(jsonb_build_object(
    'table', 'crm_drafts', 'id', p_draft, 'before', v, 'after', null)), false);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.crm_synced(p_ids jsonb, p_account text, p_at timestamptz)
returns jsonb language plpgsql as $$
begin
  update public.crm_contacts set synced = synced || jsonb_build_object(p_account, p_at)
   where id in (select jsonb_array_elements_text(p_ids));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.crm_account(p_id text, p_patch jsonb) returns jsonb
language plpgsql as $$
begin
  insert into public.crm_accounts (id) values (p_id) on conflict do nothing;
  update public.crm_accounts set
    token = coalesce(p_patch->>'token', token),
    last_sync = coalesce((p_patch->>'last_sync')::timestamptz, last_sync),
    problem = coalesce(p_patch->>'problem', problem)
  where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.crm_report(p_id text, p_data jsonb) returns jsonb
language plpgsql as $$
begin
  insert into public.crm_reports (id, data) values (p_id, p_data);
  return jsonb_build_object('ok', true);
end $$;

-- Counts this sign-in failure (when p_failed) and says if the source is locked.
create or replace function public.crm_attempt(p_source text, p_failed boolean) returns jsonb
language plpgsql as $$
declare n int; v_all int;
begin
  if p_failed then insert into public.crm_attempts (source) values (p_source); end if;
  delete from public.crm_attempts where at < now() - interval '1 day';
  select count(*) filter (where source = p_source), count(*) into n, v_all
    from public.crm_attempts where at > now() - interval '15 minutes';
  return jsonb_build_object('locked', n >= 8 or v_all >= 60);
end $$;

-- ------------------------------------------------------------------- access
-- Closed to everyone but the server's key: RLS on, no policies, and the
-- functions are not callable by the public API roles.
do $$
declare t text; f text;
begin
  foreach t in array array['crm_contacts','crm_lists','crm_memberships','crm_labels',
    'crm_drafts','crm_messages','crm_updates','crm_files','crm_letters','crm_settings',
    'crm_details','crm_tasks','crm_reports','crm_accounts','crm_attempts','crm_history'] loop
    execute format('alter table public.%I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('revoke all on public.%I from anon, authenticated', t);
      execute format('grant all on public.%I to service_role', t);
    end if;
  end loop;
  for f in select p.oid::regprocedure::text from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like 'crm\_%' loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('revoke all on function %s from anon, authenticated', f);
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values ('crm', 'crm', false)
      on conflict (id) do nothing;
  end if;
end $$;

-- -------------------------------------------------------------------- seeds
insert into public.crm_labels (id, name, color, auto, system, position) values
  ('warm', 'Warm', '#fbeadb', false, false, 1),
  ('colder', 'Colder', '#e3eef7', false, false, 2),
  ('client', 'Client', '#e4f1e4', false, false, 3),
  ('replied', 'Replied', '#e4f1e4', false, true, 4),
  ('open_future', 'Open for future', '#f6f1d8', false, false, 5),
  ('not_now', 'Not now', '#ececec', false, false, 6),
  ('review', 'Review', '#fdf0c8', false, true, 7),
  ('do_not_contact', 'Do not contact', '#f8dcdc', false, true, 8),
  ('letter_posted', 'Letter posted', '#efe8f6', true, true, 9),
  ('followup_1', 'Follow-up 1 sent', '#e8e9f8', true, true, 10),
  ('followup_2', 'Follow-up 2 sent', '#e0e2f6', true, true, 11),
  ('followup_3', 'Follow-up 3 sent', '#d8dbf4', true, true, 12),
  ('images_sent', 'Letter images sent', '#efe8f6', true, true, 13),
  ('draft', 'Draft', '#f1f1f1', true, true, 14),
  ('scheduled', 'Scheduled', '#dcefe9', true, true, 15),
  ('call_1', 'Call 1', '#f7e6ee', false, false, 16),
  ('call_2', 'Call 2', '#f7e6ee', false, false, 17),
  ('call_3', 'Call 3', '#f7e6ee', false, false, 18)
on conflict (id) do nothing;
insert into public.crm_lists (id, section, name, position, rows) values
  ('kind', 'kind', 'Kind follow-ups', 0, 0),
  ('letters-unbatched', 'letters', 'No batch', 999, 0)
on conflict (id) do nothing;
insert into public.crm_settings (id, value) values
  ('update_interval_months', '1')
on conflict (id) do nothing;
notify pgrst, 'reload schema';
