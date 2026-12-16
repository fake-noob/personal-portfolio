# LLM ingestion — server-side plan

The portfolio is a static build: everything, including the owner passphrase
digest, ships to the browser. That is fine for hiding an editor from casual
visitors, and it is **not** enough for anything that costs money or writes to a
shared store. This document covers the one feature that does both: pasting a
résumé and having a model turn it into projects / experiences / wiring.

**Status:** the client agent (`src/services/portfolioIngestAgent.ts`), the strict
JSON schema, the validation/sanitising layer, staging + apply in the studio, and
a **dev-only** `/api/ingest` middleware (`vite.config.ts`) are implemented and
tested. The production route is still to be deployed — the middleware is
`apply: 'serve'` and never ships in the bundle.

## Rules

1. **No API key in the client bundle.** Never `VITE_OPENAI_API_KEY`,
   `VITE_ANTHROPIC_KEY`, `VITE_GEMINI_KEY` — every `VITE_*` value is inlined
   into the published JS. The key lives only in the deployment's server-side
   environment (`OPENAI_API_KEY` in a Worker secret, Netlify/Vercel env var).
2. **The browser never decides authorisation.** The client may *ask*, the
   server decides. The client-side owner gate (`assertOwner()`) is a courtesy
   check so a locked visitor gets an immediate error instead of a round trip —
   it is not the security boundary.
3. **The model never writes state directly.** It proposes; the owner reviews in
   the studio and saves. `sanitizePortfolio()` is the only thing allowed to
   turn untrusted JSON into `PortfolioState`.

## Shape

```
src/utils/ingestSource.ts         text / .txt / .md / PDF → normalized source + metadata
        ▼
src/services/portfolioIngestAgent.ts
        │  builds { source, canonical inventory, instructions, JSON schema }
        │  POST /api/ingest (VITE_INGEST_ENDPOINT to override)   no secrets
        ▼
vite.config.ts middleware (dev) / a deployed function (prod)
        │  1. verify owner (dev: loopback-only; prod: owner token, server-side)
        │  2. rate limit
        │  3. call the model with OPENAI_API_KEY from the environment
        │     response_format: { type: 'json_schema', json_schema: { strict: true } }
        ▼
{ draft: { targetSection, summary, items[], newSkillsToAdd[], newCoursesToAdd[] }, model }
        ▼
validateIngestResponse()  → clamps strings, drops unknown ids/kinds;
        │                   wiring resolved by id OR case-insensitive name
        ▼
studio drawer “Proposed changes” (DraftReview.tsx)
        │  owner edits copy/tags/bullets and toggles every network link
        ▼
sanitizeEditedDraft()     → re-clamp, drop emptied items, re-filter wiring
        ▼
“approve & apply”  → addProject/updateProject/addExperience/updateExperience/
addSkill/addCourse/updateWiring (owner-gated) → store commit → tabs + 3D graph
```

Nothing is written before **approve & apply**, and the review card is only ever
mounted inside the unlocked studio drawer (the App does not mount it while the
owner gate is locked).

## Implemented dev route (`vite.config.ts`)

- `POST /api/ingest` from the browser; `GET` → 405, cross-origin `Origin` → 403,
  body over 3 MB → 413.
- Reads `OPENAI_API_KEY` (and `INGEST_MODEL`, default `gpt-4o-mini`) from the
  environment via `loadEnv(mode, cwd, '')` — **no** `VITE_` prefix, so Vite never
  inlines them into client code.
- Without a key it answers `503 { error: 'No model credentials…' }`, which the
  client surfaces verbatim.
- Calls `https://api.openai.com/v1/chat/completions` with the client-supplied
  strict schema in `response_format`, and returns `{ draft, model }`.
- It is a dev convenience: `apply: 'serve'`, and it trusts any request from this
  machine. Do not deploy it as-is.

## Endpoint contract (production)

`POST /api/ingest`

- **Auth**: `Authorization: Bearer <token>`. The token is issued by
  `POST /api/owner/session` after the server verifies the passphrase against
  `OWNER_PASS_HASH` (env, server-only) and is stored in an `HttpOnly`,
  `SameSite=Strict`, `Secure` cookie or returned as a short-lived opaque token
  (15 min). Never reuse the client's `sessionStorage` flag as proof.
- **Body**: `multipart/form-data` with `file` (PDF/TXT/MD, ≤ 5 MB) or JSON
  `{ text }`.
- **Response**: drafts only, never a full `PortfolioState`; ids are slugs
  proposed by the server, and the client re-ids anything that collides.
- **Errors**: 401 unauthorised, 413 too large, 415 unsupported type, 429 rate
  limited, 422 the model output failed schema validation.

## Server sketch (Cloudflare Worker)

```ts
export default {
  async fetch(req: Request, env: Env) {
    if (req.method !== 'POST') return new Response('method', { status: 405 })
    const owner = await verifyOwnerToken(req, env)        // never trusts the body
    if (!owner) return new Response('unauthorised', { status: 401 })
    const limited = await rateLimit(env, owner.id, req)   // KV / D1 counter
    if (limited) return new Response('slow down', { status: 429 })

    const { file, text } = await readUpload(req)          // size + mime checked
    const draft = await askModel({ text: text ?? await pdfToText(file), key: env.OPENAI_API_KEY })
    return Response.json(validateDraft(draft))            // 422 on failure
  },
}
```

`env.OPENAI_API_KEY`, `env.OWNER_PASS_HASH` and `env.OWNER_TOKEN_SECRET` are set
with `wrangler secret put` (or the host's dashboard) — never committed, never in
`.env` (that file is for local-only values and is now git-ignored).

## Client sketch

```ts
import { requestPortfolioDraft, applyDraft } from '../services/portfolioIngestAgent'
import { getPortfolioData } from '../data/portfolioStore'
import { readIngestSource } from '../utils/ingestSource'

const source = await readIngestSource(file)          // extraction + metadata
const draft = await requestPortfolioDraft(source, getPortfolioData())
// `draft` is validated and staged: nothing has been written yet.

applyDraft(draft)   // guarded mutators; the 3D graph rebuilds from the store
```

The agent throws typed errors (`not-configured`, `network`, `unauthorised`,
`invalid-json`, `schema`) so the UI never has to guess what failed.

## Checklist before shipping ingestion

- [ ] `OWNER_PASS_HASH` + `OWNER_TOKEN_SECRET` exist only in server env.
- [ ] `/api/ingest` returns 401 without a valid owner session (test with curl).
- [ ] A 6 MB file is rejected before any model call.
- [ ] Model output that is not valid JSON, or has unknown fields, is rejected
      with 422 and the raw text is never rendered as HTML.
- [ ] The draft is committed only by an explicit owner action in the studio.
- [ ] Per-user and per-IP daily caps are in place before the key is funded.
