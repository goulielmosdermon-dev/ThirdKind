# ThirdKind CRM

Private outreach CRM at `/CRM`, with a page for writing letters at `/CRM/write`.

A letter written there is a template. Approving it for a batch writes one letter per person, kept in that batch's folder and edited separately, on the page or by ChatGPT (`list_letters`, `get_letter`, `edit_letter`). Approving again adds new people and renews untouched letters; edited and deleted ones are left alone. Each person's letter opens over the table from the icon beside their name, and the folder icon shows a batch's letters as pages, where several can be ticked and deleted at once. Beside each batch's folder is its Logos folder, for SVGs. Images in letters are kept in the file store under `letters/`.

## What is where

| Folder     | Holds                                                            |
| ---------- | ---------------------------------------------------------------- |
| `sql/`     | The database, in one file                                        |
| `core/`    | The sequence, templates, rules, times and report                 |
| `server/`  | Saving, Gmail (read only), ChatGPT access, sign-in               |
| `ui/`      | The screens                                                      |
| `plugin/`  | The ChatGPT plugin                                               |
| `scripts/` | The import                                                       |
| `private/` | Contacts, drafts and photographs. Kept out of git. Back this up. |

The addresses themselves are in `app/CRM` and `app/.well-known`.

## Setting it up

1. **Database.** In Supabase, open the SQL editor, paste `sql/001_crm.sql` and run it. It can be run again safely.
2. **Settings.** Add these in Vercel and in `.env.local`:

   | Name                                       | Value                                                                        |
   | ------------------------------------------ | ---------------------------------------------------------------------------- |
   | `CRM_PASSWORD`                             | The password for `/CRM`                                                      |
   | `CRM_SECRET`                               | `openssl rand -hex 32`. Changing it signs everyone out and disconnects Gmail |
   | `CRM_API_TOKEN`                            | `openssl rand -hex 32`, for the plugin                                       |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | From step 4                                                                  |

   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are already used by the site.

3. **Import.** From `site/`:

   ```sh
   pnpm exec tsx --env-file=.env.local ThirdKind-CRM/scripts/import.ts                    # shows what it would do
   pnpm exec tsx --env-file=.env.local ThirdKind-CRM/scripts/import.ts --write --images   # does it
   ```

   Running it again adds only people who are missing. Anyone edited or removed stays as they are.

   Then the spreadsheet, the same way:

   ```sh
   pnpm exec tsx --env-file=.env.local ThirdKind-CRM/scripts/import-sheet.ts           # shows what it would do
   pnpm exec tsx --env-file=.env.local ThirdKind-CRM/scripts/import-sheet.ts --write   # does it
   ```

   It fills empty fields and adds missing people, and never replaces what was typed in the CRM. To bring in a newer copy of the spreadsheet, download it as .xlsx and run `scripts/read-sheet.py` first. Stop any local CRM using the same `CRM_LOCAL_DB` folder before importing into it.

4. **Gmail.** In Google Cloud: create a project, enable the Gmail API, set up the consent screen with the scope `gmail.readonly`, and create an OAuth client of type Web application with this redirect address:

   `https://www.thirdkindcreative.com/CRM/api/gmail-callback`

   Set the consent screen to "In production". In "Testing", Google disconnects after seven days. Google will warn that the app is unverified, which is expected for your own app. Then press Connect for each mailbox in `/CRM`, Settings, and press SYNC.

5. **ChatGPT.** Either:

   - **Desktop app or Codex:** add `ThirdKind-CRM/plugin` as a local plugin marketplace and install ThirdKind CRM. `CRM_API_TOKEN` has to be in the environment the app starts with.
   - **Web:** add a custom connector with the address `https://www.thirdkindcreative.com/CRM/api/mcp` and allow it on the page that opens. Whether a custom connector may write depends on the ChatGPT plan.

## How sending works

The CRM can only read Gmail. It cannot send, schedule or cancel.

1. Select people, press Schedule, check each exact draft and time, and approve.
2. Paste the prompt into ChatGPT. It uses Gmail's own Schedule send.
3. ChatGPT reports what Gmail shows. If it matches the approved version exactly, the draft is cleared. If not, the draft stays and is flagged.

Cancelling a scheduled email is done in Gmail. Press SYNC afterwards, or mark it in the person's panel.

Undo and redo cover the database and drafts, including what ChatGPT wrote. They never change what Gmail has sent or scheduled.

## Working on it locally

With `CRM_LOCAL_DB` set to a folder, everything runs on a private copy and Supabase is not touched. It is ignored in production.

```sh
CRM_LOCAL_DB="$PWD/ThirdKind-CRM/private/local-2" CRM_PASSWORD=anything \
CRM_SECRET=$(openssl rand -hex 32) pnpm dev
```

Tests: `pnpm exec vitest run ThirdKind-CRM`
