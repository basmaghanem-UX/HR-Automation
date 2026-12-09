# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**Flowlane** — a Kanban project-management web app built with Vite (plain JS, no framework; the only runtime package is `@supabase/supabase-js`). It was converted from the original single-file `kanban.html`, which is kept untouched as a legacy reference: **edit `index.html` / `src/` instead**. No tests. Git remote: `origin` = github.com/basmaghanem-UX/HR-Automation (public, branch `main`). The only external runtime dependency is Google Fonts (Inter, Sora).

```powershell
npm install
```

```powershell
npm run dev
```

Dev server on http://localhost:5173 (also defined as `flowlane-dev` in `.claude/launch.json` for the preview browser). `npm run build` outputs the static site to `dist/`; `npm run preview` serves that build.

Files: `index.html` (markup + head), `src/styles.css`, `src/cloud.js` (Supabase client + auth/workspace calls), `src/main.js` (loaded as an ES module, so strict mode and no globals: wire events in JS, never with inline `onclick=` attributes), `public/manifest.webmanifest` + `public/icon.svg` (installable web app).

## Code layout

Both `src/styles.css` and `src/main.js` keep the original numbered banner-comment sections; navigate by them (`grep -n "^   [0-9]*\. "`):

- **CSS**: 1 Design tokens (CSS custom properties; dark theme overrides under `html[data-theme="dark"]`) → 2 Base → 3 App shell → 4 Header → 5 Pages → 6 Kanban board → 7 Modals/menus/toasts → 8 Responsive (breakpoint 860px, mirrored in JS by `NARROW`) → 9 Cloud sync UI.
- **Markup**: sidebar + two pages (`#page-home` dashboard, `#page-board`), and overlays `#taskOverlay`, `#archiveOverlay`, `#authOverlay` (sign-in), `#kbdOverlay`.
- **JS** (`src/main.js`): 1 Constants → 2 Storage → 3 State/seed → 4 Utilities → 5 Persistence+undo → 6 Toasts → 7 Filter/sort → 8 Rendering → 9 Floating menu → 10 Task modal → 11 Task actions → 12 Column actions → 13 Drag & drop → 14 Overlays → 15 Import/export → 16 Event wiring → 17 Keyboard shortcuts → 18 Normalise → 19 Cloud sync + init.

## Architecture

**State model.** One global `state` object: `{ activeBoardId, theme, me, boards: [{ id, name, columns[], tasks[], activity[] }] }`. Tasks are a flat array per board linked to columns by `colId`; array order *is* the manual sort order within a column. `ui` holds transient view state (current page, search and filter values, sort) and is not persisted. Helpers `board()`, `task(id)`, `column(id)` resolve against the active board; `uid(prefix)` makes ids.

**Mutation pattern — follow it for every new action:**
1. `pushUndo()` — snapshots the whole `state` as JSON (stack capped at 30).
2. Mutate `state` directly; set `t.updatedAt = Date.now()` on tasks.
3. `commit('verb <b>' + esc(title) + '</b>')` — logs to the board's activity feed (HTML string, capped at 40), debounces a save (250 ms), and calls `renderAll()`.
Optionally `toast(msg, 'Undo', undo)`.

**Rendering** is full re-render via `innerHTML` template strings (`renderAll` → `renderChrome`, `renderDashboard`, `renderBoard`). Always pass user text through `esc()` when building HTML. Board events (clicks, drag, inline-title edit) are delegated on the `#board` element, so they survive re-renders; do not bind listeners to individual cards.

**Persistence** (`Store`): tries `window.storage` (Claude artifact storage API) → `localStorage` → in-memory, under key `flowlane:v1`. On load, `normalise()` fills missing fields on old/partial data and falls back to `seed()` (demo board) if nothing is stored. When adding a task/board field, add its default in **both** `seed()`'s `mk()` and `normalise()` (cloud data goes through `normalise()` too).

**Cloud sync (Supabase project "Basma UX", ref `yaygwzzqxgexvzdqjqrv`).** Optional: signed out, the app is local-only exactly as before. Email + password auth (`#btnAccount` in the sidebar).

*Schema* (all in `public`, RLS on every table: one "Owner has full access" policy on `owner_id`/`user_id = auth.uid()`; `anon` has no grants): `user_settings` (theme, `me`, active board) · `boards` · `columns` · `tasks` · `checklist_items` · `comments` · `attachments` (metadata only, files are not uploaded) · `activity`. App ids are **not** globally unique (task duplication copies comment/attachment ids; import keeps column/task ids), so primary keys are composite and scoped to the parent: `(owner_id, id)` for boards, `(owner_id, board_id, id)` for columns/tasks/activity, `(owner_id, board_id, task_id, id)` for task children; composite FKs cascade from boards down. Every list carries a `position` column holding the array order (task `position` = manual order). Members, labels and priorities stay app constants, stored as plain text ids.

*Sync*: the app never touches tables directly; it calls two `security invoker` functions from `src/cloud.js` via `supabase.rpc`: `load_workspace()` returns the app's `state` shape (or null), `save_workspace(payload)` replaces all the caller's rows in one transaction (delete boards → cascade → re-insert). If you add a field to the state, update the table, **both** functions, and `normalise()`. When signed in, `save()` also calls `queueCloudSave()` (800 ms debounce); on sign-in `pullCloud()` replaces local state with the cloud copy, or uploads local state if the user has nothing saved yet. Whole-workspace saves are fine at Kanban scale but rewrite every row each time. Last write wins: no merge between devices. Config comes from `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local` (gitignored; template in `.env.example`); if missing, `supabase` is `null` and the account button stays hidden. Don't `await` Supabase calls inside the `onAuthChange` callback (it deadlocks); defer with `setTimeout`. Schema changes go through Supabase migrations (the `apply_migration` tool), not ad-hoc SQL.

**Derived "done" status.** There is no status field: `kindOf(column)` classifies a column as todo/progress/done by its title (regex on words like "done", "progress", "backlog"), falling back to position (first = todo, last = done). `isDone`, overdue highlighting (`dueState`) and dashboard stats all depend on this.

**Fixed data**: `LABELS`, `MEMBERS` (5 hard-coded people; `state.me` is the current user id) and `PRIORITIES` are constants, not user-editable.

**Import/export** uses JSON `{ type:'flowlane-board', version:1, board }`; import adds a new board with a fresh id.

**Keyboard shortcuts** (section 17): `n` new task, `c` new column, `d` theme, `1`/`2` pages, `/` search, `?` help, Ctrl/Cmd+Z undo, Ctrl/Cmd+Enter saves the task modal, Esc closes. Keep the `#kbdOverlay` help list in sync when changing these.
