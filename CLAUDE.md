# CLAUDE.md — Your Dressage Scores

Score sheet extraction pilot for a dressage performance-tracking product.

## Principle
The model transcribes. Code verifies. Never ask the model to compute totals or
percentages; all arithmetic lives in `src/validate.js`.

## Stack
Cloudflare Worker with static assets (`public/`), D1 (`DB`), R2 (`SHEETS`),
Anthropic Messages API with forced tool use (`src/schema.js`). Vanilla JS front end.
No build step.

## Conventions
- British English in UI text and docs.
- UTC ISO 8601 timestamps; snake_case DB columns and CSV headers; kebab-case filenames.
- Schema changes go in a new numbered file in `migrations/`. Never edit an applied migration.
- Run `npm test` after any change to `src/validate.js`.

## Environment quirks
- Codespaces: Wrangler OAuth fails. Use `CLOUDFLARE_API_TOKEN`.
- Secrets: `ANTHROPIC_API_KEY`, `PILOT_KEY` (via `wrangler secret put`; locally in `.dev.vars`).

## Not yet built (Phase 2+)
User accounts, horse profile pages, trend charts, trainer sharing.
