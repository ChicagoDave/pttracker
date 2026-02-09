# Poker Tracker - Change Plan

## Overview

Four major changes to how the poker tracker records, categorizes, and displays session data.

---

## 1. Online Transactions: Deposit & Withdrawal Only

### Current Behavior
Online data is imported via CSV (Global Poker format) and stored in a `transactions` table with types like Purchase (Credit Card), Redemption, game results, etc. The system attempts to derive profit from these mixed transaction types.

### Change
Remove CSV import entirely. Online transactions are **manually entered** with **two types only**:
- **Deposit** - money put into an online account
- **Withdrawal** - money taken out of an online account

Profit for online play is calculated as: `total withdrawals - total deposits`.

### What This Affects
- **Database**: `transactions` table schema simplified — `type` column constrained to `deposit` / `withdrawal`. The `accounts` table can be removed or repurposed.
- **Remove import system**: Delete `src/services/csvParser.ts`, `src/routes/import.ts`, and `public/import.html`
- **Manual Entry**: Add a simple form to record online deposits/withdrawals directly (date, type, amount)
- **Totals** (`db.ts: getTotals()`): Online total = `SUM(withdrawals) - SUM(deposits)`
- **Sessions table display**: Online entries show as deposit/withdrawal rows

---

## 2. Separate Tracking: Tournament, Cash, Online

### Current Behavior
Sessions have a `game_type` field (`cash` | `tournament`). Online data lives in a separate `transactions` table. The UI filters by Live / Online / All, but does not distinguish cash from tournament in filtering or charting.

### Change
Three distinct categories tracked and displayed independently:
- **Cash** - live cash game sessions
- **Tournament** - live tournament sessions
- **Online** - deposit/withdrawal records (per change #1)

### What This Affects

#### Stats & Totals
- Top bar shows **four P&L values**: Cash, Tournament, Online, All
- Stats cards (sessions count, win rate, hourly rate) filter per category
- Summary section breaks down by category

#### Sessions Table
- Filter tabs: **All | Cash | Tournament | Online**
- Running total calculated per active filter

#### Graph/Chart
- **Filter selector** on chart: Cash / Tournament / Online / All
- Each filter shows only that category's data in the cumulative line and period bars
- "All" overlays combined data
- Consider color-coding per category (e.g., cash=teal, tournament=purple, online=orange)

#### Database
- No schema change needed for cash vs tournament (already in `game_type`)
- Online data uses the simplified transactions model from change #1
- Progress/chart queries need a `category` parameter

#### API Endpoints
- `GET /api/sessions/stats` — accept `?category=cash|tournament|online|all`
- `GET /api/sessions/progress` — accept `?category=` filter
- `GET /api/sessions/totals` — return per-category breakdown

---

## 3. Monthly Totals

### Current Behavior
The app shows overall totals and weekly groupings in the chart. There is no monthly summary view.

### Change
Add a **monthly totals view** that shows profit/loss broken down by month.

### What This Affects

#### New UI Section
- A "Monthly Totals" tab or section on the main page
- Table format:

  | Month     | Cash   | Tournament | Online | Total  |
  |-----------|--------|------------|--------|--------|
  | Jan 2026  | +$500  | -$120      | +$200  | +$580  |
  | Feb 2026  | +$300  | +$80       | -$50   | +$330  |
  | **YTD**   | **+$800** | **-$40** | **+$150** | **+$910** |

- Color-coded positive/negative values

#### Database
- New query: `getMonthlyTotals(year, category?)` — groups sessions by `strftime('%Y-%m', date)` and sums profit per category
- Handles both sessions (cash/tournament) and transactions (online)

#### Chart Integration
- Add a "monthly" grouping option to the existing chart (alongside weekly)
- Bar chart shows monthly profit; line shows cumulative

---

## 4. Yearly History with Combined View

### Current Behavior
All sessions are stored together with no year separation. Stats and charts cover the entire history.

### Change
Each year's data is treated as a **separate history** but can be viewed combined.

### What This Affects

#### Year Selector
- Dropdown or tab bar: `2024 | 2025 | 2026 | All Time`
- Defaults to current year
- "All Time" shows aggregated data across all years

#### Per-Year Isolation
- When a specific year is selected:
  - Stats (sessions, win rate, hourly rate) scoped to that year
  - Chart shows only that year's data
  - Monthly totals show only that year's months
  - Sessions table filtered to that year
  - Running total starts from zero for that year

#### All Time View
- When "All Time" is selected:
  - Stats aggregate across all years
  - Chart shows full history
  - Monthly totals show all months across years
  - A **yearly summary row** appears at the top:

    | Year    | Cash     | Tournament | Online  | Total    |
    |---------|----------|------------|---------|----------|
    | 2024    | +$2,400  | +$600      | +$300   | +$3,300  |
    | 2025    | +$3,100  | -$200      | +$800   | +$3,700  |
    | 2026    | +$800    | -$40       | +$150   | +$910    |
    | **All** | **+$6,300** | **+$360** | **+$1,250** | **+$7,910** |

#### Database
- All queries accept an optional `year` parameter
- `getAvailableYears()` — returns distinct years from sessions/transactions
- Filter applied as `WHERE strftime('%Y', date) = ?` or omitted for All Time

#### API Endpoints
- All data endpoints accept `?year=2026` or `?year=all` parameter
- `GET /api/sessions/years` — returns list of available years

---

## Implementation Order

1. **Remove import system** — delete CSV parser, import route, and import page
2. **Online deposit/withdrawal model** — simplified transactions with manual entry form
3. **Category separation (cash/tournament/online)** — restructure queries and API
4. **Year filtering** — scope all data by year
5. **Monthly totals** — builds on category + year filtering
6. **UI updates** — filters, selectors, chart controls, monthly table

Each step should include updating both backend (db queries, API routes) and frontend (UI, chart, filters) before moving to the next.
