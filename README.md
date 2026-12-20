# Your Dressage Scores: score sheet extraction pilot

Upload a photo or PDF of a dressage score sheet. Claude transcribes it into
structured data. The Worker then checks the arithmetic. If marks × coefficients
add up to the printed total and percentage, the sheet is **reconciled**. If not,
the rows to check are flagged for the user.

The pilot answers one question: **what share of real sheets reconcile first time?**

## What's in here

| Path | Purpose |
|---|---|
| `src/index.js` | Worker routes (`/api/sheets`, `/api/stats`) and static site |
| `src/schema.js` | The JSON structure Claude must return, plus the prompt |
| `src/extract.js` | Calls the Anthropic API with the image or PDF |
| `src/validate.js` | Arithmetic checks. No AI here. |
| `src/confirm.js` | Writes a confirmed sheet into horses, results and marks |
| `migrations/0001_init.sql` | D1 schema |
| `public/` | Upload and review screen (works on a phone) |
| `scripts/batch-test.mjs` | Runs a folder of sheets and reports the reconcile rate |
| `tests/` | Unit tests for the validator (`npm test`) |

Stack: Cloudflare Workers + static assets, D1, R2, Anthropic API.

## Setup, step by step

Run all commands from the repo root (the folder containing `wrangler.toml`).

### 1. Open in Codespaces

On GitHub, open `Androm2018/your-dressage-scores` → **Code** → **Codespaces** →
**Create codespace on main**.

### 2. Install

```bash
npm install
```

### 3. Log Wrangler in with an API token

Wrangler's browser login does not work in Codespaces, so use a token.

1. Cloudflare dashboard → **My Profile** → **API Tokens** → **Create Token**.
2. Use the **Edit Cloudflare Workers** template.
3. Add two permissions to it: **Account → D1 → Edit** and **Account → Workers R2 Storage → Edit**.
4. Create the token and copy it.
5. In the Codespace terminal:

```bash
export CLOUDFLARE_API_TOKEN=paste-token-here
npx wrangler whoami
```

`whoami` should print your account name. To avoid repeating this, add
`CLOUDFLARE_API_TOKEN` as a Codespaces secret in GitHub settings.

### 4. Create the database

```bash
npx wrangler d1 create your-dressage-scores
```

The output includes a line like `database_id = "abc123…"`. Copy that ID into
`wrangler.toml`, replacing `REPLACE_WITH_D1_DATABASE_ID`.

Then create the tables:

```bash
npm run db:migrate:remote
```

### 5. Create the storage bucket

```bash
npx wrangler r2 bucket create your-dressage-scores-sheets
```

If this fails, R2 may not be enabled yet. Turn it on once under **R2** in the dashboard and retry.

### 6. Add the two secrets

```bash
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put PILOT_KEY
```

Each command asks you to paste a value. `PILOT_KEY` is a passphrase you choose
and give to testers. If Wrangler says the Worker doesn't exist yet, run step 7
first, then repeat this step.

### 7. Deploy

```bash
npm run deploy
```

Wrangler prints the URL, e.g. `https://your-dressage-scores.<your-subdomain>.workers.dev`.
Open it on your phone, enter the pilot key, and photograph a sheet.

## Running the pilot batch

1. Put the sheets in a folder called `sheets/` (it is git-ignored).
2. Run:

```bash
npm run batch -- ./sheets --url https://your-dressage-scores.<your-subdomain>.workers.dev --key <PILOT_KEY>
```

The script prints the reconcile rate and writes a CSV to `results/` with one
row per sheet: status, which check failed, and computed vs printed percentage.

Then open the failures in the web app to see what was misread. Patterns to
look for:

- **Same row misread across sheets** → prompt fix in `src/schema.js`.
- **Percentage off but total right** → that organiser deducts penalties
  differently. Adjust `src/validate.js`.
- **Photo-quality failures** → guidance for users, or cropping in the app.

## Local development

```bash
cp .dev.vars.example .dev.vars   # then fill in real values
npm run db:migrate:local
npm run dev
```

Opens on `http://localhost:8787`.

## Things to know

- **Model:** set in `wrangler.toml` as `EXTRACTION_MODEL`. Change it and
  redeploy to compare models on the same batch.
- **Pilot access only.** One shared key, no user accounts. Add real auth
  before anyone outside the pilot uses it.
- **Personal data.** Sheets carry rider, owner and judge names. Get testers'
  agreement before uploading their sheets. Delete pilot data from R2 and D1
  when the pilot ends.
- **Test library.** The `tests` table fills itself from confirmed sheets,
  holding only movement numbers, short labels and coefficients. It doesn't
  copy test directions.
- **Costs.** One API call per sheet. `/api/stats` shows total tokens used.
