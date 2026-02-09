# Work Summary - Feb 9, 2026

## Overview

Major overhaul of the Poker Tracker application to unify the data model, remove CSV imports, add category separation, year filtering, monthly totals, and per-session charting.

## Changes Made

### Phase 1: Removed CSV Import System

**Files deleted:**
- `src/services/csvParser.ts`
- `src/routes/import.ts`
- `src/database/migrate-csv-import.ts`
- `src/database/safe-update-for-csv.ts`
- `src/database/view-imported-data.ts`
- `src/database/clean-imported-data.ts`
- `src/database/connection.ts`
- `public/import.html`

**Files edited:**
- `src/server.ts` — Removed import route and /import page
- `public/index.html` — Removed Import CSV nav link
- `public/js/app.js` — Removed all import-related methods (loadImportedAccounts, updateImportedAccountsTabs, etc.)
- `public/js/api.js` — Removed includeImports parameter
- `package.json` — Removed multer, csv-parse, @types/multer dependencies

### Phase 2: Online Deposit/Withdrawal Model

**Data model:**
- Added `sub_type` column to sessions table (`'deposit'` | `'withdrawal'`)
- Extended `game_type` CHECK constraint to include `'online'` (required table recreation migration since SQLite can't ALTER CHECK constraints)
- Online transactions stored in sessions table with `game_type='online'`, `buy_in=0`, profit = +amount (withdrawal) or -amount (deposit)

**Backend (`src/database/db.ts`):**
- `initDatabase()` — Refactored into `migrateCheckConstraint()` (recreates table with updated CHECK constraint in a transaction), `migrateColumns()` (adds missing columns), and `migrateOnlineTransactions()` (migrates old transactions table data)
- `createSession()` — Fixed `cashOut || null` bug where `0` was stored as NULL (now uses explicit null checks)
- All queries updated to include `sub_type as subType`

**Backend (`src/routes/sessions.ts`):**
- Added `POST /api/sessions/online` endpoint

**Frontend:**
- Added "Online Deposit/Withdrawal" button and modal with type toggle (deposit/withdrawal), amount, date, notes
- Added `openOnlineTransactionModal()` and `saveOnlineTransaction()` methods
- Added `createOnlineTransaction()` API method

### Phase 3: Category Separation (Cash / Tournament / Online)

**Backend:**
- All query functions accept optional `category` and `year` parameters
- `getAllSessions(category?, year?)`, `getSessionStats(category?, year?)`, `getTotals(year?)`, `getWeeklyProgressData(period, category, year?)`
- `getTotals()` returns `{ all, cash, tournament, online }` via single CASE WHEN query

**Frontend:**
- Totals bar: 4 columns (Total / Cash / Tourn / Online) with responsive 2x2 grid on mobile
- Chart filter buttons: All / Cash / Tourn / Online
- P&L tab filter buttons: All / Cash / Tournament / Online
- Session table rows show deposit/withdrawal badges for online entries
- All API methods updated with category/year parameters

### Phase 4: Year Filtering

**Backend:**
- `GET /api/sessions/available-years` endpoint
- All endpoints accept `?year=` parameter

**Frontend:**
- Year selector bar with "All Time" + per-year buttons (dynamically populated)
- `loadAvailableYears()`, `renderYearSelector()`, `onYearChanged()` methods
- All data loading scoped by selected year

### Phase 5: Monthly Totals

**Backend (`src/database/db.ts`):**
- `getMonthlyTotals(year?)` — Per-month breakdown with cash/tournament/online P&L and session counts
- `getYearlySummary()` — Per-year summary with same breakdown

**Backend (`src/routes/sessions.ts`):**
- `GET /api/sessions/monthly-totals?year=`
- `GET /api/sessions/yearly-summary`

**Frontend:**
- "Monthly Totals" tab with two-row header: category groups (Cash, Tournament, Online, Total) each with P&L and # sub-columns
- Yearly summary table (shown only in All Time mode)
- `loadMonthlyTotals()`, `renderMonthlyTotals()`, `renderYearlySummary()` methods

### Phase 6: Chart Overhaul

- Replaced weekly-aggregated bar+line chart with per-session cumulative P&L line
- Each data point = one session, line goes up on wins and down on losses
- Points colored green (win) / red (loss)
- Tooltip shows session profit and running total
- Default period changed from 1M to All
- Chart uses already-loaded session data (no extra API call)

## Bug Fixes

- **CHECK constraint migration**: SQLite can't ALTER CHECK constraints, so added a migration that recreates the sessions table within a transaction to add 'online' to the allowed game_type values
- **`cashOut || null` in createSession**: JavaScript `0 || null` evaluates to `null`, causing busted sessions (cash out = $0) to store NULL. Fixed with explicit null checks.
- **Column name mismatch**: `getMonthlyTotals` and `getYearlySummary` SQL returned `cashProfit`/`tournamentProfit` but frontend expected `cash`/`tournament`. Fixed SQL aliases.
- **Missing session counts**: Added per-category session counts to monthly and yearly queries

## Architecture

All data now lives in the single `sessions` table:
- `game_type`: 'cash' | 'tournament' | 'online'
- `sub_type`: 'deposit' | 'withdrawal' (online only)
- No more UNION ALL queries, no separate transactions/accounts tables
- All filtering via simple `WHERE game_type = ?` and `strftime('%Y', date) = ?`

## Files Modified

| File | Changes |
|------|---------|
| `src/database/db.ts` | Full rewrite — unified queries, migrations, new endpoints |
| `src/routes/sessions.ts` | Full rewrite — category/year params, online/monthly/yearly endpoints |
| `src/models/Session.ts` | Extended types for online, added CreateOnlineTransactionRequest |
| `src/server.ts` | Removed import route |
| `public/index.html` | 4-col totals, year selector, new tabs/modals/filters |
| `public/js/app.js` | New methods for online/year/monthly, per-session chart |
| `public/js/api.js` | Category/year params, new API methods |
| `public/css/styles.css` | Mobile totals grid, monthly table styling |
| `package.json` | Removed unused dependencies |

## Version

Bumped from 1.1.0 to 2.0.0

---

## Server Deployment Session (Same Day)

### Port Fix
- `dist/server.js` had stale default port `3000` while Apache proxy expects `3721`
- Fixed `src/server.ts` to default to port `3721` (`process.env.PORT || 3721`)
- Root cause: previous deploys via WinSCP had the fix on the server but it was never committed to the repo

### Deployment Issues
- Repo is at `/home/dave/repos/pttracker`, deploy target is `/home/dave/pokertracker`
- Server had `cp` aliased to `cp -i` (interactive), causing deploys to silently fail when not piped through `yes` — must use `/bin/cp -rf` to force overwrite
- Copy-based deploys don't remove deleted files — stale `import.html` and import-related dist files remained on server after v2.0.0 removed the import feature; cleaned up manually

### Branch Consolidation
- Laptop pushed v2.0.0 to `origin/master`, server repo tracked `origin/main`
- Merged `origin/master` into local `main`, committed port fix, pushed to `origin/main`
- Both branches now have all changes; `master` branch on GitHub can be deleted

### Mobile UX Assessment
- Wrote `docs/work/mobile-ux-assessment.md` analyzing all mobile usability issues
- Key findings: sessions table unusable on mobile (9 columns), chart controls overflow, live session modal not optimized, form fields too narrow, PWA files missing
- User-directed simplifications:
  - Rename "Current Session" tab → "Summary"
  - Remove "New Cash Game" / "New Tournament" buttons and live session tracking entirely (user only adds completed results after playing)
  - Promote "Add Completed Session" as the primary action

### Mobile UX Implementation
Implemented all P0-P2 items from the mobile assessment:

**P0 — UX Simplification:**
- Renamed "Current Session" tab → "Summary"
- Removed: New Session Modal, Live Session Tracker Modal, Cash Out Modal, New Cash/Tournament buttons, Active Sessions section/stat card
- Promoted "Add Completed Session" to primary `btn-success btn-lg`, "Online Deposit/Withdrawal" to secondary `btn-lg`
- Removed all live session JS (timer, hand notes, minimize, export, ~460 lines)
- Removed dead API methods (createSession, cashOutSession, addHandNote, getHandNotes, deleteHandNote)

**P0 — Sessions Table → Mobile Cards:**
- Desktop table hidden on mobile (`d-none d-md-block`), mobile card list shown (`d-md-none`)
- Each card shows: type badge, date, location/game, profit (color-coded), running total, edit/delete buttons

**P0 — Chart Controls Overflow:**
- Restructured chart header: title + controls now use `flex-column` on mobile, `flex-row` on desktop
- Filter and period button groups wrap cleanly via `flex-wrap`

**P1 — Form Fields Full-Width on Mobile:**
- All `col-6` form fields in Completed Session and Edit Session modals changed to `col-12 col-sm-6`
- Added `mb-2 mb-sm-0` spacing between stacked fields

**P1 — Monthly/Yearly Tables → Mobile Cards:**
- Desktop tables hidden on mobile, replaced with card layout showing month/year label, total P/L, category breakdown
- Both monthly and yearly views render mobile cards

**P1 — P&L Summary Stats Responsive:**
- Switched to 2x2 grid on mobile (`col-6 col-md-3`), compact labels

**P2 — Modal Fullscreen on Mobile:**
- Added `modal-fullscreen-sm-down` to Completed Session, Edit Session, and Online Transaction modals

**P2 — Filter Button Wrapping:**
- P&L filter buttons switched from `btn-group` to `d-flex flex-wrap gap-1`

**P2 — Toast Position:**
- Toasts now appear at bottom-center on mobile, top-right on desktop

**P2 — Footer Compact:**
- Reduced footer margin/padding on mobile (`mt-3 mt-md-5 pt-2 pt-md-3`)

**P2 — CSS Polish:**
- Compact stat cards and nav tabs on mobile
- Added mobile card styles for sessions and monthly/yearly views
- Removed all live session CSS (~90 lines: hand notes, minimized button, timer)

**Files modified:** `index.html`, `app.js`, `api.js`, `styles.css`
**Lines removed:** ~680 (HTML modals, live session JS, dead API methods, live session CSS)

### Online Transactions vs Sessions Differentiation

Online deposits/withdrawals are money movement, not poker sessions. Updated backend and frontend to treat them separately:

**Backend (`src/database/db.ts`):**
- `getSessionStats()`: Excludes `game_type = 'online'` from session count, win rate, and hourly rate when viewing all categories
- `getMonthlyTotals()` / `getYearlySummary()`: `totalSessions` now counts only cash + tournament; online count returned as `onlineTransactions`

**Frontend:**
- P&L summary stats (sessions, avg session, total hours) exclude online transactions from counts
- Desktop monthly/yearly tables: Online column header shows "Txns" instead of "#"
- Mobile month cards: Show "X sessions, Y txn" with distinct labels
