# Portfolio — Handoff Brief

> **What this document is:** a complete, self-contained explanation of the project, written so it can be pasted into another LLM or handed to another developer. It covers (a) everything the owner asked for, in order, (b) exactly what is implemented today, file by file, with constants, (c) every bug found and its root cause, (d) intentional deviations, (e) what has been verified and how, and (f) open items.
>
> **Read §1 first** if you need the intent. **Read §3** if you are about to change code. **Read §9–§10** before you touch the certifications tab or the camera.

---

## 0. Snapshot

| | |
|---|---|
| Project | Muhammad Ahzam — interactive 3D portfolio |
| Root | `/c/Users/A-ONE LAPTOP/Downloads/ML LAB/.freebuff` (Windows, Git Bash) |
| Package | `ahzam-portfolio` v1.0.0, ESM, no backend |
| Scripts | `npm run dev` (vite) · `npm run build` (`tsc -b && vite build`) · `npm run preview` |
| Dev URL | `http://localhost:5173/` — Vite bumps the port if it is taken (5178/5180 seen in this workspace) |
| Type check | `npx tsc --noEmit` → clean |
| Build | `npx vite build` → succeeds (`EXIT:0`, ~2600 modules); after Task 6: `index-4qf5j7F4.js` 1,670.39 kB / 491.68 kB gzip |
| Tests | **none** — there is no test suite, no CI, no deploy config |
| Data | one reactive store, `src/data/portfolioStore.ts`, persisted to `localStorage['ahzam_portfolio_state_v1']` (§5) |
| Dev servers | none guaranteed running; start with `npm run dev` |
| Git | last commit `d7cbf1d enhancements done`; the review pass in §1.6, the Task 1 data layer (§5) and Tasks 2–6 are **uncommitted** working-tree changes |

### Stack (installed)

```
react 18.3.1 · react-dom 18.3.1
three 0.186.1 · @react-three/fiber 8.18 · @react-three/drei 9.122
@react-three/postprocessing 2.19.1
gsap 3.15 · framer-motion 11.15 · lucide-react 0.469
tailwindcss 3.4.17 · autoprefixer · postcss
vite 6.0.7 · typescript 5.7 · @vitejs/plugin-react 4.3
```

No router, no state library, no data fetching. Everything is client-side: a tiny mutable "scene store" for per-frame values, React `useState` for the active tab, and the URL hash for deep links.

---

## 1. Everything the owner asked for, chronologically

### 1.1 Original build brief (v1)

Build a highly advanced **WebGL-powered interactive 3D portfolio** with React, React Three Fiber (`@react-three/fiber`, `@react-three/drei`), GSAP and Tailwind. Discard standard HTML layouts — a "Spatial Glassmorphism" immersive experience.

**Theme**
- Strictly dark: global gradient from pure black `#000000` to deep midnight blue `#020813`.
- All cards frosted glass: high `backdrop-blur`, subtle teal borders `rgba(0,150,180,0.15)`.
- No vibrant/neon colours — muted teal, deep blue, soft cyan only.

**Navigation / layout**
- **No navigation bar or top header at all.**
- **Disable free browser scrolling**; discrete state-based tabs (`activeTab` 0…N) driven only by on-screen Up/Down buttons or ArrowUp/ArrowDown.
- One full-screen fixed `<Canvas>` behind every tab.

**Tab 0 — Introduction:** centred glass container, side-by-side with a profile photo placeholder (rounded, frosted/teal glow border), the exact intro copy (CS student at IBA, "part-time everything"), network far behind, blurred, rotating, non-interactive.

**Tab 1 — Interactive Neural Network:** intro fades out, camera moves in, network sharp. `OrbitControls` for 360° revolve. Multi-head architecture in 4 columns along X (Core Skills & Tools · Highlighted Coursework · Applied Experiences / Output Head A · Projects & Deliverables / Output Head B), volumetric Y/Z offsets, **billboarding** `<Text>` headings, and raycast + reverse traversal: clicking an output node lights it, its edges and all prerequisites, while unrelated nodes/edges drop to 0.1 opacity.

**Tab 2 — Deep Dive:** glass cards with real project/experience bullets; network blurred and auto-rotating behind.

**Tab 3 — Certifications flashlight:** cursor is a spotlight via a radial-gradient mask; only the hovered frosted cards are lit. Exactly six certs, **no "In Progress"**.

**Tab 4 — Contact:** central floating holographic glass card, magnetic pull on GitHub/LinkedIn/Email icons and the three resume PDF buttons, card tilts in 3D with the mouse.

Plus the full hardcoded graph (55 skills, 22 courses, 3 experiences, 6 projects) and the exact dependency wiring (reproduced in §4).

### 1.2 Follow-up: architecture/design correction

1. Dark & sleek palette; remove neon; black → `#020813`; muted teal glass `rgba(0,150,180,0.15)` with high blur.
2. Layout / z-index: the HTML flashcards were **blocking the canvas**; restructure so the 3D gets an unobstructed zone and the library text scrolls in a constrained container — the user must always have space to drag 3D without hitting a card.
3. True 3D network (X/Y/Z), `OrbitControls`, semantic clusters, click → smooth camera lerp + small non-obstructive label.
4. **Unified content**: do not partition by persona; merge all AI/ML, SWE and PM projects into one experience; keep the flashlight; render every certification and skill, well spaced.

### 1.3 Follow-up: "nothing renders" bug report

> "the page tries to load initially i am able to see the top nav bar but then it disappears and then only a dark black screen is visible and nothing else"
> "please check all the implementation and go through the code that why is it not rendering"

Root causes and fixes are in §7.1–7.3.

### 1.4 Follow-up: node layout, interactions, lighting, tab split, fonts, photo

Attached a studio photo (navy suit, teal rim light) for the intro.

1. Nodes too rigid / in one line → layer formation, distinct colours, slightly random positions; network **bigger**.
2. While revolving, input and output nodes should get **quite big** for a prominent 3D architecture feel.
3. Clicking an output currently zooms equally for experiences *and* projects: **keep the full zoom for Applied Experiences**, but for Projects **zoom only halfway and let the user move around and inspect the highlighted nodes instead of being handed a flash card**.
4. Tab 1 lighting is basic → make it a **ceiling bulb lit from above, moving like an interrogation scene**, with changing shadows.
5. Tab 1 background doesn't show the moving miniature network → fix. **Split Deep Dive into two tabs** (Applied Experiences · Projects & Deliverables), each with the same blurred rotating miniature as tab 1.
6. **Certifications tab must show no neural network at all**; cards visible only where the cursor points, with a light halo, rest dark.
7. **The Tab 4 (Contact) heading is perfectly visible — do not change it.**
8. Fonts: **Outfit** for headings, **JetBrains Mono** (or Roboto Mono) for body, via Google Fonts + Tailwind theme.
9. Use the attached photo as the intro image.

### 1.5 Follow-up: "give me everything so far for an LLM"

That produced the first version of this file. It was then superseded by §1.6.

### 1.6 Follow-up: the review pass (current state of the code)

A detailed external review was pasted in, with a verdict of **"improve it, don't redesign it"**. Its items, and what actually happened:

| # | Review item | Status |
|---|---|---|
| 1 | **Torch bug** — tab wrapper is `pointer-events-none`, CertsTab never opts back in, so `onPointerMove` never fires and the beam is frozen at 50%/40% | **Fixed** (root cause confirmed in code) |
| 2 | Beam too small (300 px, only 38 % clear ≈ 114 px of a 360 px card) → widen clear core | **Fixed**: 330 px radius, 58 % clear |
| 3 | Unlit areas near-solid black → leave faint silhouettes | **Fixed**: ~4.5 % visible outside the beam |
| 4 | Glass has nothing to blur (black background) → per-card light response | **Fixed**: `--lit` drives lift, specular sweep, border, issuer reveal |
| 5 | No touch fallback in Certifications | **Fixed**: pointer-down drags the beam; arrival sweep teaches it |
| 6 | Make it a shelf, not a grid | **Fixed**: two ledges, 3 plaques each, perspective |
| 7 | Experiences: "Debrief" — one role at a time, rail, stats, background network flies to that role | **Implemented** |
| 8 | Projects: "Build Inspector" — bento grid, hover lights the network, click opens a case study | **Implemented** |
| 9 | Interrogation bulb barely visible: no shadow surface, node glow drowning it | **Fixed**: shadow-catching floor plane, visible bulb + cord + volumetric cone, base glow lowered |
| 10 | Edges are 1 px straight lines → curved Bézier wires with real width | **Fixed**: merged tube geometry (`wires.ts`) |
| 11 | Signals are random → backprop pulse from the head outward | **Fixed**: hop-delayed pulse over the selected path |
| 12 | Nodes are plain spheres → glow cores with halo, sized by how many outputs depend on them | **Fixed** (halo + hub sizing) |
| 13 | Labels on lit nodes | **Implemented** (network tab only) |
| 14 | A clickable head index so visitors don't hunt tiny dots | **Implemented** (right edge, tab 02) |
| 15 | Limited zoom + instanced meshes | **Not done** — see §8 for the reasoning |
| 16 | Wheel = one discrete tab step (throttled) | **Implemented** |
| 17 | URL hash per tab | **Implemented** |
| 18 | Serve the profile photo optimised | **Fixed**: `profile.webp`, 14.8 KB (was 2.2 MB JPEG) |
| 19 | Remove unused persona / skill-category / placeholder code | **Partially** — dead components deleted, some dead exports and `personas` fields remain (§10.6) |
| 20 | Semantic sub-clusters inside the skills column | **Not done** — a layout change, not a polish item (§8) |
| 21 | Contact tab | **Deliberately untouched**, per item 7 above |

### 1.6b Follow-ups: Tasks 2 and 3 — reactive graph, store-driven tabs

- **Task 2 (reactive 3D).** `networkData.ts` became `buildNetworkGraph(state)` + a signature-gated subscription (§5.6); `wires.ts` rebuilds its merged tube geometry only when the structural signature changes; `NeuralNetwork.tsx` reads `useNetworkGraph()` and rebuilds nodes/edges/signals/headings live while keeping the tab-4 hide, the tab-1 interrogation rig and the project half-zoom / experience fly-in splits.
- **Task 3 (tabs).** All five content tabs now read `usePortfolioData()`, including the intro (§3.15), which gained a `profile.intro` field for its paragraph. Cards, the experience rail, the project bento grid, the case-study drawer, the intro paragraph and the certification shelves all gained explicit overflow contracts so arbitrary store content (long titles, multi-line bullets, more items than fits) scrolls inside `[data-scroll]` regions instead of overflowing or paging the tab (§3.11, §3.12, §3.15).

### 1.7 Follow-up: Task 1 — unified data schema & persistent store

The owner asked for one reactive, persisted store as the first step toward an editor. Implemented in `src/data/portfolioStore.ts` (§5): typed `SkillNode` / `CourseNode` / `ExperienceItem` / `ProjectItem` / `CertificationItem` / `GraphWiring` records, the seed (55 / 22 / 3 / 6 / 6 / 67), `localStorage['ahzam_portfolio_state_v1']` with seed fallback, the requested mutation helpers, `usePortfolioData()`, and `resumes.ts` / `networkData.ts` kept source-compatible. The four content tabs now read the live store, and the 3D graph rebuilds when the structure changes (§5.6). (The editing UI arrived later, in Task 4 — §1.8.)

### 1.8 Follow-up: Task 4 — the studio drawer

A non-intrusive content editor: `StudioTrigger` (bottom-right, frosted, `pointer-events-auto`, z-30, **no nav bar**) opens `PortfolioManagerDrawer` (z-40 slide-over). Section tabs inside it for **Projects · Experiences · Certifications · Skills & Courses · Wiring / Backup**, with full forms (title/role, subtitle/org, period/span, summary, bullets one-per-line, tech comma-separated, repository URL, highlight flag), searchable multi-select checkboxes for connected **Skills / Courses / Experiences**, and an **Auto-Match from Stack & Text** button. Saving writes the item *and* its `GraphWiring` in one go, so the tab updates and the 3D graph rebuilds (node + glowing edges) with no reload. Backup: **Export JSON** (download), **Import JSON** (file or pasted), **Reset to Default** (two-click confirm). The app's arrow-key and wheel tab navigation is suspended while the drawer is open; `Escape` closes it.

### 1.10 Follow-up: owner security gate

