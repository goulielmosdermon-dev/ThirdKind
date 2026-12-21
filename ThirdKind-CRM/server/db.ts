import path from 'node:path';

import { CrmError } from './errors';

/**
 * Two ways to reach the same Postgres schema: Supabase over REST, as the rest
 * of the site does, or an in-process Postgres for tests and local work.
 */
export type Db = {
  select<T>(
    table: string,
    where?: Record<string, string>,
    columns?: string[],
  ): Promise<T[]>;
  rpc<T>(name: string, args: Record<string, unknown>): Promise<T>;
};

function failure(message: string): CrmError {
  const known = /CRM_(CONFLICT|REFUSED) ?([^\n"\\]*)/.exec(message);
  if (known)
    return new CrmError(
      known[1] === 'CONFLICT'
        ? 'This changed somewhere else a moment ago. The latest version is loaded; your edit was not saved over it.'
        : (known[2] ?? 'Refused'),
      409,
    );
  if (/crm_contacts_email/.test(message))
    return new CrmError(
      'Someone with that email address is already in the CRM.',
      409,
    );
  if (/PGRST202|PGRST205|does not exist|schema cache/.test(message))
    return new CrmError('The CRM tables are not in the database yet.', 503);
  console.error('[crm] database:', message);
  return new CrmError('The database did not accept that.', 500);
}

const PAGE = 1000;

function supabase(url: string, key: string): Db {
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
  return {
    async select<T>(table: string, where = {}, columns = ['*']) {
      const rows: T[] = [];
      for (let from = 0; ; from += PAGE) {
        const query = new URLSearchParams({
          select: columns.join(','),
          order: 'id',
          limit: String(PAGE),
          offset: String(from),
        });
        for (const [column, value] of Object.entries(where))
          query.set(column, `eq.${value}`);
        const response = await fetch(`${url}/rest/v1/${table}?${query}`, {
          headers,
          cache: 'no-store',
        });
        if (!response.ok) throw failure(await response.text());
        const page = (await response.json()) as T[];
        rows.push(...page);
        if (page.length < PAGE) return rows;
      }
    },
    async rpc<T>(name: string, args: Record<string, unknown>) {
      const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(args),
        cache: 'no-store',
      });
      if (!response.ok) throw failure(await response.text());
      return (await response.json()) as T;
    },
  };
}

type Pg = {
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
};

export function postgres(pg: Pg): Db {
  const wrap = async <T>(run: () => Promise<T>) => {
    try {
      return await run();
    } catch (error) {
      throw failure(String(error));
    }
  };
  return {
    select: <T>(
      table: string,
      where: Record<string, string> = {},
      columns?: string[],
    ) =>
      wrap(async () => {
        const keys = Object.keys(where);
        const filter = keys
          .map((key, i) => `t.${key} = $${i + 1}`)
          .join(' and ');
        const { rows } = await pg.query<{ row: T }>(
          `select to_jsonb(t) as row from public.${table} t ${filter && `where ${filter}`} order by id`,
          Object.values(where),
        );
        if (!columns) return rows.map((item) => item.row);
        return rows.map(
          (item) =>
            Object.fromEntries(
              columns.map((key) => [
                key,
                (item.row as Record<string, unknown>)[key],
              ]),
            ) as T,
        );
      }),
    rpc: <T>(name: string, args: Record<string, unknown>) =>
      wrap(async () => {
        const entries = Object.entries(args);
        const list = entries
          .map(([key, value], i) =>
            value !== null && typeof value === 'object'
              ? `${key} => $${i + 1}::text::jsonb`
              : `${key} => $${i + 1}`,
          )
          .join(', ');
        const { rows } = await pg.query<{ value: T }>(
          `select public.${name}(${list}) as value`,
          entries.map(([, value]) =>
            value !== null && typeof value === 'object'
              ? JSON.stringify(value)
              : value,
          ),
        );
        return rows[0]!.value;
      }),
  };
}

/** Set for local work only: a folder holding an in-process Postgres. */
export function localFolder(): string | null {
  const folder = process.env.CRM_LOCAL_DB?.trim();
  return folder && process.env.NODE_ENV !== 'production' ? folder : null;
}

async function openLocal(folder: string): Promise<Db> {
  const { readFile, mkdir } = await import('node:fs/promises');
  // Held in a variable so the bundler leaves this development-only package out.
  const name = '@electric-sql/pglite';
  const { PGlite } = (await import(/* turbopackIgnore: true */ name)) as {
    PGlite: {
      create(
        dir: string,
      ): Promise<Pg & { exec(sql: string): Promise<unknown> }>;
    };
  };
  await mkdir(folder, { recursive: true });
  const pg = await PGlite.create(
    path.join(/* turbopackIgnore: true */ folder, 'pg'),
  );
  await pg.exec(
    await readFile(
      path.join(
        /* turbopackIgnore: true */ process.cwd(),
        'ThirdKind-CRM/sql/001_crm.sql',
      ),
      'utf8',
    ),
  );
  return postgres(pg);
}

// One connection per folder: two on the same files would damage them.
const store = globalThis as { crmLocalDbs?: Record<string, Promise<Db>> };

export async function getDb(): Promise<Db> {
  const folder = localFolder();
  if (folder) return ((store.crmLocalDbs ??= {})[folder] ??= openLocal(folder));
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new CrmError('Supabase is not configured.', 503);
  return supabase(url, key);
}