Everything that writes is now behind an owner passphrase. `portfolioStore.ts` grew an **owner mode**: SHA-256 of the typed passphrase is compared with `VITE_OWNER_PASS_HASH` (hex, `sha256:<hex>`, or a plain local-only string), success flips an in-memory flag **and** writes `sessionStorage['ahzam_owner_session'] = '1'` so it dies with the tab; five wrong attempts trigger a 30 s cool-down that even the right passphrase cannot bypass. Every mutator (`add* update* delete* setProfile updateWiring removeWiring resetPortfolioData importPortfolioJson clearStoredPortfolio`) early-returns behind `guardWrite()`, `commit()` refuses too (defence in depth), and `importPortfolioJson` returns `Owner mode is locked — unlock it from the studio trigger first.` A locked visitor sees only a small padlock in the bottom-right corner: no trigger pill, and the drawer component is **not mounted** at all. `.env` / `.env.example` carry the hash + a non-revealing hint, `.gitignore` ignores `.env*`, and `docs/LLM-INGESTION.md` plans the LLM route server-side (key only in the host's env, owner token verified on the server, drafts reviewed before saving).

### 1.12 Follow-up: LLM structured extraction & wiring mapper

`src/services/portfolioIngestAgent.ts` turns a captured source into a validated, **staged** draft: `buildIngestRequest()` ships the normalized text plus the canonical inventory (skill / course / experience / project / certification ids), a system prompt and a strict JSON schema; `requestPortfolioDraft()` posts it to `/api/ingest` (override with `VITE_INGEST_ENDPOINT`) through a pluggable transport, parses (tolerating fenced JSON) and runs `validateIngestResponse()`; `applyDraft()` commits through the guarded store mutators, creating new skills/courses first so wiring can point at real ids. `vite.config.ts` gained a **dev-only** `/api/ingest` middleware that holds `OPENAI_API_KEY` (no `VITE_` prefix, so it is never inlined), rejects cross-origin/oversized calls, and answers 503 with an actionable message when no key is set. The studio's ingest section now has **propose update → staged draft card** (target section, summary, per-item new/update + wire counts, new-node chips, validation warnings) and **apply draft / discard**.

### 1.11 Follow-up: raw-text & PDF extraction layer

`src/utils/ingestSource.ts` turns pasted notes, a `.txt`, `.md` or a PDF into one normalized `IngestSource` with metadata (id, kind, filename, text, chars, words, bytes, pageCount, createdAt, truncated). PDFs are parsed in the tab by **pdf.js 6 legacy** (lazy `import()`, so visitors never download it; the worker is emitted as a Vite asset), pages joined with a blank line, then normalized: CRLF/tabs/nbsp/zero-width cleaned, hyphenated line breaks rejoined, soft-wrapped lines merged into paragraphs, while bullets, numbered items, `#` headings, ALL-CAPS lines and label lines (`Skills:`, `EXPERIENCE:`) keep their own line. Limits: 60,000-char text cap and 8 MB upload cap with typed `IngestError` codes (`empty`, `unsupported`, `too-large`, `pdf-failed`, `read-failed`). The studio drawer gained an **Ingest source** section: paste box, file picker, drag-and-drop, busy/error states, and a captured-source card showing filename · pages · chars · words · KB, the timestamp, a truncation badge and a scrollable preview. Capturing a source never writes to the store.

### 1.13 Follow-up: Task 4 — staged review & approval

`DraftReview.tsx` replaces the read-only “staged draft” summary with a real approval step. The model's draft is copied into local state and every field the owner might want to change is editable in place — title, project subtitle/span/description/bullets/tags, experience organisation/period/bullets, certification issuer/date. Below each item, its neural-network links are shown as removable chips with an `N node(s) · N edge(s)` count, and a searchable picker (`CheckList`) lists all skills, courses, roles and the draft's proposed new nodes so any link can be toggled on or off; proposed new skills/courses are chips that can be dropped (which also strips their `new-skill:`/`new-course:` links). One button, **approve & apply**, runs `sanitizeEditedDraft()` (re-clamp, drop emptied items, re-filter wiring against the live graph + the draft's new nodes) and then `applyDraft()`, so the tabs and the 3D graph rebuild in the same commit. The ingest action is now labelled **parse & map with LLM** with `mapping with the model…` while it runs. A validation gap found by the live test — the model answering `Python` instead of the slug `python` dropped 3 of 4 edges — was fixed by resolving wiring against names as well as ids.

### 1.9 Follow-up: Task 5 — guardrail & verification pass

No functional change was needed. `npx tsc --noEmit` is clean and `npx vite build` exits 0 (2m 19s, `index-C1v3xtoB.js` 1.61 MB / 472 kB gzip, the usual >500 kB chunk warning). The end-to-end check was run **through the studio UI**, not the store API: a new project (“Signal Garden”, 3 auto-matched skills) appeared as a tile on tab 03, as a `col 3` node at `x ≈ 10.82` with 3 new edges (67 → 70, wire vertices 22,512 → 23,520), lit its prerequisites on hover (PyTorch/React emissive 0.5 → 3.2, unrelated TensorFlow 0.1, wire brightness 0.097 → 1.323), and flew to `focusBlend 0.55` when selected on tab 1. Guardrails re-checked: no nav/header/top bar and zero page-level links; the torch beam follows both mouse and touch pointer types (`--fx` 110 → 92 → 393 px) and drives per-card `--lit`; a real drag on the focused graph keeps the camera exactly 13.18 units from the blended focus target (proof that `CameraRig` copies `controls.target`); the contact heading is still `Let's build something` / `06 — Contact & Resumes`; the network is `visible === false` on tab 4 and `certDim === 1`. State was reset to seed (86 / 67 / 6 tiles) afterwards.

### 1.14 Follow-up: Task 6 — make it alive (boot, comets, particle portrait, adaptive quality)

Four phases, all implemented and verified in headless Chrome (details in §3.23 and §9):

- **Phase A — adaptive quality.** Three tiers `high | mid | low` in `sceneStore.ts` (`useQuality`, `sampleFrameTime`, `setQualityTier`, `stepQualityDown`, `qualityDebug`). A 3 s warm-up is followed by a 60-frame rolling average; a window averaging above 22 ms steps the tier down one level, and a tier never steps back up. `high` = dpr cap 1.75 + shadows + full post-processing; `mid` = no shadows, no DOF, dpr cap 1.25; `low` = also no chromatic aberration, fewer dust points (104 instead of 260) and a reduced dust/signal budget, and the intro shows the static portrait `<img>`. Coarse/touch devices with `hardwareConcurrency ≤ 4` start on `low`. The tier is exposed on the DEV bridge (`window.__quality`) and logged to the console in DEV only.
- **Phase B — GPU comet wires.** `wires.ts` now builds static attributes (`position`, `aColor`, `aT`, `aEdge`, `aStart`) on the same single merged tube geometry (67 edges / 22,512 verts). `NeuralNetwork.tsx` (`EdgeField`) shades the wires with an additive `ShaderMaterial` that draws travelling comet heads/edges from `aT`/`aEdge`; per-edge lit state lives in a `DataTexture` rebuilt only when the selection changes (no per-frame buffer uploads). Comets are delayed by `depth * 0.26` so they crawl outward from the clicked head. The old CPU signal points are retired; dust stays; `wireSignature()` caching and disposal are unchanged. Acceptance note: on the seeded graph every lit edge is one hop (`depth = 0`), so the depth delay exists in the shader but is 0 on seeded paths; per-edge phase offsets still spread the comet heads.
- **Phase C — boot sequence.** `sceneStore.ts` holds boot state (`beginBoot`, `skipBoot`, `advanceBoot`, `BOOT_MS = 2200`, session key `ahzam_boot_seen`). `BootSequence.tsx` draws a hairline boot overlay that runs 0 → 1 once per session; any key, click/wheel or deep link skips it (except `#intro`), and `prefers-reduced-motion` skips it entirely. Choreography: hairline → column layer ramps → intro glass card. `useScramble.tsx` (renamed from `useScramble.ts`, because it exports a component too) provides `useScramble(text, delay, ms)` and `ScrambleText`. `ScrambleText` renders the real text invisibly in flow and puts the scrambled glyphs in an absolutely positioned overlay, so proportional Outfit text never changes width (no layout shift); it carries the real text in `aria-label`, and runs once per mount/text change. Used for the intro name, the tab kickers and the network tab's traversal read-out names only.
- **Phase D — particle portrait.** `utils/portraitPoints.ts` samples `profile.photo` offscreen at 256 px into ~30,000 luminance-weighted points with the photo's own colours. `components/ParticlePortrait.tsx` draws them in a dedicated small transparent canvas sized 2.2× the portrait slot and centred over it, inside the glass card — the card's `backdrop-filter: blur(24px)` would blur points drawn in the main canvas behind it. Hover scatters the points around the pointer with curl noise and a springy reform when the pointer leaves; leaving the intro tab disperses them toward the network dust and returning reforms them. Fallbacks: `prefers-reduced-motion`, quality `low`, or an image/context error render the plain `<img>` inside the same teal frame + glow. A new `profile.photo` re-samples; the photo stays the single source of truth. The card/glow styling is unchanged.

### 1.15 Follow-up: Task 7 — The Darkroom (Tungsten & Bone + shutter)

The teal/navy palette is retired. Tokens (`--bg-0 #0b0907`, `--bg-1 #14100c`, `--bone #e9e2d3`, `--amber #d9a15b`, `--oxide #a4492f`, `--verdigris #5f8f84`, `--slate #8a9aa6`) live in `index.css` and as Tailwind colours `bg/bg-1/bone/amber/oxide/verdigris/slate`; amber is the only light-source colour. Headings use Instrument Serif with Fraunces fallback (JetBrains Mono body). `.glass` is smoked glass: `rgba(20,16,12,0.55)`, `blur(18px) saturate(110%)`, amber hairline `rgba(217,161,91,0.16)`, inner top highlight. FluidBackground is a warm ink gradient with low-intensity amber/verdigris wisps; network columns are bone/amber/oxide/verdigris; lights are warm tungsten (`#ffd9a8` family); the interrogation bulb is `#ffcf8a` with intensity varying 0.85–1.1 by local hour (no colour shift); the torch halo, shelf and card light are amber; bloom threshold is 0.64/0.6. Zero old teal/blue literals remain in `src`.

Tab changes now use a shutter (Phase B, `App.tsx` + `index.css`): a fixed `pointer-events-none` 6-blade clip-path iris closes in 180 ms, the tab swaps and hash updates at full close, then the iris opens in 260 ms with a faint grain flash. Navigation input is unblocked at the swap (closing phase only, never >450 ms). `fx.kick` FOV lunge is halved (4.5), chromatic aberration spike is near zero (0.0006/0.0004), and bloom does one brief exposure dip instead of a flare. Reduced motion swaps instantly (no iris); quality `low` uses a simple fade (110/140 ms). The old framer-motion blur/scale tab transition is removed.

### 1.16 Follow-up: Task 8 — force-directed constellation, hidden edges, graph search, recruiter mode

**Phase A — layout.** New `src/three/forceLayout.ts`: deterministic 3D force-directed layout over the real wiring (springs on edges, repulsion between all pairs, weak gravity to origin, weak per-kind radial bias: projects/roles on the outer shell, heavily-used skills/hubs near the core). Seeded `mulberry32` initial positions (spherical Fibonacci for outputs), 300 iterations synchronously (~65–86 ms for 86 nodes, well under the 400 ms budget), cached by `graphSignature()` in memory + `sessionStorage` (`ahzam_force_layout_v3:<signature>`, ring of 3). Column X constants and the "one Y row per head" rule are gone. Output heads get a minimum-separation pass in 3D (`4.2`) and in the screen plane XY (`3.4`, because the default camera looks down −Z and depth alone would stack heads on a phone). Incremental rebuilds: existing nodes stay fixed at their cached positions, new nodes seed near their wired neighbours / kind centroid and relax for 140 local iterations; separation passes move only new nodes, so existing nodes move 0 units (fixes open item #10). **Billboard headings were dropped** (allowed by the brief): four kind centroids sit near the origin in a force layout and would collide; kind identity now comes from the legend, the head index, per-node hover labels and lit output chips.

**Phase B — look.** Nodes are points of light: a flat `MeshBasicMaterial` core (tone-mapped off, brightness pushed past 1 for bloom) plus an additive canvas radial-gradient sprite halo; no glossy sphere. Projects and roles are larger suns with a slow corona sprite; hub radius scaling is unchanged. Edges are hidden by default. Idle shows only slow ambient comets on ~10% of edges, drawing a faint line under the comet head. Hover reveals the hovered node's wires (full reverse traversal for outputs, direct edges for skills/courses) and takes precedence while hovering, even over an active selection; selection / search / recruiter reveal the lit subgraph's wires fully. Unrelated nodes stay at the 0.1 opacity rule; unrelated wires keep only the dimmed ambient comet. `CursorLight` proximity response is kept. Reduced motion freezes comet time, node/corona pulses, the bulb swing and auto-rotation, snaps the camera instead of gliding, and skips the search tween.

**Phase C — search.** Tab 1 has a search/command field bottom-centre (`pointer-events-auto`). Autocomplete comes from store skills and courses. Typing lights every project/role that depends on the active suggestion (`outputsDependingOn` + `unionTraversal`) and flies the camera to frame the lit set (bounding sphere of highlighted node ids). Enter cycles results, Esc clears; leaving tab 1 clears the highlight. `App.tsx` ignores arrow keys while an input/textarea is focused and clears the highlight on Escape.

**Phase D — recruiter mode.** A small "recruiter mode" button on tab 1 opens a panel with a job-description textarea. `matchJobDescription(text, state)` in `autoMatch.ts` scores skills/courses by mention + the alias table, then ranks projects/roles by overlap (roles inherit prerequisites from projects wired through them). The panel shows matched chips and a ranked list (`Fit: PantryPal 7/11 skills matched`) with matched and missing items. The matched skills/courses and ranked outputs are lit in the graph. Pure client-side: 0 network requests during matching.

Verified in headless Chrome (details in §9): 86 nodes / 67 edges unchanged; cold layout 60–86 ms, cached ~0 ms, incremental 22–38 ms with existing nodes moving 0 units; 9 output heads min separation 103.9 px at 1440×900 and 48.6 px at 390×844 (hit diameter 52.9 / 19.7 px); search "Python" lights MAPF, Hybrid RAG System and S4 Galaxy Classifier; sample JD ranks AI-Integrated Mobile App Developer Intern 8/12, Weather Ways 8/12, PantryPal 7/11; 0 console errors.

**Review pass.** The three separation passes now share one `separate()` helper; dead `clusterCentroids`, `edgePositions`, `wiredSources`, `incidentTraversal` and the duplicate `REDUCED` constant were removed; `clearGraphHighlight()` deduplicates the highlight reset in `sceneStore.ts`; the recruiter list hides zero-match entries (with an empty-state line); hover now overrides an active selection while the pointer is over a node; reduced motion also snaps the camera (`CameraRig`), freezes the bulb and auto-rotation, and sets `focusBlend` directly instead of tweening. Hover reveal and reduced motion were verified in headless Chrome (§9).

---

## 2. File map (current, complete)

```
index.html                          Google Fonts (Outfit + JetBrains Mono), #root, <html class="dark">
tailwind.config.js                  fontFamily sans/display → Outfit, mono → JetBrains Mono; ink/card; keyframes
vite.config.ts / postcss.config.js  untouched defaults
tsconfig.json                       standard Vite React-TS config

public/profile.webp                 640px WebP portrait — the only image the app loads (14.8 KB)
public/profile.jpg                  original 2.2 MB JPEG — UNUSED, safe to delete
public/profile-placeholder.png      generated placeholder — UNUSED, safe to delete
public/resumes/resume_{AIML,SWE,PM}.pdf    real resumes served for downloads (~90 KB each)

src/main.tsx                        React root
src/App.tsx                         tab shell: state, hash sync, keyboard + wheel, cross-fade, TabControls
src/index.css                       palette vars, .glass, .accent-*, .grain, .cert-card, .shelf-ledge, reduced-motion
src/vite-env.d.ts

src/data/portfolioStore.ts          THE source of truth: profile, 3 experiences, 6 projects, 6 certs,
                                    55 skills, 22 courses, 67 wiring edges, localStorage persistence,
                                    mutation helpers, usePortfolioData(), import/export/reset (§5)
src/data/resumes.ts                 compatibility shim — re-exports seeded snapshots, personas,
                                    resumeFiles, types, filterByPersona() / getPersona()

src/three/sceneStore.ts             mutable per-frame store + pub/sub (tab, pointer, selection, focus, dims,
                                    fx, frame, graphHighlight), quality tiers + adaptive monitor, boot state, REDUCED_MOTION
src/three/forceLayout.ts            deterministic 3D force-directed layout, output separation, incremental
                                    rebuilds, memory + sessionStorage cache keyed by graphSignature()
src/three/networkData.ts            store-driven constellation graph, wiring, force layout, edges, traverse(),
                                    outputsDependingOn(), unionTraversal(), hoverTraversal(), id maps
src/three/wires.ts                  merged Bézier tube geometry + static GPU wire attributes (aT, aEdge, aStart, aColor)
src/three/NeuralNetwork.tsx         point-of-light nodes + suns, hidden-wire comet shader, dust, bulb rig,
                                    camera flight, boot ramps, highlight framing
src/three/SceneCanvas.tsx           fixed <Canvas>, OrbitControls, lights, tier-aware effects, QualityMonitor,
                                    orbit hand-off, dev bridge (__quality, __frame, …)
src/three/CameraRig.tsx             per-tab camera poses, damping, parallax, focus blend, tabDim()
src/three/FluidBackground.tsx       full-screen domain-warped FBM gradient shader

src/components/TabControls.tsx      glass up/down buttons + counter + dots (not a nav bar)
src/components/BootSequence.tsx     hairline boot overlay (0 → 1 once per session, skippable)
src/utils/useScramble.tsx           useScramble(text, delay, ms) + layout-stable <ScrambleText> overlay
src/components/ParticlePortrait.tsx dedicated portrait canvas: ~30k-point particle portrait, hover scatter,
                                    tab dispersion, <img> fallbacks, react to store photo changes
src/utils/portraitPoints.ts         offscreen 256 px sampling of profile.photo → ~30k luminance-weighted points

src/components/studio/StudioTrigger.tsx          bottom-right padlock (locked) / frosted "edit / add" pill (unlocked), z-30
src/components/owner/OwnerGate.tsx              the passphrase prompt (z-50), session-only unlock

src/services/portfolioIngestAgent.ts LLM ingest agent: request/schema, transport, validation, edit-sanitizer, apply (§3.21)
src/components/studio/DraftReview.tsx  staged-draft review: editable copy, node-link toggles, approve/apply (§3.22)
src/utils/ingestSource.ts           raw text / .txt / .md / PDF → normalized IngestSource + metadata (§3.20)
src/types/pdfjs-legacy.d.ts         types for the legacy pdf.js build

docs/LLM-INGESTION.md                server-side plan for LLM résumé ingestion (no key in the bundle)
.env / .env.example                  VITE_OWNER_PASS_HASH + hint (git-ignored; requires a restart/rebuild)
src/components/studio/PortfolioManagerDrawer.tsx  the slide-over studio (z-40): projects, experiences,
                                                certifications, skills/courses, wiring + backup (§3.18)
src/components/studio/ui.tsx                     Field / TextInput / TextArea / Button / CheckList / SectionTitle
src/components/studio/autoMatch.ts               "Auto-Match from Stack & Text" — node suggestions + matchJobDescription()

src/components/tabs/IntroTab.tsx            tab 0
src/components/tabs/NetworkTab.tsx          tab 1 overlay: head index, legend, traversal read-out, graph search,
                                            recruiter mode (JD matching)
src/components/tabs/ExperienceTab.tsx       tab 2  "Debrief" rail + one-role card, drives the network
src/components/tabs/ProjectsTab.tsx         tab 3  "Build Inspector" bento grid + case study, drives the network
src/components/tabs/CertsTab.tsx            tab 4  torch / shelves
src/components/tabs/ContactTab.tsx          tab 5  holographic magnetic card
```

**Deleted during the rebuild** (all scroll-era or persona-era, none imported any more): `Navbar.tsx`, `Hero.tsx`, `Skills.tsx`, `Projects.tsx`, `Experience.tsx`, `Certifications.tsx`, `Footer.tsx`, `SkillsLayers.tsx`, `CertTypography.tsx`, `DeepDiveTab.tsx`, `networkLayout.ts`, `useScrollDirector.ts`, `scrollValues.ts`, `PersonaContext.tsx`.

---

## 3. Architecture as implemented

### 3.1 Tab shell — `src/App.tsx`

- Six tabs: `TABS = [IntroTab, NetworkTab, ExperienceTab, ProjectsTab, CertsTab, ContactTab]`.
- Slugs: `intro · network · experience · projects · certifications · contact` → `#projects` etc.
- `activeTab` is `useState`, mirrored into `frame.tab` via `setTab()`.
- **Navigation is deliberately redundant, never free-form:**
  - ArrowDown / ArrowUp (`preventDefault`, clamped).
  - On-screen glass arrow buttons (`TabControls`, bottom centre).
  - **Wheel / trackpad = one discrete step.** `|deltaY| < 4` is ignored; a 680 ms throttle collapses a trackpad flick into one step; anything inside `[data-scroll]` keeps native scrolling (used by the long bullet lists).
  - `Escape` clears the node selection — **unless the studio drawer is open**, in which case it closes the drawer and the arrow keys/wheel are inert (§3.18).
- **Hash**: `go()` writes `#slug` with `history.replaceState`; on mount *and* on `hashchange` the tab is adopted, so a shared link lands on the right section even inside an already-open tab.
- Cross-fade: framer-motion `AnimatePresence mode="wait"`, 0.45 s, `[0.22, 1, 0.36, 1]`.
- Root: `h-[100dvh] overflow-hidden` plus `html, body, #root { overflow: hidden }` → no free page scrolling anywhere.
- The tab panel wrapper is `pointer-events-none absolute inset-0 z-10`; **each tab decides its own hit-testing** by opting back in with `pointer-events-auto` on the parts that need clicks. This is the single most important invariant for canvas interaction (and the cause of the torch bug — see §7.4).

### 3.2 Tab model

| # | Tab | Component | Camera Z | Network | Canvas interaction |
|---|-----|-----------|----------|---------|--------------------|
| 0 | Introduction | `IntroTab` | 26 | miniature, DOF-blurred, 0.05 rad/s | none |
| 1 | Neural Network | `NetworkTab` | 17 | sharp, rotation settles to 0 | OrbitControls + node raycast |
| 2 | Applied Experiences | `ExperienceTab` | 32 | miniature, blurred; **sharpens and lights the selected role's subgraph** | drag still orbits |
| 3 | Projects & Deliverables | `ProjectsTab` | 34 | miniature, blurred; **hover lights that project's subgraph, sharpening it** | drag still orbits |
| 4 | Certifications | `CertsTab` | 32 | **hidden** (`group.visible = false`, `tabDim` 1.0) | cursor torch on DOM |
| 5 | Contact | `ContactTab` | 28 | miniature, blurred | magnetic card |

### 3.3 Scene store — `src/three/sceneStore.ts`

A plain mutable object read inside `useFrame` (no re-renders), plus `useSyncExternalStore` for values React must react to.

```ts
frame = {
  mouse, pointer,            // raw and smoothed pointer, -1..1
  parallaxStrength: 1.5,
  tab,                       // 0..5
  focusBlend,                // 0..1 node-focus blend
  focusCam, focusTarget,     // THREE.Vector3 poses to blend toward
  orbitActive,               // 1 while the user drags → CameraRig stands down
  certDim, certHover,
  selectedId: string | null, // selected output head
}
```

- `selectProject(id)` — clears `orbitActive`, no-ops on same id, emits.
- `setTab(t)` — clamps, clears selection, `orbitActive`, `focusBlend`, emits.
- Helpers `clamp01`, `smooth`, `ramp`, `TAB_COUNT`, `TAB_NAMES`.

### 3.4 Camera — `src/three/CameraRig.tsx`

- One base pose per tab, damped with `k = 1 - 0.0015^delta` (frame-rate independent); orientation via **quaternion slerp** so reclaiming the camera from OrbitControls settles instead of snapping; slight roll from horizontal pointer.
- Narrow viewports pull back with `zScale = max(1, 1.15 / aspect)` so the constellation stays framed.
- Focus: `_desired.lerp(focusCam, focusBlend)`, `_target.lerp(focusTarget, focusBlend)`.
- **Critical ordering detail:** drei's `OrbitControls.update()` runs at priority `-1`, i.e. *before* this rig, and its `update()` calls `lookAt(controls.target)`. So the rig copies its own desired look-at into `controls.target` every frame — except while `orbitActive`, when it `return`s early and the controls own everything. Without this, focus flights silently do nothing (see §7.5).

```ts
const POSES = [
  { x: 0, y:  0.4, z: 26, ty: 0    },  // 0 intro
  { x: 0, y:  0,   z: 20.5, ty: 0  },  // 1 network
  { x: 0, y:  1.6, z: 32, ty: 0.4  },  // 2 experiences
  { x: 0, y: -1.4, z: 34, ty: -0.2 },  // 3 projects
  { x: 0, y:  0.4, z: 32, ty: 0    },  // 4 certifications
  { x: 0, y: -1.0, z: 28, ty: 0.3  },  // 5 contact
]
```

`tabDim(tab)` → `[0.25, 0, 0.32, 0.32, 1, 0.5]`, damped in `Lights`, consumed by the shader background.

### 3.5 Canvas, orbit and the interaction hand-off — `src/three/SceneCanvas.tsx`

- `<Canvas dpr={[1,1.75]} shadows="percentage" gl={{antialias:true, alpha:false, powerPreference:'high-performance'}} camera={{position:[0,0.5,30], fov:50, near:0.1, far:160}}>` inside `div.fixed.inset-0.z-0`.
- `<OrbitControls makeDefault enabled={tab===1} enablePan={false} enableZoom={false} enableDamping dampingFactor={0.06} rotateSpeed={0.6} minPolarAngle={0.15} maxPolarAngle={π−0.15}>`.
- **Orbit hand-off** (a plain DOM effect on the canvas element): a `pointerdown` followed by >6 px movement **while tab === 1** sets `frame.orbitActive = 1`, which stands the rig down and hands the camera to the controls until a tab or selection change. If the currently selected head is an **experience** head (`col === 2`), the lock is released (`selectProject(null)`) so the user can pull away from the full fly-in; a **project** selection is deliberately kept, so the lit subgraph survives the orbit.
- `onPointerMissed` clears the selection on tab 1.
- **Dev bridge** (`import.meta.env.DEV` only): `window.__scene`, `__camera`, `__gl`, `__frame`, `__nodes`, `__THREE`, `__setTab`, `__select`, `__setHighlight`, `__netGroup`, `__graph`, `__highlight`, `__forceLayout`. This is how the app has been verified from the console; it is stripped from production builds.

### 3.6 Lights — `src/three/SceneCanvas.tsx` (`Lights`)

Damped every frame toward `tabDim(frame.tab)`:
- `ambientLight #c9d8ff` 1.0 → `(1 − dim·0.94)·moody`
- `directionalLight #e8f1ff` 1.7 → `(1.7 − dim·1.6)·moody`
- teal `pointLight #2e6f8e` 16 → `16·(1 − dim)·moody`
- blue `pointLight #355f96` 9 (static)
- `moody = 0.42` on tab 1 only — the interrogation bulb is the only thing left to hold the scene.

### 3.7 The interrogation rig — inside `NeuralNetwork.tsx`

Always in the scene tree, but wrapped in a group with `visible={tab === 1}` — so the bulb, cone and floor exist only while the network tab is active. It contains the only meaningful shadow caster:

- **Shadow-catching floor**: `planeGeometry [90,60]`, `rotateX −π/2`, `y = −11.5`, `#14100c`, roughness 0.92, metalness 0.15, `receiveShadow`. Without this the bulb's shadows had nowhere to land — which is why the earlier version read as "basic".
- **`spotLight`**: `angle 0.66`, `penumbra 0.62`, `intensity 340`, `distance 0`, `decay 1.3`, `color #dfeaff`, `castShadow`, `shadow-mapSize [1024,1024]`, `bias −0.0005`, `normalBias 0.02`, `target [0,0,0]`.
- **Swing** every frame: `x = sin(t·0.45)·6.5`, `y = 11.5`, `z = cos(t·0.31)·4.5 + 1`. Two incommensurate frequencies give a slow, non-repeating pendulum.
- **Bulb body**: 0.26 sphere `#f2f8ff` + a 0.012-radius 8-unit cord above it.
- **Visible volumetric cone**: open `coneGeometry [6.9, 12.8, 28, 1, true]`, additive, opacity 0.045, double-sided, `depthWrite false`, `raycast={() => null}` (so it never steals clicks), re-aimed each frame from the bulb toward the world origin via `quaternion.setFromUnitVectors(DOWN, dir)`.
- Nodes are `castShadow` + `receiveShadow`.

### 3.8 Post-processing — `SceneCanvas.tsx` (`Effects`)

```
blurred  = tab !== 1 && !(selected && (tab === 2 || tab === 3))   // miniature network
focused  = selected && tab === 1                                  // node fly-in
```

| Case | Pipeline |
|---|---|
| blurred | DOF `focusDistance .008, focalLength .12, bokehScale 6, height 400` + Bloom `0.55` (threshold .6) + Vignette `offset .18, darkness .62` |
| focused | DOF `.024/.05/5.5, height 320` + Bloom `0.8` (threshold .55) + Vignette |
| default (sharp network) | Bloom `0.8` + Vignette |

Quality tiers (Task 6, §3.23): `high` runs the full pipelines above; `mid` drops DOF and shadows and caps dpr at 1.25; `low` also drops chromatic aberration, caps dpr at 1, and reduces the dust count.

Canvas background is `<color attach="background" args={['#020813']} />`; `multisampling={0}`; a drei `<Environment>` built from three `<Lightformer>`s (teal / blue / cyan) at 128 px, `frames={1}`.

### 3.9 The network — `src/three/forceLayout.ts` + `networkData.ts` + `NeuralNetwork.tsx` + `wires.ts`

**Layout** (86 nodes, Task 8)
- `forceLayout.ts` runs a deterministic 3D force-directed layout over the real wiring: springs on edges (`SPRING 0.08`, rest `2.5`), repulsion between all pairs (`REPULSION 0.8`), gravity to origin (`0.115`), and a weak radial bias (`SHELL_BIAS 0.28`) toward per-kind target radii — roles `8.0`, projects `9.2`, skills/courses `max(1.8, 5.6 − hub·0.55)` so hubs sit near the core. Seeded `mulberry32` initial positions (spherical Fibonacci for outputs), 300 iterations synchronously (~65–86 ms for the seed graph).
- Cache keyed by `graphSignature()` in memory + `sessionStorage` (`ahzam_force_layout_v3:<signature>`, ring of 3). Cold layout is deterministic; a cache hit returns in ~0.1 ms.
- **Incremental rebuilds**: when the signature changes because nodes were added, existing nodes are fixed at their cached positions, new nodes seed near their wired neighbours (or kind centroid) and relax for 140 local iterations; the separation passes move only new nodes, so existing nodes move 0 units.
- **Output separation**: `OUTPUT_MIN_SEP 4.2` in 3D plus `OUTPUT_MIN_SEP_XY 3.4` in the screen plane (XY), because the default camera looks down −Z and depth alone would stack two heads on a narrow phone. All-node collision pass `NODE_MIN_SEP 0.7`.
- No column X constants and no "one Y row per head" rule. `columns` still exists as kind metadata (`id`, `title`, `hint`, `color`, `nodes`, `radius`, `output`) for the head index and legend; **billboard headings were dropped** — four kind centroids sit near the origin in a force layout and would collide. Kind identity comes from the legend, head index, hover labels and lit output chips.
- **Hub sizing**: for non-output nodes, `radius *= 1 + min(0.75, log1p(dependents) · 0.24)` → Python, Node.js and Software Engineering are visibly the biggest hubs.
- `dustPositions` (260 points), `edges` (67), `traverse()`, `outputsDependingOn()`, `unionTraversal()`, `hoverTraversal()`, `projectNodeId`, `roleNodeId`, `layout` are exported.

**Node rendering** (`Node`)
- Point of light: flat `MeshBasicMaterial` core (tone-mapped off; colour multiplied past 1 so warm colours bloom) + additive canvas radial-gradient sprite halo; no glossy sphere. Projects and roles are larger suns with a slow corona sprite (`radius × 15`, breathing scale/opacity).
- Damping per node: core opacity `rest .95 / lit 1 / unlit .1`; brightness `rest 1.05 (suns 1.5) / lit 2.55 / unlit 0.14`; halo opacity `rest .3 (suns .5) / hover .55 / lit .8 / unlit .02`; corona opacity `suns .26 · pulse / unlit .04`.
- Scale: idle pulse `1 + sin(t·1.6 + seed)·0.06`; lit `1.45`; hover `1.22`; **and while `frame.orbitActive`, column-0 nodes and all output heads swell to `2.1×`** — the owner's "input/output should get quite big when revolving".
- Interaction: only output nodes are clickable; a bigger invisible hit sphere (0.55 output / 0.24 otherwise, `colorWrite false`) makes clicking forgiving; `onClick` ignores `e.delta > 6` so ending an orbit drag doesn't select; cursor becomes a pointer on hover. Hovering any node sets `hoverId` and reveals its wires; hover takes precedence over an active selection and the selection's wires return when the pointer leaves.
- Labels: a drei `<Html>` chip only for **lit output heads** on tab 1; every other node names itself on hover (hover chip appends "· trace" for outputs).

**Wires** (`src/three/wires.ts` + `EdgeField`)
- WebGL's `lineWidth` is stuck at 1 px, so every edge is a **quadratic Bézier tube** (control point lifted `0.14·len` in Y and pushed `0.2·len` in Z), `14` segments × `4` sides, tapering from `r 0.037` at the head to `0.013` at the prerequisite. All 67 wires are merged into one non-indexed geometry (22,512 vertices) with static attributes `position`, `aColor`, `aT`, `aEdge`, `aStart`.
- **Hidden by default (Task 8)**: the `EdgeField` shader draws nothing for an unlit edge except a low-density slow ambient comet (10% of edges, speed `0.085`) that traces a faint line only under its own head. Hover / selection / highlight sets `vLit = 1` for that subgraph's edges, drawing them fully (`vColor · 2.45` plus a travelling comet at speed `0.55`, delayed by hop depth `−depth·0.26`). Unrelated wires keep only the dimmed ambient comet (`uActive` mixes it to 0.35).
- Per-edge state lives in a `DataTexture` (R = lit, G = depth/8) rebuilt only when the reveal changes — no per-frame buffer uploads. Reduced motion freezes `uTime` at 0.

**Dust** — 260 additive points (104 on the `low` tier), `y` rotation `t·0.012`.

**Traversal** — `traverse(id)` BFS over `wiring`, returning `{ nodes, edges, depth }`. `outputsDependingOn(id)` finds output heads that depend on a skill/course; `unionTraversal(ids)` unions their subgraphs; `hoverTraversal(id)` returns the full reverse traversal for outputs and the node plus its directly wired neighbours/edges for skills and courses. The root memoises the selected traversal on `selectedId`.

**Highlights (Task 8)** — `sceneStore.graphHighlight` holds `{ key, nodeIds, edgeIds, frame, version }`; `setGraphHighlight(input | null)` clears `selectedId`, and `selectProject` / `setTab` clear the highlight. A multi-node highlight supersedes single selection in 3D: lit nodes are `nodeIds`, lit edges are `edgeIds`, unrelated nodes drop to 0.1. Search and recruiter mode both use this one mechanism.

**Camera flight** (tab 1 only, `gsap.to(frame, { focusBlend, duration 1.4, ease 'power3.inOut' })`; under reduced motion `focusBlend` is set directly and `CameraRig` snaps):
- highlight with `frame: true` → `frameNodes()` fits the bounding sphere of the highlighted node ids (min radius 2.4 + 1.4 margin, FOV/aspect aware, slight elevation) and blends `focusBlend` to 1.
- experience head (`col 2`) → `focusBlend 1`, parked `5.0` units from the node, `focusCam.y += 0.35`.
- **project head (`col 3`) → `focusBlend 0.55`, parked `9.5` units** — the half-zoom the owner asked for; the traversal stays lit and the user keeps free orbit. `NetworkTab` deliberately shows only a "free look — drag anywhere to revolve around the highlighted path" hint instead of a card.
- deselect → `focusBlend 0`.

**Rotation choreography** (`useFrame`)
- `group.visible = tab !== 4` → the certifications room has no network at all.
- tab 1: `rotation.y/x` ease to 0 at rate `delta·2.2`, so OrbitControls starts from a clean pose.
- otherwise: `rotation.y += delta · (tab === 0 ? 0.05 : 0.065)`, `rotation.x = sin(t·0.06)·0.05`.

**Tab 1 overlay — search + recruiter mode** (`NetworkTab.tsx`)
- Search field bottom-centre (`pointer-events-auto`); autocomplete from store skills/courses (prefix first, then substring, max 8). The active suggestion lights `outputsDependingOn(nodeId)` (or the node itself if it has no dependents) via `unionTraversal`, sets `graphHighlight` with `frame: true`, and shows `"Python → lights 3 heads: …"`. Enter / ArrowDown / ArrowUp cycle results; Esc clears the query and highlight. Leaving tab 1 clears any highlight.
- Recruiter mode: small button opens a panel with a textarea. `matchJobDescription(text, state)` in `autoMatch.ts` scores skills/courses by mention count + alias table, then ranks projects/roles by overlap (roles inherit prerequisites from projects wired through them). The panel lists matched chips and `Fit: <title> <n>/<m> skills matched` with matched and missing items; matched skills/courses and ranked outputs with `matchedCount > 0` are lit. Pure client-side — no fetch/XHR.
- `App.tsx` ignores ArrowUp/ArrowDown while an input/textarea/contentEditable is focused; Escape blurs the field and clears selection + highlight.

### 3.10 Certifications — `src/components/tabs/CertsTab.tsx`

The "shelf in a dark room":

- Root is `pointer-events-auto` (**the fix**), height full, `pb-24` so the tab controls never overlap.
- Two shelves of three plaques, `[perspective:1100px]`, each shelf with a `.shelf-ledge` hairline.
- **The beam**: `BEAM = 330px`, `CLEAR = 58%`. A near-opaque layer `rgba(1,3,8,0.955)` sits above the bright cards with
  `mask-image: radial-gradient(circle 330px at var(--fx) var(--fy), transparent 0%, transparent 58%, black 96%)`
  so the cards are only visible inside the torch and the rest of the room is dark.
- **Per-plaque light level**: the same rAF loop measures each card's centre distance to the beam and writes `--lit ∈ [0,1]` (`1 − d/(BEAM·0.92)`, lerped 0.14/frame). CSS then lifts the plaque `−7px`, scales it `0.985 → 1.0`, warms the border, adds an outer glow, sweeps a 108° specular band across the glass and reveals the issuer line (`opacity .22 → 1`).
- **Arrival sweep**: for the first 1500 ms the beam eases from 8 % to 86 % of the layer width at 34 % height (a tutorial gesture), then hands over to the cursor on the first `pointermove`/`pointerdown`; pointer position is lerped at 0.16/frame for a slightly lagging torch.
- Extras: a `mix-blend-screen` teal halo at `0.86·BEAM`, five dust motes masked to the beam, and a drag fallback for touch.
- Network hidden and lights dimmed on this tab; every stored cert, no status text. Plaques are chunked three-per-ledge for any list length (the copy reads "N plaques in a dark room", "One plaque" for a single item). The shelves live in a `data-scroll` column so a long list scrolls, while the beam mask, halo and motes stay pinned to the non-scrolling frame (`frame` ref for coordinates, `layer` ref for the cards).

### 3.11 Applied Experiences — `src/components/tabs/ExperienceTab.tsx` ("Debrief")

- Left: a **vertical timeline rail** (EdgeFirm → IBAGrads → Enigma) with glowing node dots, plus `←`/`→` buttons and matching arrow keys.
- Right: **one role at a time** in a `glass` card — title, org, period, location, a "highlight" badge, then three **impact numbers** (`STATS`, e.g. "~70 students taught / 4 batches / 1st in the IBA entry test") and the full bullet list in a `data-scroll` region capped at `34vh`.
- **Store-driven overflow rules**: the rail is a `data-scroll` column capped at `52vh` (a role added in the store scrolls into view instead of pushing the card); the impact-number band is rendered only when the active id has curated `STATS` (new roles get no empty bordered strip); bullets and titles carry `break-words` + `whitespace-pre-line` so hard-wrapped store text keeps its line breaks; the footer reads the role's `networkLabel`. The cursor is clamped when roles are deleted.
- framer-motion blur/slide transition between roles.
- **The network drives it**: `useEffect(() => selectProject(roleNodeId[role.id]))` means stepping the rail lights that role's gold head and its prerequisites behind the glass, and `SceneCanvas` relaxes the DOF because `selected && tab === 2`.

### 3.12 Projects & Deliverables — `src/components/tabs/ProjectsTab.tsx` ("Build Inspector")

- **Bento grid**, `grid-cols-2`, six projects on one screen. Rows are `minmax(92px,1fr)` so they share the height while they fit and the grid itself becomes a `data-scroll` scroller once the store holds more projects than fits (`span: 'large'` tiles span two columns — PantryPal, Hybrid RAG).
- **Hovering (or focusing) a tile** calls `selectProject(projectNodeId[id])`, so sweeping across the grid visibly flickers the background network from one subgraph to another; the tile itself warms to `rgba(0,150,180,0.18)` with a teal glow.
- **Clicking** opens a case study panel (`380px`, `lg` and up, `AnimatePresence`) with description, stack chips and build notes; an open panel owns the selection, and the tiny grid tiles keep their own hover behaviour. The description is its own `data-scroll` region capped at `24vh` with `whitespace-pre-line`, the notes list keeps the remaining height, and the repository link is `shrink-0`, so a long description can never push the bullets or the link out of the card.
- Unmount cleanup calls `selectProject(null)` so leaving the tab doesn't leave the graph lit.

### 3.13 Network overlay — `src/components/tabs/NetworkTab.tsx`

Deliberately `pointer-events-none` except for the head index, so the whole screen is a drag surface in tab 1.

- Kicker `02 — The Network`, title `Multi-head architecture`.
- **Head index** (`aside`, right edge, `196px`, hidden below `sm`): every one of the 9 output heads as a button, grouped by column colour and hint (`output head A/B`). Clicking selects/deselects — the keyboard/trackpad alternative to hunting tiny dots.
- **Traversal read-out** (bottom-left glass card when something is selected): name, `N prerequisites lit · M connections active`, then up to 10 chips (`+k more`), or, for a project head, the free-look hint.
- **Legend card**: each column with its colour and node count, plus the one-line controls summary: *drag to revolve 360° · gold head = fly-in focus · cyan head = mid-zoom highlight you can orbit · esc to release*.

### 3.14 Contact — `src/components/tabs/ContactTab.tsx` (untouched on purpose)

- One floating `glass` card, `max-w-lg`, `perspective(1100px)`, `rotateY ±7° / rotateX ∓6°` mapped to the pointer.
- Magnetic elements (`data-magnet`): GitHub, LinkedIn, Email and the three resume buttons. Their centres are re-measured on `pointerEnter` (while untransformed); inside **140 px** each translates toward the cursor by `0.32·(1 − dist/radius)`, with a 260 ms spring-y transition.
- Downloads: `download` attribute onto `/resumes/resume_{AIML,SWE,PM}.pdf`.
- The heading (`Let's build something` / `06 — Contact & Resumes`) is exactly as the owner approved — **do not restyle it**.

### 3.15 Intro — `src/components/tabs/IntroTab.tsx`

- Centred `.glass` panel `max-w-4xl`, column on mobile → row at `sm`.
- Portrait: `/profile.webp`, `h-36 w-36` → `h-44 w-44`, `rounded-xl`, `object-cover object-top` (keeps the face framed), inside a 1 px teal frame with a 55 px teal shadow.
- Kicker, name, role, education line (`BS in Computer Science · Expected 2027`) and the intro paragraph — **all from the live store** (`profile.name / role / intro / education / photo`). The card opts into `pointer-events-auto` and the paragraph is a `data-scroll` region capped at `38vh`, so a long intro scrolls instead of paging to the next tab (the network is non-interactive on this tab anyway).

### 3.23 Task 6 systems — adaptive quality, comets, boot, portrait

- **Adaptive quality (`sceneStore.ts`, `SceneCanvas.tsx`).** `QualityTier = 'high' | 'mid' | 'low'`. `initialTier()` starts on `low` for coarse/touch devices with `hardwareConcurrency ≤ 4`, otherwise `high`. `QualityMonitor` (inside the Canvas) calls `sampleFrameTime(deltaMs)`; `perf` ignores the first 3 s warm-up, averages the next 60 frames, and calls `stepQualityDown()` when the average exceeds 22 ms; `stepQualityDown` only moves down (never up) and sets a hold so one bad window produces one step. Per-tier effects: dpr `[1,1.75] / [1,1.25] / 1`; shadows only on `high`; DOF off on `mid`/`low`; chromatic aberration off on `low`. `__quality` on the DEV bridge exposes `tier`, `avg`, `frames`, `hold` and `resetWindow()`; DEV console logs `[quality] tier → <tier>` and the initial tier. `REDUCED_MOTION` is a single flag in `sceneStore`.
- **Comet wires (`wires.ts`, `NeuralNetwork.tsx` `EdgeField`).** Geometry attributes: `position`, `aColor` (per-vertex colour), `aT` (distance along the tube), `aEdge` (edge index), `aStart` (edge start along the tube); all static after build. Uniforms include time and a per-edge state `DataTexture` (1 row × edgeCount) rebuilt only when `selectedId` changes; the shader mixes REST `0.16` to LIT `2.45`, adds additive comet heads with `depth * 0.26` delay and ambient comets, and keeps the material additive + double-side with depth write off. No geometry attribute uploads happen per frame. `wireSignature()` and wire disposal are unchanged.
- **Boot (`sceneStore.ts`, `BootSequence.tsx`, `App.tsx`, `IntroTab.tsx`).** `frame.boot` 0 → 1 over `BOOT_MS = 2200` ms via `advanceBoot(delta)` in `CameraRig`; `beginBoot()` is called on mount and immediately sets `boot = 1` when `prefers-reduced-motion`, when `sessionStorage['ahzam_boot_seen']` is set, or when the URL hash is a deep link other than `#intro`. `skipBoot()` (keydown / pointerdown / wheel) jumps to 1. Once finished, the session key is written, so a reload in the same session mounts already at 1 with the overlay hidden. Choreography: hairline → column layer ramps (nodes/headings in `NeuralNetwork`) → intro glass card (boot finale in `IntroTab`). `BootSequence` sets `aria-hidden` and unmounts after completion.
- **`useScramble.tsx`.** Renamed from `useScramble.ts` because the module exports both the hook and the `ScrambleText` component. `useScramble(text, delay, ms)` returns display text; `ScrambleText` renders the real text in an invisible flow span (reserves exact width and wraps identically) plus an absolutely positioned scrambled overlay, with the real text in `aria-label`. It animates once per mount and on text change, and renders plain text under `REDUCED_MOTION`. Used in `IntroTab` (name), `NetworkTab` (kicker, traversal read-out name), `ExperienceTab`, `ProjectsTab`, `CertsTab` (kickers).
- **Particle portrait (`utils/portraitPoints.ts`, `components/ParticlePortrait.tsx`, `IntroTab.tsx`).** `samplePortraitPoints(img, 30_000)` draws the image to an offscreen 256 px canvas, reads pixels, picks up to 30k points weighted by luminance, and keeps the sampled RGB per point. `ParticlePortrait` renders a transparent R3F `<Canvas orthographic>` in a `220%` box centred over the portrait slot inside the glass card (`CANVAS_SCALE = 2.2`). Shader: `home = position.xy * uSlot`; pointer repulsion `exp(-dist / (uSlot·0.42))`; curl-like flow; drift toward the viewport centre when `frame.tab !== 0`; alpha fades during the full tab-exit dispersion. Spring `K = 120`, `D = 13`; scatter target is `0` at rest, `0.55` on hover (non-touch pointers), `1` when off the intro tab; the canvas mounts scattered and reforms. Fallback image is always rendered underneath and fades out when particles are ready; `prefers-reduced-motion`, `quality === 'low'` and load/context errors keep the `<img>` only. DEV handle `window.__portrait` reports `mode`, `count`, `ready`, `failed`, `quality`, `tab`.

### 3.16 Typography & palette

- `index.html` preconnects and loads `Outfit:wght@300..800` + `JetBrains+Mono:wght@400..700`.
- `tailwind.config.js`: `sans`/`display` → Outfit, `mono` → JetBrains Mono; `colors.ink #09090b`, `colors.card rgba(0,150,180,0.15)`.
- `index.css`: body is `font-mono` (so all UI copy is JetBrains Mono); `h1,h2,h3,.font-display` are Outfit. Verified live: `h1 = Outfit`, `body = JetBrains Mono`.
- Vars: `--background #000000`, `--background-end #020813`, `--accent #0096b4`, `--accent-rgb 0,150,180`, `--card-bg rgba(0,150,180,0.15)`, `--accent-transition 700ms cubic-bezier(0.22,1,0.36,1)`.
- `.glass` = `1px solid rgba(0,150,180,0.22)` + `rgba(0,150,180,0.15)` + `blur(24px) saturate(150%)`.
- Accent utilities: `.accent-text .accent-bg .accent-tint .accent-border .accent-glow .accent-ring`.
- `.grain` fixed noise overlay, 5 % opacity, 8 s steps animation.
- `.cert-card` / `.cert-issuer` / `.shelf-ledge` are the torch-driven shelf styles (§3.10).
- `prefers-reduced-motion` disables grain, marquee and (in three) pulses/signals.

### 3.17 Background shader — `src/three/FluidBackground.tsx`

Full-screen plane (`depthTest false`, `renderOrder −1000`) running domain-warped FBM noise: black → midnight `#020813` gradient, muted teal `vec3(0, .18, .22)` and deep-blue `vec3(.055,.118,.24)` wisps, a 5 % accent bleed, a barely-there breathing pulse, an edge vignette, and `col *= 1 − uDim·0.88` where `uDim` follows `frame.certDim` — which is how the certifications room goes lights-out.

### 3.21 Ingest agent — `src/services/portfolioIngestAgent.ts` + the dev route

- **Request**: `{ mode:'portfolio-ingest', source:{ filename, kind, text, charCount, pageCount, createdAt }, context:{ skills, courses, experiences, projects, certifications }, instructions, schema, schemaName }`. The context is ids **and** labels, so the model can match an existing entry (e.g. `edgefirm`) instead of duplicating it.
- **Schema** (`INGEST_RESPONSE_SCHEMA`, forwarded as `response_format.json_schema` with `strict: true`): `targetSection` (`experience|projects|certifications|skills_courses|mixed`), `summary`, `items[]` (`kind`, optional `id`, `title|org|subtitle|period|location|highlight|description|bullets|tech|span|github|issuer|date`, `wiredNodeIds`), `newSkillsToAdd`, `newCoursesToAdd`.
- **Validation** (`validateIngestResponse`, pure): unknown `kind`/`title`-less items/experience-without-bullets are dropped with a warning; strings are whitespace-collapsed and clamped (title 120, description 2200, bullet 600 × 14, tech 20 × 40, items 12, new nodes 15); `span`/`targetSection` fall back safely; duplicate/existing skill+course names are removed from the “new” lists; `wiredNodeIds` are resolved against live skill/course **ids or case-insensitive names**, experience ids **or** labels, and proposed new node **names** (mapped to `new-skill:`/`new-course:` placeholders) — everything else is dropped and reported. `ok:false` when nothing usable remains. (Accepting names was a real fix: a model that answers `"Python"` instead of the slug `"python"` used to lose the whole edge silently.)
- **Edit sanitizer** (`sanitizeEditedDraft`, pure): re-clamps everything the owner typed in the review card, drops items whose required fields they emptied, and re-filters wiring against the live graph plus the draft's own new nodes, so hand-edited ids cannot reach `wires.ts` either. `{ok:false}` when nothing is left to apply.
- **Client** (`requestPortfolioDraft`): typed `IngestAgentError` codes (`not-configured`, `network`, `unauthorised`, `invalid-json`, `schema`, `empty-source`); bare or fenced JSON accepted; never writes.
- **Apply** (`applyDraft`): creates new skills/courses first, then add/update experience or project, then `updateWiring` split into the three buckets from live state; certifications are add-only (the store has no update mutator) and an existing one is reported instead of overwritten. Returns `{created, updated, skillsAdded, coursesAdded, wired, errors}`.
- **Dev route** (`vite.config.ts`, `apply: 'serve'`): POST only, same-origin check, 3 MB cap, `OPENAI_API_KEY` + `INGEST_MODEL` read without the VITE_ prefix, `response_format: json_schema`, returns `{ draft, model }`; no key ⇒ `503` with the message the UI shows. It never ships in the bundle and must be replaced by a real authenticated function in production (`docs/LLM-INGESTION.md`).

### 3.22 Staged review — `src/components/studio/DraftReview.tsx`

- **Ownership**: the card owns a private copy of the draft (`useState(draft)`); the parent remounts it with `key={draft.createdAt}`, so a new model response always starts from the model's version. Nothing is written until **approve & apply**.
- **Editable fields** per item: title always; project → subtitle, span, description, bullets (one per line), tech/tags (comma separated); experience → organisation, period, bullets; certification → issuer, date. These are the same clamps the model output goes through, re-applied on apply by `sanitizeEditedDraft`.
- **Neural wiring**: the selected links render as removable chips (`title="Remove this link"`); a `Link2` button opens a searchable `CheckList` of **all** skills, courses, roles and the draft's proposed new nodes, so any link can be added or removed. Proposed new skills/courses are chips with a `do not add` action that also strips their `new-skill:`/`new-course:` references from every item.
- **Read-out**: section badge (Experiences / Projects / Certifications / Skills & coursework / Mixed), an `updates existing` badge, `N new · M update · K node(s) · E edge(s)`, the model's summary, per-item `create`/`update` badges with the existing id, `N node(s) · N edge(s)` per item, dropped-id and validation warnings, and an inline error when the edits cannot be applied.
- **Apply**: `onApply(sanitized)` → `applyDraft()` → guarded store mutators → one commit → `usePortfolioData` subscribers (tabs) and `useNetworkGraph` (nodes, edges, wires) rebuild on the same tick; the drawer flashes `Applied — 1 created · 1 updated · 6 edge(s) wired. The network was rebuilt.`
- **No new chrome**: it renders inside the existing ingest section of the drawer, uses the shared `ui.tsx` primitives, and inherits the `data-scroll` contract (a wheel over the node picker never pages the tab underneath).

### 3.20 Source ingestion — `src/utils/ingestSource.ts`

- **Types**: `IngestSource` = `{ id, kind: 'text'|'pdf'|'txt'|'md', filename, text, charCount, wordCount, bytes, pageCount, createdAt, truncated }`; `describeSource()` renders `resume.pdf · 2 pages · 3,884 chars · 501 words · 89 KB` and `sourceTimestamp()` the captured-at line.
- **Normalization** (`normalizeSourceText`, pure): CRLF → LF, tabs → spaces, `\u00a0`/zero-width stripped, `word-\n` hyphenation rejoined, then a line pass that merges soft wraps into paragraphs while bullets (`- * • · ‣ ▪ ◦ – —`), numbered items, `#` headings, ALL-CAPS lines and `Skills:`-style labels start a new block. A bullet keeps absorbing following lines (so a wrapped bullet stays one bullet); blank lines become paragraph breaks. Three separate block regexes on purpose — one combined `/i` pattern classified every sentence as a heading and stopped merging.
- **PDF** (`extractPdfText`): `pdfjs-dist/legacy/build/pdf.mjs` + `pdf.worker.min.mjs?url`, both loaded lazily through one cached promise (a failed load is retried). The modern build threw `a.toHex is not a function` on this Electron/Chromium, hence legacy; its worker is a 1.3 MB asset, the parser lands in its own 558 kB lazy chunk. Text items are reassembled with `hasEOL` + inter-item spaces, pages joined by a blank line; teardown goes through `loadingTask.destroy()` (pdf.js 6) with `doc.cleanup()` as fallback, wrapped in try/catch so cleanup can never lose the extracted text.
- **Entry points**: `readIngestSource(file)` (kind by extension/mime, 8 MB and empty checks, typed errors), `readPastedSource(text, filename='pasted-notes.txt')`, `kindForFile`, `buildSource` (normalize → 60k cap → counts → timestamp).
- **UI**: drawer section `ingest` — textarea + “use pasted text”, “choose file” (`accept=.pdf,.txt,.md`), a drag-and-drop zone with a highlight state, inline error line, and the captured-source card (6-field `<dl>` metadata, timestamp, truncation badge, `pre` preview of the first 1,400 chars in its own `data-scroll`, plus a pointer to `docs/LLM-INGESTION.md`). Everything lives in drawer state; nothing is persisted or sent.

### 3.19 Owner mode — `portfolioStore.ts` + `components/owner/OwnerGate.tsx`

- **State**: `ownerUnlocked` (module) + `sessionStorage['ahzam_owner_session']` (tab-scoped), exposed through `getOwnerState()` / `subscribeOwner()` / `useOwnerMode()`; the snapshot is cached so `useSyncExternalStore` stays stable between notifications.
- **Config**: `VITE_OWNER_PASS_HASH` (64-hex, `sha256:`-prefixed hex, or a plain string for local dev), `VITE_OWNER_PASS_HINT` for the prompt's footnote. Missing hash ⇒ `configured: false` and the gate explains how to set it instead of letting anyone in. Values are baked at build time, so a new hash means restart `vite` (dev) or rebuild (prod).
- **Verify**: `crypto.subtle.digest('SHA-256')` → hex compare; 5 failures ⇒ 30 s lockout; success stores the session flag and notifies.
- **Enforcement**: `guardWrite(action)` is the first statement of every mutator and returns a safe empty value (`null` for `add*`, early return for `update*/delete*/reset`, `{ ok: false, error }` for imports). `commit()` warns and returns if the gate is locked, so a mutation that slips past its own guard still cannot write or notify. `assertOwner()` is exported for future server calls (LLM ingestion).
- **UI**: locked → only `<StudioTrigger locked />`, a 36 px padlock with `aria-label="Owner sign-in"` opening `OwnerGate`; unlocked → the `edit / add` pill plus a padlock-open button that re-locks (which unmounts the drawer). `App.tsx` also drops `studioOpen`/`gateOpen` whenever the unlock is lost, and suspends arrow/wheel tab navigation while the gate is open.
- **Threat model (honest)**: the digest is in the public bundle and the unlock flag is in `sessionStorage`, so this stops casual visitors and accidental edits — not a determined attacker. Anything that costs money or writes to a shared store must be authorised server-side (`docs/LLM-INGESTION.md`).

### 3.18 Content studio — `src/components/studio/*`

- **Trigger** (`StudioTrigger`): `absolute bottom-5 right-5 z-30`, `pointer-events-auto`, frosted teal pill labelled `edit / add`, `aria-label="Open the portfolio studio"`. It is rendered only while the drawer is closed, so it never competes with the drawer for clicks. No nav bar was added; the tab shell is untouched apart from the `studioOpen` guards.
- **Drawer** (`PortfolioManagerDrawer`): `fixed inset-0 z-40`, a blurred `absolute inset-0` backdrop button (click closes), and a `max-w-[560px]` right-hand `aside` (`role=dialog aria-modal=true`) in `#03070d/95` + `backdrop-blur-2xl`, sliding in with framer-motion (0.32 s). Header holds the section pill-nav plus a transient status line (`ok` teal / `err` rose, auto-clears after 4.2 s); the body is a `data-scroll` column so a wheel gesture over the drawer never pages the tab behind it.
- **Projects** – live list with edit (pencil, loads the record *and* its wiring into the form) and delete; form fields title, subtitle, summary, build notes (one per line), tech (comma separated), tile span (`normal/wide/large`), repository URL; then three searchable `CheckList`s for Skills / Courses / Experiences and an `auto-match` button. Saving an existing id calls `updateProject` + `updateWiring`; saving a new one calls `addProject({id: slug(title)})` then `updateWiring`, which is what makes the node appear in the graph in the same commit.
- **Experiences** – same pattern with role title, org, period, location, bullets, a “highlight” checkbox, and Skills / Courses / Experiences multi-selects.
- **Certifications** – list with delete (cert edits never rebuild the 3D graph) and an add form (title, issuer, optional date); the shelf re-chunks itself.
- **Skills & Courses** – add a skill or a course (with live node counts and a chip list of what exists); both call `addSkill` / `addCourse`, which return the existing node when the name already exists.
- **Wiring / Backup** – pick any of the 11 output heads (projects + experiences), tick its prerequisites against a live edge counter and `save wiring`; then `export JSON` (Blob download named `portfolio-YYYY-MM-DD.json`), `import file` / `import pasted JSON` (both surface `importPortfolioJson`'s error verbatim), and a two-click `reset to default`.
- **Form primitives** (`ui.tsx`): `Field`, `TextInput`, `TextArea`, `Button` (primary/ghost/danger), `CheckList` (search filter for long lists, per-list `data-scroll`, `role=checkbox` buttons) and `SectionTitle` — all in the existing fonts/palette (Outfit headings, JetBrains Mono inputs).
- **Auto-match** (`autoMatch.ts`): lower-cases the joined title/subtitle/summary/bullets/tech text; names of 1–3 word characters match on `\b` boundaries (so “maintain” never suggests AI, and `C++` still matches), longer names match as substrings, and a small alias table maps `postgresql`/`supabase` → `PostgreSQL (Supabase)`, `node(js)` → `Node.js`, `js` → `JavaScript`, `react 19` → `React`. It only ever *adds* to the current selection — nothing is silently removed.
- **App wiring**: `studioOpen` state in `App.tsx`; the keydown handler returns early (Escape closes) and the wheel handler bails while it is open, so the discrete tab system stays intact underneath.

---

## 4. Graph data (`src/three/networkData.ts`)

Content now comes from the store (§5): `networkData.ts` owns only layout, edges and traversal, and derives all four column node lists from the store inside `buildNetworkGraph(state)` — a pure function re-run whenever the structural signature changes (§5.6). The inventory below is the seed and still describes the shipped graph. Wiring is authored by **name** in the store's `SEED_WIRING_NAMES`, converted to skill/course/experience **ids** at seed time, and flattened back to node labels here — so it is checked by both id and label.

**Column 1 — Core Skills & Tools (55, `x −11.6`, teal):** Python, PyTorch, TensorFlow, scikit-learn, LangChain, Sentence Transformers, Pinecone, BM25, DQN, RAG, MLflow, Gemini API, NumPy, Pandas, JavaScript, HTML/CSS, React, React Router, Vite, Tailwind, Flutter, GetX, Node.js, Express, C++, SQL, PostgreSQL (Supabase), Prisma, REST APIs, JWT, OAuth 2.0, AWS CloudWatch, Firebase, Twilio, Git/GitHub, GitHub Actions, VS Code, Cursor, Claude Code, Windsurf, MS Entra, MS Power Apps, MS Office, MS Excel (Pivot Tables), Clickup, Trello, Figma, Agile/Scrum, Standups, Sprint Planning, Kaggle, Google Colabs, Verilog, Antigravity, Freebuff.

**Column 2 — Highlighted Coursework (22, `x −3.9`, blue):** Statistics, Linear Algebra, Calculus, Discrete Math, Numerical Analysis, Statistical Inference, OOP, DSA, Computer Architecture and Assembly Language, Operating Systems, Database Systems, Digital Logic and Circuit Design, TOA (Theory of Automata), Machine Learning, AI, NLP with Deep Learning, Web-Based App Dev, Software Engineering, Cloud Computing, Computer Networking, HCI, Electricity Magnetism and Waves.

**Column 3 — Applied Experiences (3, `x 4.1`, gold):** EdgeFirm Intern, IBAGrads Instructor, Enigma Module Head.

**Column 4 — Projects & Deliverables (6, `x 11.2`, cyan):** Weather Ways, Multi-Agent Path Finding (MAPF), Hybrid RAG System, PantryPal, AcademIQ, S4 Galaxy Classifier.

**Wiring (source → prerequisites), exactly as briefed — 67 edges:**

```
Weather Ways              → Flutter, Node.js, Prisma, Gemini API, AWS CloudWatch, Firebase,
                            OAuth 2.0, Twilio, GitHub Actions, Software Engineering,
                            Cloud Computing, Web-Based App Dev, EdgeFirm Intern
Multi-Agent Path Finding  → Python, PyTorch, DQN, Google Colabs, AI, DSA, OOP, Linear Algebra
Hybrid RAG System         → Python, LangChain, Pinecone, Sentence Transformers, BM25, RAG,
                            Kaggle, NLP with Deep Learning, Machine Learning, Statistical Inference
PantryPal                 → React, Node.js, Express, PostgreSQL, REST APIs, JWT, Agile/Scrum,
                            Windsurf, Database Systems, Web-Based App Dev, Software Engineering
AcademIQ                  → JavaScript, Node.js, SQL, Agile/Scrum, Figma, Cursor, HCI,
                            Software Engineering, Database Systems
S4 Galaxy Classifier      → C++, Python, Verilog, PyTorch, Computer Architecture and Assembly
                            Language, Digital Logic and Circuit Design
IBAGrads Instructor       → MS Excel (Pivot Tables), MS Office, Calculus, Statistics,
                            Linear Algebra, Discrete Math
Enigma Module Head        → Trello, Standups, Sprint Planning, Agile/Scrum
```

`PostgreSQL` is aliased onto the canonical node id `PostgreSQL (Supabase)`; edge colours are the midpoint of the two endpoint column colours, so wires read as flow direction.

---

## 5. Data layer (`src/data/portfolioStore.ts`) — added in Task 1

All portfolio content and the whole graph definition now live in **one** module that persists to the browser and notifies React. `resumes.ts` is a compatibility shim: it re-exports seeded snapshots, `personas`, `defaultPersona`, `resumeFiles`, every legacy type, `filterByPersona()` and `getPersona()`, so old imports still compile. Nothing in `src/` imports `skillCategories` any more (it was dropped — grouping is now an optional `category` field on `SkillNode`/`CourseNode`).

### 5.1 State shape

```ts
PortfolioState = {
  version: 1
  profile:        ProfileInfo        // name, role, intro, location, email, phone, linkedin, github,
                                     // photo, education { school, degree, period, coursework }
  resumeFiles:    ResumeFile[]       // 3 · { persona, label, file }
  experiences:    ExperienceItem[]   // 3 · id, title, org, location, period, highlight?,
                                     //     networkLabel, bullets: { text, personas? }[]
  projects:       ProjectItem[]      // 6 · id, title, subtitle, description, tech[], bullets[],
                                     //     github?, live?, span, networkLabel?, personas?
  certifications: CertificationItem[]// 6 · id, title, issuer, date?, personas?
  skills:         SkillNode[]        // 55 · id, name, category?, personas?
  courses:        CourseNode[]       // 22 · id, name, category?
  wiring:         GraphWiring        // 8 sources → { skills[], courses[], experiences[] } of ids
}
```

### 5.2 Seeds (verified counts, not estimates)

| Collection | Count |
|---|---|
| skills | 55 |
| courses | 22 |
| experiences | 3 (`edgefirm`, `ibagrads`, `enigma`) |
| projects | 6 (`mapf`, `pantrypal`, `rag`, `weatherways`, `academiq`, `s4`) |
| certifications | 6 (no "In Progress" entries) |
| wiring sources | 8 (6 projects + `ibagrads` + `enigma`; `edgefirm` appears as a target of Weather Ways) |
| wiring edges | **67** (13 + 8 + 10 + 11 + 9 + 6 + 6 + 4) |
| graph nodes | 86 = 55 + 22 + 3 + 6 |

Seed identity is preserved from the old hardcoded data: same order, same labels, same `mulberry32` scatter, so the network looks unchanged. `Multi-Agent Path Finding` still carries `networkLabel: 'Multi-Agent Path Finding (MAPF)'` and experiences carry `networkLabel` (`EdgeFirm Intern`, …) — that label, not the title, is the node id.

### 5.3 Ids and wiring

- Skill / course ids are slugs of the name (`python`, `scikit-learn`, `toa-theory-of-automata`, `postgresql-supabase`), deduped with `-2`, `-3` suffixes.
- Projects and experiences reuse their stable ids; `networkLabel ?? title` is the graph node label.
- `GraphWiring` stores **ids only**, so renaming a skill cannot silently break an edge. Deleting a project removes its entry; deleting an experience also strips it from every other entry's `experiences[]`.
- The seed is authored by **name** for readability (`SEED_WIRING_NAMES`), with `PostgreSQL → PostgreSQL (Supabase)` as the one alias; unknown names are skipped with a DEV warning rather than throwing.

### 5.4 API

```ts
getPortfolioData()                                  // non-React snapshot (3D layer, ids)
usePortfolioData()                                  // React subscription (useSyncExternalStore)
subscribePortfolio(fn)                              // manual subscription

setProfile(patch)                                   // shallow merge, education deep-merged
addExperience(item) / updateExperience(id, patch) / deleteExperience(id)
addProject(item)    / updateProject(id, patch)    / deleteProject(id)
addCertification(item) / deleteCertification(id)
addSkill(name, extra?) / addCourse(name, extra?)    // de-dupes by name, returns existing if present
updateWiring(sourceId, { skills?, courses?, experiences? })   // partial: only given buckets replaced
removeWiring(sourceId)
resetPortfolioData()
exportPortfolioJson(pretty?) → string
importPortfolioJson(json) → { ok: true, state } | { ok: false, error }
clearStoredPortfolio()                              // wipes the blob, keeps memory
projectNodeLabels(state) / experienceNodeLabels(state) / flatWiring(state)
```

`add*` helpers accept an explicit id (used when it does not clash) and otherwise slug the title, so an imported item keeps its identity. Every write creates a new state object, persists it, then notifies subscribers once.

### 5.5 Persistence rules

- Key `ahzam_portfolio_state_v1`, `version: 1`. A different `version` is rejected outright, which is the migration hook for a future schema change.
- Reads are lazy (first `getPortfolioData()` / subscribe) and wrapped in `try/catch`. Missing, unparsable, wrong-version or wrong-shaped blobs fall back to a fresh clone of the seed **and rewrite the blob**, so a bad value self-heals instead of failing on every load.
- `sanitizePortfolio()` is field-tolerant: a partially valid blob keeps its good parts and takes seed values for the rest. It rejects a payload only when it is not an object, has the wrong version, or contains none of experiences/projects/skills/courses.
- Writes are best-effort (quota / private mode silently keeps in-memory state).
- Storage is never touched at import time, so the module also bundles and runs under Node (used for the seed-count check).

### 5.6 Consumers, and the reactive 3D graph

`usePortfolioData()` is used by every content tab — `IntroTab` (name, role, intro, education, photo), `ContactTab` (profile, resume files), `ExperienceTab`, `ProjectsTab` and `CertsTab` (`CertsTab` re-derives its three-per-ledge shelves and grows `--lit` lazily for any list length). All of them re-render when the store changes.

The 3D layer is reactive too, through a second, coarser binding: `useNetworkGraph()` / `getNetworkGraph()` in `networkData.ts`. `buildNetworkGraph(state)` is a pure function of the store state (`graphSignature()` decides what counts as structural: skills, courses, experience labels, project labels, wiring — explicitly **not** certifications or the profile), so:

- a certification or profile edit does **not** rebuild the graph;
- adding/removing/reordering skills or courses, renaming a network label, adding or deleting a project/experience, or changing wiring **does**: the graph is rebuilt once, the merged wire geometry is regenerated (`getWires(graph)` keys its cache on `wireSignature()`, a hash of node ids + quantised positions + edge endpoints), and `useNetworkGraph()` re-renders `NeuralNetwork`, `NetworkTab`, `ExperienceTab` and `ProjectsTab`.

`columns`, `nodeDefs`, `nodeById`, `edges`, … still exist as **live** module exports of the current graph for backwards compatibility, but anything that must re-render on a rebuild should read them off the graph object.

Rebuild behaviour that has been verified in the browser: adding a skill takes nodes 86 → 87 and the scene from 86 → 87 node groups; adding a wiring entry takes edges 67 → 68 and wire vertices 22,512 → 22,848 in the mounted mesh; the tab-02 head index goes 9 → 10 buttons without a reload; deleting the selected head clears the selection (a `useEffect` guard drops stale ids) and returns `focusBlend` to 0; the deterministic PRNG is re-created per build, so the same content always lays out identically.

### 5.7 Legacy fields kept on purpose

Every item still carries an optional `personas[]`, and `personas` / `defaultPersona` / `filterByPersona` / `getPersona` still exist. Content is unified — nothing filters by persona — but removing the field would touch the same types the store now persists, so it stays until a dedicated cleanup.

---

## 6. How the brief maps onto the running app

| Brief requirement | Where it lives |
|---|---|
| No navbar, no free scroll | `App.tsx` (no header component, `overflow:hidden`, wheel = 1 step), `TabControls` |
| Fixed full-screen canvas on every tab | `SceneCanvas` → `div.fixed.inset-0.z-0` |
| Dark palette + glass | `index.css`, `tailwind.config.js`, `FluidBackground` |
| Intro glass card + portrait + blurred network | `IntroTab` + tab-0 camera pose + DOF |
| 4-column volumetric multi-head network | `networkData.ts` layout + `NeuralNetwork` |
| Billboarding headings | `ColumnHeadings` (`<Billboard>` + `<Text>`) |
| OrbitControls 360° | `SceneCanvas` + `orbitActive` hand-off |
| Click → reverse traversal glow + dim 0.1 | `Node` (`lit` prop) + `EdgeField` + `traverse()` |
| Experience click = full zoom | `focusBlend 1`, distance 5.0 |
| Project click = half zoom, free inspection, no card | `focusBlend 0.55`, distance 9.5, `NetworkTab` hint only |
| Interrogation bulb with moving shadows | `Interrogation` (floor, spot, cone, cord) |
| Miniature blurred network behind tabs 0/2/3/5 | camera Z + `Effects` blurred pipeline + rotation speeds |
| Network absent on Certifications | `group.visible = tab !== 4` + `tabDim 1` |
| Torch reads only under the cursor | `CertsTab` (`pointer-events-auto` + mask + `--lit`) |
| Experiences / Projects split into two tabs | `ExperienceTab` (tab 2), `ProjectsTab` (tab 3) |
| Contact card untouched | `ContactTab` |
| Outfit / JetBrains Mono | `index.html`, `tailwind.config.js`, `index.css` |
| Real photo in the intro | `public/profile.webp` |
| Deep links | `#intro … #contact`, hash sync in `App.tsx` |

---

## 7. Bugs found and fixed (with root causes — read before debugging)

### 7.1 Blank/black screen after load (the owner's first bug report)
Two independent causes: **raw DOM elements were rendered inside `<Canvas>`** (illegal — the R3F tree is not a DOM tree, so it crashed the render and the canvas never painted), and the canvas was layered under opaque sections with conflicting z-index/overflow. Fixed by using drei `<Html>`/`<Text>`/`<Billboard>` inside the scene, moving to a single `fixed inset-0 z-0` canvas with a `z-10` pointer-transparent overlay, removing opaque `bg-black` sections, and locking `overflow` on `html/body/#root`.

### 7.2 UI overlays swallowing canvas drags
Fixed with the `pointer-events-none` overlay stack and explicit `pointer-events-auto` only on interactive cards. **Every new tab must decide its own hit-testing** — this is the invariant that §7.4 broke.

### 7.3 Output nodes visually stacked
Originally fixed by the "one Y row per output head" rule; Task 8 retired that rule and replaced it with the force layout's minimum-separation pass for output heads (`OUTPUT_MIN_SEP 4.2` in 3D + `OUTPUT_MIN_SEP_XY 3.4` in the screen plane, §3.9). Verified at 1440×900 and 390×844.

### 7.4 Certifications torch frozen at 50 % / 40 % (**the review's headline bug**)
`App.tsx`'s motion wrapper is `pointer-events-none`; `CertsTab`'s root never turned pointer events back on, so `onPointerMove` never fired and `--fx/--fy` kept their CSS fallbacks — the beam looked static and the tab looked broken. Fixed by `pointer-events-auto` on the tab root **and** by adding `onPointerDown` (touch) plus a self-running arrival sweep so the beam moves even before the first pointer event. If the torch ever freezes again, check hit-testing first: `document.elementFromPoint(x, y)` at the card area should return something inside `CertsTab`.

### 7.5 Camera flights did nothing (nodes never centred)
`OrbitControls.update()` runs at priority `-1` (before `CameraRig`'s `useFrame`) and its `update()` calls `lookAt(controls.target)`, overriding the rig every frame. Fixed by copying the rig's desired look-at into `controls.target` each frame, and leaving it alone while `orbitActive`. Any new camera code must respect this ordering.

### 7.6 Orbit could not be released from a focused head
Clicking an experience head locked the camera at `focusBlend 1` with no way out. Fixed in the canvas hand-off: a >6 px drag on tab 1 releases an experience selection (`col === 2`) before setting `orbitActive`, while a project selection is preserved so the user can orbit the lit path. `Escape` clears either.

### 7.7 Edges were 1 px and signals were nonsense
Native WebGL lines can't be thickened → replaced with merged Bézier tubes (§3.9). Signals sat on `(i*7+3) % edgeCount` regardless of the selection → now they ride only the lit edges with a hop-delay (`traverse().depth`).

### 7.8 `releasePointerCapture` console noise
Only during synthetic pointer automation in tests, not an app bug.

---

## 8. Intentional deviations / things deliberately not done

1. **Six tabs, not five** — the owner asked to split Deep Dive, so kickers run `01…06`.
2. **No hard 60 % split-screen column** — the canvas is full-bleed and the library text sits in a constrained column (`max-w-2xl`/`max-w-6xl`) on one side. This still guarantees drag space, and it matches the later "background layer spans the entire screen" instruction.
3. **No wheel-zoom on the network** — the wheel is now the discrete tab control, so OrbitControls has `enableZoom={false}`; orbiting + click-focus is the interaction. Adding zoom would need a modifier key or a different gesture.
4. **No `InstancedMesh`** — 86 nodes × (core mesh + halo sprite + hit sphere) + 9 corona sprites plus one merged wire mesh is comfortably fine here; instancing would cost per-node halo/pulse/colour control for a win that hasn't been measured.
5. **No semantic sub-clusters inside the skills** — the force layout places skills/courses by wiring and hub weight, not by category; grouping them into labelled sub-clusters is a layout rewrite, not a polish pass.
6. **Project clicks don't open a flash card in the network tab** — explicitly requested; the read-out is a one-line free-look hint, and the detailed case study lives in tab 03 where there is room to read it.
7. **Persona machinery retired from the UI but not deleted from the data** (§5, §10.6).
8. **No billboard headings (Task 8)** — dropped in favour of per-node hover labels, lit output chips, the legend and the head index; four kind centroids sit near the origin in a force layout and would collide.

---

## 9. Verification performed (and how to repeat it)

Repeat with `npm run dev`, then from the browser console (dev builds expose `window.__*`):

| Check | What to assert |
|---|---|
| Type / build | `npx tsc --noEmit` clean; `npx vite build` exit 0 |
| Tabs | ArrowDown/Up, bottom arrows and one wheel notch each move exactly one tab; counter reads `0N / 06` |
| Hash | `location.hash` mirrors the tab; opening `#projects` lands on tab 3 and clears any selection |
| Orbit | drag on tab 1 sets `__frame.orbitActive === 1`; node scale ≈ 2.1× for column 0 and outputs |
| Experience focus | click a gold head → `__frame.focusBlend === 1`, camera ~5 units away, camera looks at the node |
| Project focus | click a cyan head → `focusBlend ≈ 0.55`, ~9.5 units, `selectedId` **survives** an orbit |
| Traversal | `traverse('PantryPal')` → 12 nodes (head + 11 prerequisites) and 11 edges; unrelated nodes settle at opacity 0.1 |
| Labels | tab 1 only; at ≥900 px wide PantryPal lights 12 labels (the head included) and the read-out lists 11 chips; below 900 px only the 9 heads are labelled |
| Wires | `__netGroup` contains one mesh with a 22,512-vertex colour attribute; bbox spans all four columns |
| Bulb | on tab 1 the spot position changes between samples; `castShadow`; floor plane at y −5.9 present; the whole rig group is `visible === false` on tab 4 |
| Torch | pointer movement updates `--fx/--fy` (the old bug was that it never did); each plaque's `--lit` rises only near the beam; mask layer present; network group `visible === false` |
| Projects tab | hovering tiles changes `selectedId`; clicking opens the case study; leaving clears the selection |
| Experiences tab | stepping the rail changes `selectedId` to that role's node; `←/→` work |
| Wheel | one notch = one tab; a synthetic wheel dispatched on a `[data-scroll]` region leaves the hash alone while the same event on the background advances a tab (verified on the projects grid) |
| Live tabs (Task 3) | `setProfile({name})` re-renders the intro `h1` in place; adding 3 long-titled experiences shows no stats band, keeps titles to two wrapped lines, and the rail/chevrons track the clamped index; adding a project with a 4-paragraph description scrolls it inside the drawer (508 px in a 216 px box) with the 897 px bullet list and the repo link still visible; two extra certs give 8 plaques across 3 ledges and the copy reads "8 plaques in a dark room"; no horizontal document overflow at 393 px or 1440 px |
| Fonts | computed `h1 → Outfit`, `body → JetBrains Mono` |
| Profile | `/profile.webp` returns 200, ~15 KB |
| Studio (Task 4) | `edit / add` opens the 560 px drawer; `ArrowDown` and a synthetic wheel leave `location.hash` unchanged while it is open; `Escape` closes it; the backdrop and ✕ close it too |
| Studio → graph | adding “Quantum Ledger” with 4 auto-matched skills took nodes 86 → 87, edges 67 → 71, wire vertices 22,512 → 23,856; the tile appeared on tab 03 with stack chips, description and 3 build notes; the drawer's own list went 6 → 7 |
| Studio → experience | “Data Engineering Intern” took nodes 87 → 88, edges 71 → 74; the tab 02 rail went 3 → 4 roles, stepped to it via the rail, showed no stats band, its 2 bullets, and `network: Data Engineering Intern · prerequisites lit` |
| Studio → certs / nodes / wiring | cert add → 7 lit plaques with nodes/edges unchanged (86/67 at that point); skill + course add → 56 / 23 nodes and graph nodes 88 → 90; wiring a new skill to a head took edges 74 → 75 |
| Studio → edit / backup | editing AcademIQ's subtitle re-rendered the tile and left nodes/edges at 86/67 (no structural change); export flashed “Exported portfolio JSON.”; `{"nope":1}` import was rejected with `Expected a portfolio state with version 1 and portfolio content.`; a re-imported state with a new profile name was accepted; two-click reset restored 86 / 67 / 6 / 55 / 22 and the seeded name |
| Task 5 hover/click | hovering the new tile set `frame.selectedId` to the project head, lit its two prerequisites (emissive 0.5 → 3.2), dimmed an unrelated node to 0.1 and brightened the wire colour attribute (0.097 → 1.323); selecting on tab 1 tweened `focusBlend` to 0.55 |
| Task 5 orbit target | after a real canvas drag the camera stayed 13.18 units from `focusTarget × focusBlend` and its forward vector pointed at it (179.8° from the camera→target vector), i.e. OrbitControls is revolving the target `CameraRig` writes |
| Task 5 chrome | 0 `<nav>` / `<header>` elements, 0 page-level links, no fixed element in the top 40 px; tab counter and arrows still work with the drawer closed |
| Task 5 torch / contact | mouse and touch pointer moves both update `--fx` and per-card `--lit`; contact heading and kicker unchanged; 6 magnets intact |
| Studio at 390 px | drawer is full-width (390), the trigger sits at right 370 / bottom 824, the body scrolls, and the document still has no horizontal overflow |
| Ingestion — text | `normalizeSourceText` merges `Python, PyTorch and\ninternational teams.` → one line, rejoins `inter-\nnational` → `international`, keeps `Skills` / `EXPERIENCE:` / `# Title` / ALL-CAPS lines on their own line, keeps `•`/`-` bullets separate and absorbs their wrapped continuations |
| Ingestion — PDFs | the three résumés extract in 400–500 ms each: 2 pages, 4,158 / 3,884 / 4,113 chars, 541 / 501 / 531 words, 88–97 KB, email present, `EXPERIENCE` heading and each `–` bullet on their own line (longest line dropped from 1,355 → 456 chars after en-dash bullets were recognised) |
| Ingestion — limits & errors | 9 MB file → `big.txt is 9.0 MB; the limit is 8 MB.`; `.docx` → `Unsupported file "a.docx" — use .pdf, .txt, .md.`; blank paste → `Nothing to ingest — paste some text first.`; 120 junk bytes named `.pdf` → `pdf-failed: Invalid PDF structure.`; 150,000-char paste truncates to 60,000 with `truncated: true` |
| Ingestion — UI (dev + prod) | pasted notes show `pasted-notes.txt · 190 chars · 30 words` with the normalized preview; dropping `resume_SWE.pdf` produced `resume_SWE.pdf · pdf · 2 · 3,884 · 501 · 89 KB` on the dev server (~1.0 s) and in the production preview build (~2.5 s including the worker fetch); the store was untouched throughout |
| Ingest route (dev) | `GET /api/ingest` → 405; foreign `Origin` → 403 `Cross-origin ingest is not allowed.`; no key → 503 `No model credentials: add OPENAI_API_KEY…`; loader logs `[ingest] dev route ready … no OPENAI_API_KEY` |
| Ingest validation | a mixed response: 3 junk items dropped (no title / unknown kind `podcast` / experience with no bullets) with warnings; `ghost-node` dropped; `python` and `Statistics` not re-added; `Apache Airflow` de-duped; new node names became `new-skill:Rust` / `new-course:Distributed Systems`; existing `edgefirm` matched → `updatesExisting`; caps applied (description 9,000 → 2,200, bullets 30 → 14, bullet 900 → 600, tech 40 → 20, `span:'weird'` → `normal`) |
| Ingest request paths | bare and fenced JSON accepted; `'not json'` → `invalid-json`; `42` and `[1,2]` → `schema: The model did not return a JSON object.`; unknown wiring id `nope-id` dropped with a warning |
| Ingest apply | staged project + new skill applied: nodes 86 → 88, edges 67 → 69, projects 6 → 7, skills 55 → 56, node in col 3 at x ≈ 10.97, skill node in col 0; reset restored 86 / 67 / 6 / 55 |
| Ingest UI | with a mocked `/api/ingest` returning a draft, the drawer rendered **Staged draft** (target section, summary, `+ skill · Apache Airflow`, `⚠ Dropped 1 unknown wiring id(s): ghost.`); **apply draft** gave `Applied — 1 created · 1 skill(s) · 4 edge(s) wired. The network was rebuilt.`, nodes 86 → 88, edges 67 → 71, and the wiring entry `data-engineering-intern` held `python, postgresql-supabase, apache-airflow` + `statistics`; with the real route (no key) it showed `The ingest route is running but has no model credentials (OPENAI_API_KEY is unset).` |
| Draft review — UI | mocked `/api/ingest`: the card renders `MIXED — SEVERAL SECTIONS`, `1 new · 1 update · 1 node(s) · 6 edge(s)`, per-item `CREATE` (4 nodes) / `UPDATE` (`edgefirm`, 2 nodes), `⚠ Dropped 1 unknown wiring id(s): ghost-node.`, and `MOCK-1` as the model tag |
| Draft review — name resolution | the same draft first lost `Python`, `Statistics`, `Cloud Computing` to `Dropped 4 unknown wiring id(s)` because the mock answered with names, not slugs; after teaching `validateIngestResponse` to match case-insensitive names, the same response wired 4 + 2 nodes with only `ghost-node` dropped |
| Draft review — edits | editing the project description, adding a third bullet and `pytest` to the tags, removing the `Statistics` chip, adding `Machine Learning` + `Linear Algebra` from the 80-option picker and dropping the proposed `Apache Airflow` node all updated the card live (`6 edge(s)`) before anything was written |
| Draft review — apply | **approve & apply** flashed `Applied — 1 created · 1 updated · 6 edge(s) wired. The network was rebuilt.`, nodes 86 → 87, edges 67 → 73, `projects: 7`, and `localStorage` held `promptforge` with `tech:[Python, Streamlit, pytest]`, 3 bullets, `span:wide`, plus wiring `{skills:[python], courses:[machine-learning, linear-algebra], experiences:[edgefirm]}` — exactly the toggles chosen in the UI, with `Apache Airflow` absent from the skills list |
| Draft review — graph + tabs | the new node sits in col 3 at roughly `(10.8, 3.8, −1.2)`, `outgoing['PromptForge']` is the 4 chosen links, and the tab-1 head index lists it; selecting it read `5 prerequisites lit · 6 connections active` with `free look — drag anywhere to revolve…` (the 5th is Cloud Computing, pulled in through the EdgeFirm role). Tab 03 showed the new tile with its `pytest` tag after closing the drawer, and a reload kept 87 nodes / 73 edges / 7 projects |
| Draft review — blocked edits | emptying both the description and the bullets of the only item made **approve & apply** show `Nothing left to apply — every item was emptied or dropped.` and left `projects: 7` (no write) |
| Bundle hygiene (LLM) | production bundle contains no `sk-` material and no `api.openai.com` URL — only the error-message string `OPENAI_API_KEY is unset`; the dev route is excluded via `apply: 'serve'` |
| Owner gate — locked | fresh origin: only the padlock (`Owner sign-in`) exists; no `edit / add` pill, no `[role=dialog][aria-label="Portfolio studio"]`, zero `<form>`/password inputs |
| Owner gate — blocked writes | while locked, `addProject`/`addSkill` returned `null`, `importPortfolioJson` returned `{ok:false, error:'Owner mode is locked…'}`, and `reset`/`setProfile`/`deleteProject`/`updateWiring` left 6 projects / 55 skills / the seeded name / `localStorage` untouched (`stored: null` on the fresh origin) |
| Owner gate — wrong / correct passphrase | `nope` → `Wrong passphrase (4 attempt(s) left)`, no session flag; 5 failures → `Too many attempts — locked for 30s`, and the correct passphrase during the cool-down was still refused; after it expired, the right passphrase unlocked, set `sessionStorage` and opened the studio |
| Owner gate — lifecycle | reload with `sessionStorage=1` stayed unlocked; the in-drawer padlock-open button cleared the flag and unmounted the drawer; a reload after relocking showed only the padlock |
| Owner gate — writes when unlocked | added “Owner Gate Probe” through the drawer → 86 → 87 nodes, 7 stored projects; deleting it restored 86 / 67 / 6 |
| Owner gate — keyboard | with the gate open, ArrowDown left `location.hash` unchanged; Escape closes the gate |
| Bundle hygiene | production bundle contains the SHA-256 digest (by design) but **zero** occurrences of the passphrase plaintext (the hint was rewritten after a first build leaked it) |
| Console | no errors on load or after tab cycling |
| Task 6 quality tiers (DPR 2 emulated) | `high`: dpr 1.75, shadows on, 260 dust, 30,000 portrait points; `mid`: dpr 1.25, shadows off, 260 dust, portrait points; `low`: dpr 1, shadows off, 104 dust, portrait shows the `<img>` fallback |
| Task 6 forced downgrade | 66 slow frames (45 ms) at `high`: avg 59.33 ms → stepped to `mid`; next 66 at ~62 ms → `low`; a third slow window stayed at `low` (never steps up) |
| Task 6 frame times (ms avg, headless Chrome on Intel HD 620, DPR 1) | **high:** intro 37.53 · network 40.72 · experience 33.28 · projects 38.14 · certs 43.44 · contact 31.94 — **mid:** 26.30 · 27.36 · 40.76 · 35.45 · 31.03 · 25.35 — **low:** 24.09 · 23.05 · 24.08 · 27.07 · 29.34 · 32.24 |
| Task 6 comets | wire mesh uses additive `ShaderMaterial`; 67 edges / 22,512 verts; PantryPal lights 11 edges, Weather Ways 13; no geometry attribute version changes over 700 ms; state texture rebuilt only on selection change; no legacy CPU colour attribute |
| Task 6 boot | fresh load: `frame.boot` 0 → 1 and `ahzam_boot_seen` written; key skip before completion jumps `boot` to 1 and hides the overlay; reload in the same session mounts at `boot = 1` with the overlay hidden; reduced motion starts at `boot = 1`, shows the real name text immediately, portrait `<img>` only |
| Task 6 portrait | 30,000 points; canvas is 220% and centred on the slot (both centres 400,403 at the test size); scatter value rest 0 → hover 0.55 → leave 0 → tab-away 1 → return 0 |
| Task 6 regression sweep | ArrowDown/wheel/hash tabs; project `focusBlend` 0.55; experience `focusBlend` 1; project selection survives orbit drag; Escape clears; experience drag clears selection; torch `--fx` 280 → 684.7 px and `--lit` changes; network hidden on certs; contact heading `Let's build something` / kicker `06 — Contact & Resumes`; 6 magnets; 0 `<nav>`/`<header>`; padlock only (OwnerGate opens with password input, Escape closes); 0 console errors (4 existing `THREE.Clock` deprecation warnings) |
| Task 8 layout | seed graph 86 nodes / 67 edges; bounds x −6.51…7.56, y −6.15…6.50, z −7.16…6.90; output 3D min separation 4.94; cold layout 63–86 ms, cached 0.1 ms; `columns` carry no x/rowGap/zCols |
| Task 8 incremental | adding skill `Rust` wired to MAPF: `incremental: true`, 23–38 ms, max existing-node move **0**; adding output `Test Project` wired to Python + React: `incremental: true`, max existing move **0**, new output min separation 5.37 (3D) / 3.4 (XY) |
| Task 8 head overlap | 9 output heads projected through `__camera`: 1440×900 min centre separation 103.9 px vs 52.9 px hit diameter; 390×844 min 48.6 px vs 19.7 px |
| Task 8 look | 95 sprites (86 halos + 9 coronas), 173 meshes, 1 dust points; idle screenshot shows points of light and no full wires; search/recruiter screenshots show lit wires, dimmed unrelated nodes, output-only labels |
| Task 8 search | typing `Python` → `search:Python`, 24 nodes / 24 edges lit, lit outputs = MAPF, Hybrid RAG System, S4 Galaxy Classifier, read-out `Python → lights 3 heads: …`, `focusBlend` 0.02 → 1.0; `Py` + Enter cycles `search:Python` → `search:PyTorch`; Esc clears query, highlight and node count |
| Task 8 recruiter | sample full-stack JD → 30 nodes / 28 edges lit, 22 matched skills/courses, 9 ranked fits: AI-Integrated Mobile App Developer Intern 8/12, Weather Ways 8/12, PantryPal 7/11, Hybrid RAG System 5/10, AcademIQ 4/9, Enigma Module Head 1/4…; missing items shown; 0 new resource requests during match; closing clears highlight |
| Task 8 regression | orbit drag sets `orbitActive 1` and moves camera 7.21; ArrowDown → tab 2 `#experience`; `#contact` heading `Let's build something` + kicker `06 — Contact & Resumes`; OwnerGate opens and closes on Escape; 0 console errors, 0 bad responses |
| Task 8 hover reveal | pointer over `Python` → 3 lit edges (its 3 incident edges), chip `Python`; over `PantryPal` → 11 lit edges (full traversal), chip `PantryPal · trace`; with `PantryPal` selected, hovering `Weather Ways` → 13 lit edges, then leaving returns to the selection's 11; deselecting → 0 lit edges, chip gone |
| Task 8 reduced motion | emulated `prefers-reduced-motion: reduce`: `boot = 1`; wire `uTime` stays 0 across 500 ms; bulb position static at `[0, 11.5, 5.5]`; intro rotation static at 0; search `Python` sets `focusBlend = 1` and camera distance to `focusCam` = 0 within 180 ms; Esc sets `focusBlend = 0`; hover still lights 11 edges with `uTime = 0`; tab change mounts no shutter; 0 console errors |

**Not verified:** real mobile/touch hardware (the `low` initial tier was checked by emulation, not on a real phone), Safari/Firefox, fast-GPU frame times (all frame times above are from headless Chrome on integrated graphics), the *visual* animation quality of the boot, comets and particle portrait (checked numerically, not by eye), and the *visual* balance of the bulb (intensity 340 / decay 1.3 is a tuned guess that has only been checked numerically, not by eye). There are no unit tests.

---

## 10. Open items / known rough edges

1. **Touch tuning** — pinch is disabled; orbit on touch works but has no discoverable gesture cue. Certifications has a drag fallback; tab 1 does not tell touch users to drag.
2. **Long node names** ("Computer Architecture and Assembly Language", 45 chars) produce wide hover chips that can run off a narrow screen; persistent chips are output heads only, which limits the clutter.
3. **`public/profile.jpg` (2.2 MB) and `profile-placeholder.png` are dead weight** — nothing references them; deleting them (and keeping `profile.webp`) removes ~2.2 MB from the repo.
4. **Short viewports** — the Experiences card caps its bullets at `34vh` and the Projects case study is `lg`-only, so on a phone a project tile can be clicked but there is no drawer to read; under ~600 px tall the tabs feel tight above `TabControls` (which reserves `pb-24`). A bottom-sheet variant of the case study is the obvious next step.
5. **Reduced motion is partial** — pulses, signals, grain, marquee, wire comets, bulb swing, auto-rotation and camera flights respect it (Task 8); OrbitControls damping and the torch arrival sweep do not.
6. **Dead exports / legacy data**: `.spotlight-card` CSS (unused); the optional `personas[]` arrays on every stored item plus `personas`, `defaultPersona`, `filterByPersona`, `getPersona`. (`skillCategories` has already been removed; Task 8 removed the unused `clusterCentroids`, `edgePositions`, `wiredSources`, `outputNodeIds` exports.) Removing the rest is safe but touches the types the store persists, so it stays for a dedicated cleanup — see §5.7.
7. **No deployment config** — no adapter, no `netlify.toml`/`vercel.json`/Dockerfile, no CI. The reviewer's Netlify Image CDN note only matters once a host is chosen; the WebP already covers the payload win.
8. **Accessibility** — node selection is mouse-only in the canvas (the head index in tab 02 is the keyboard equivalent, and it works); the canvas itself has no text alternative; focus styles exist on buttons but not on the 3D scene.
9. **Performance headroom** — adaptive quality (Task 6) steps `high → mid → low` automatically (no shadows/DOF on mid, no CA and fewer dust on low), so the heavy post-processing stack is no longer permanent. Remaining: 86 lit spheres, 86 halos, 86 hit spheres and the merged wire mesh are not instanced; frame times on integrated graphics are still ~24–43 ms depending on tier.
10. **Rebuilds are incremental (Task 8)** — existing nodes stay fixed at their cached positions and only new nodes relax locally (existing move 0 units). Wire buffers from the replaced graph are disposed on a 1 s timer. A layout cache version bump (`LAYOUT_VERSION`) is required whenever the force constants change, so stale `sessionStorage` positions are not reused.
11. **Uncommitted work** — Task 7 (palette + shutter) and Task 8 (force layout, hidden edges, search, recruiter mode) are working-tree changes on top of commit `691541f` (Tasks 1–6); nothing has been committed or pushed since.
12. **Owner gate is client-side only** — the SHA-256 digest ships in the bundle and the unlock lives in `sessionStorage`. It keeps the editor away from visitors; it is not authentication. Rotate `VITE_OWNER_PASS_HASH` before publishing (the local dev passphrase is only in the owner's `.env`; it is not in the bundle, and the hint no longer leaks it), and put any real capability behind a server check (`docs/LLM-INGESTION.md`). `.env` values are inlined at build time, so rotate + rebuild, and there is no server to revoke an old build's hash.
13. **LLM ingest is unverified against a live model** — no `OPENAI_API_KEY` was available here, so the model leg was exercised with a transport returning crafted JSON (and the dev route with curl). Everything after the HTTP boundary — parsing, validation, staging, apply, graph rebuild — is tested end-to-end. Certifications can only be added by a draft; editing an existing one is reported as an error because the store has no certification-update mutator. There is no retry, streaming, cost estimate or per-day cap on the dev route yet (production checklist in docs/LLM-INGESTION.md).
14. **Ingestion limits** — scanned/image-only PDFs produce no text and are rejected with “no extractable text (scanned image?)”; there is no OCR. Caps are 8 MB per upload and 60,000 chars of normalized text, and the PDF parser is the 1.3 MB worker + 558 kB chunk that only downloads when a PDF is actually opened. The captured source lives in drawer state only, so closing the drawer drops it (the model step will need to lift it into a small store).
15. **Studio limits** — skills and courses can be added but not renamed or deleted (the store has no such mutator, and deleting one would need wiring cleanup); certifications can be added and deleted but not edited in place; every checkbox list renders all options (no virtualisation), which is fine at 55 skills but would want windowing at a few hundred. The drawer has no focus trap, so `Tab` can reach the tab shell behind it.

---

## 11. Constants quick reference

| Thing | Value |
|---|---|
| Tabs | 6 (`TAB_COUNT`), slugs `intro/network/experience/projects/certifications/contact` |
| Nodes / edges | 86 nodes (55 + 22 + 3 + 6) · 67 edges · 22,512 wire vertices |
| Force layout | `REPULSION 0.8` · `SPRING 0.08` · rest `2.5` · `GRAVITY 0.115` · `SHELL_BIAS 0.28` · `MAX_STEP 0.55` · 300 iters · local 140 · seed `mulberry32(hash(signature) ^ 0x9e3779b9)` |
| Output separation | 3D `4.2` · XY `3.4` · all-node `0.7` · target radii roles `8.0`, projects `9.2`, core `5.6 − hub·0.55` (min 1.8) |
| Layout cache | `ahzam_force_layout_v3:<signature>` in memory + `sessionStorage` (ring of 3) |
| Kind colours | skills bone `#e9e2d3` · coursework amber `#d9a15b` · roles oxide `#a4492f` · projects verdigris `#5f8f84` |
| Node radii | skills .105 · coursework .11 · heads .26 (× hub factor ≤ 1.75) |
| Camera Z per tab | 26 / 20.5 / 32 / 34 / 32 / 28 |
| Narrow viewport pull-back | `zScale = max(1, 1.15 / aspect)` |
| `tabDim` per tab | 0.25 / 0 / 0.32 / 0.32 / 1 / 0.5 |
| Camera damping | `1 − 0.0015^delta` |
| Parallax | 1.5 × (1 − 0.85·focusBlend) |
| Orbit trigger | pointer drag > 6 px on canvas, tab 1 |
| Orbit swell | 2.1× on column 0 + output heads while dragging |
| Focus | experiences blend 1 dist 5.0 · projects blend 0.55 dist 9.5 · gsap 1.4 s `power3.inOut` |
| Node light | core opacity rest .95 · lit 1 · unlit .1 · brightness rest 1.05 (suns 1.5) / lit 2.55 / unlit 0.14 · halo rest .3 (suns .5) / hover .55 / lit .8 / unlit .02 · corona suns .26 pulse / unlit .04 |
| Wires | hidden by default · ambient comet on 10% of edges at speed .085 · lit `vColor·2.45` + comet speed .55 · depth delay .26 · 14 segments × 4 sides · additive |
| Search | bottom-centre field · max 8 suggestions · `outputsDependingOn` + `unionTraversal` · Enter/↑/↓ cycle · Esc clears |
| Recruiter mode | `matchJobDescription(text, state)` · alias table + mention count · ranked `Fit: <title> <n>/<m> skills matched` · pure client-side |
| Dust | 260 (`high`/`mid`) · 104 (`low`) |
| Quality tiers | `high` dpr ≤ 1.75 + shadows + DOF + CA · `mid` dpr ≤ 1.25, no shadows/DOF · `low` dpr 1, also no CA, dust 104 · 3 s warm-up, 60-frame avg, down-step > 22 ms, never up · initial `low` on coarse/touch with `hardwareConcurrency ≤ 4` |
| Boot | `BOOT_MS` 2200 · session key `ahzam_boot_seen` · skipped by key/pointer/wheel, deep link (except `#intro`), reduced motion |
| Particle portrait | 30,000 points · canvas 2.2× slot · hover scatter 0.55 · tab-away 1 · spring K 120 / D 13 · offscreen sample 256 px |
| Bulb | y 11.5 · `sin(t·0.45)·6.5` X · `cos(t·0.31)·4.5+1` Z · angle .66 · penumbra .62 · intensity 340 · decay 1.3 · shadow 1024² |
| Moody multiplier (tab 1) | 0.42 |
| Floor | 90 × 60 at y −11.5 |
| Bloom | .55 blurred (threshold .6) · .8 sharp/focused (threshold .55) |
| DOF | blurred .008/.12/6 · focused .024/.05/5.5 |
| Torch | BEAM 330 px · CLEAR 58 % · mask to 96 % · dark layer .955 · halo .86·BEAM · sweep 1500 ms · lerp .16 · per-card radius `BEAM·0.92` |
| Magnet | 140 px · 0.32 pull · card tilt ±7° Y / ±6° X |
| Network rotation | 0.05 (intro) · 0.065 rad/s (others) · eases to 0 on tab 1 |
| Wheel | one step per 680 ms, ignores `|deltaY| < 4` and `[data-scroll]` |
| Profile image | `/profile.webp`, 14.8 KB |

---

## 12. Run and controls

```bash
cd "/c/Users/A-ONE LAPTOP/Downloads/ML LAB/.freebuff"
npm install          # only if node_modules is missing
npm run dev          # http://localhost:5173 (bumps if taken)
npm run build        # tsc -b && vite build  → dist/
```

**Controls:** `↑ / ↓` keys, the glass arrow buttons (bottom centre), or one wheel notch per step · `#slug` deep links · **tab 02**: drag to orbit 360°, hover a node to reveal its wires, click an **oxide** head for the full fly-in, click a **verdigris** head for the half-zoom highlight you can orbit around, `Esc` releases, or use the head index on the right; type in the bottom-centre search field to light dependent heads (Enter cycles, Esc clears); the **recruiter mode** button opens the job-description matcher · **tab 03**: hover tiles to light the graph, click for the case study · **tab 04**: move (or drag) the torch across the shelves · **tab 05**: magnetic icons and resume buttons.

---

## 13. Notes for the next agent (guard rails)

**Do not** reintroduce a nav bar, free scrolling, bright neon accents, a network on the certifications tab, or a restyled Contact heading. **Do** keep the `pointer-events-none` wrapper contract (§3.1, §7.4), the `controls.target` sync in `CameraRig` (§7.5), the force layout + output minimum-separation pass (§3.9, §7.3), the project head's half-zoom + free orbit (§8.6), the store-driven content (§5), the `prefers-reduced-motion` flag in `sceneStore` (§3.23), and the Task 6 invariants: adaptive quality only steps down, comet wires do no per-frame buffer uploads, boot runs once per session and is skippable, and the portrait keeps its `<img>` fallback. Task 8 invariants: edges stay hidden unless lit or under an ambient comet, search and recruiter mode share `graphHighlight` and clear it on tab change, recruiter matching stays client-side, and the layout cache version is bumped whenever force constants change.

Before changing anything visual, read the file you are about to touch — several files carry comments explaining *why* a value is what it is, and a few constants (bulb intensity, `BEAM`/`CLEAR`, `focusBlend`) were chosen against the current composition and will need re-tuning if the framing changes.

**Content edits go through the store, not through literals in a component.** If you add a field to `PortfolioState`, extend `sanitizePortfolio()` in the same change (otherwise stored data silently loses it) and bump `STATE_VERSION` + the `ahzam_portfolio_state_v1` key only when a migration is actually needed; a version mismatch throws the whole blob away and reseeds. Keep `resumes.ts` exporting what it exports today — some call sites are not yet on `usePortfolioData()`.
