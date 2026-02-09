# Mobile UX Assessment — Poker Tracker v2.0.0

**Date:** 2026-02-09
**Context:** App is used primarily on phone to record completed session results after playing.

---

## UX Simplification (User-Directed)

### Rename "Current Session" tab to "Summary"
The first tab is a dashboard/summary view, not a "current session" screen. Rename to **Summary**.

### Remove "New Cash Game" and "New Tournament" buttons
The user does not use live session tracking — sessions are always added after the fact via "Add Completed Session." Remove:
- **"New Cash Game"** button (`#newCashBtn`)
- **"New Tournament"** button (`#newTournamentBtn`)
- The associated **New Session Modal** (`#newSessionModal`)
- The **Live Session Tracker Modal** (`#liveSessionModal`) and all live session JS (timer, hand notes, minimize, etc.)
- **Active Sessions section** (`#activeSessions-container`) — no longer needed

This significantly simplifies the Current Session (Summary) tab. The primary actions become:
- **Add Completed Session** (the main workflow)
- **Online Deposit / Withdrawal**

These should be promoted to more prominent placement now that the large "New Cash/Tournament" buttons are gone.

---

## What Works Well

- **Viewport meta tag** is set correctly (`width=device-width, initial-scale=1.0`)
- **Bootstrap 5 grid** provides basic responsive layout
- **Touch target sizing** — `@media (pointer: coarse)` rule sets 44px min-height on buttons (good)
- **Totals bar** wraps to 2x2 grid on mobile via CSS
- **Stat cards** use `col-6 col-md-3` — 2-across on mobile, 4-across on desktop
- **Sticky navbar** stays accessible while scrolling
- **Modals are centered** via `modal-dialog-centered`

---

## Critical Issues (High Impact)

### 1. Sessions Table Is Unusable on Mobile
**File:** `index.html:242-260`

The Profit & Loss tab renders a 9-column table (Date, Location, Type, Buy-in, Cash Out, P/L, Running Total, Duration, Actions). Even with `table-responsive`, this requires extensive horizontal scrolling. Users can't see P/L and actions at the same time.

**Recommendation:** Replace the table with a card/list layout on mobile. Each session becomes a tappable card showing key info (date, type badge, P/L) with details on tap/expand. Keep the table for desktop only using a breakpoint toggle.

### 2. Monthly/Yearly Tables Overflow
**File:** `index.html:275-335`

Both monthly and yearly summary tables have 9 columns with multi-row headers. On a phone these are unreadable even with horizontal scroll.

**Recommendation:** On mobile, simplify to a stacked card layout per month showing Total P/L prominently, with Cash/Tourn/Online as secondary details. Or use a collapsible accordion — tap a month to expand and see the category breakdown.

### 3. Chart Header Controls Overflow
**File:** `index.html:81-116`

The Progress Chart card header contains the chart title plus two button groups (4 category filters + 5 period filters) in a flex row. On a ~375px screen, these wrap and overlap.

**Recommendation:** Move filter controls below the chart title. Stack the two button groups vertically on mobile, or place them below the chart. Both groups should be full-width on small screens.

### 4. Live Session Modal Not Mobile-Optimized
**File:** `index.html:489-604`

This is the most-used screen during a live poker session. Issues:
- Uses `modal-lg` which still shows margins on phone — wastes screen space
- Hand note form has 3 fields in a row (`col-md-4`) — they stack on mobile but feel disconnected
- The hand notes list has a fixed `max-height: 300px` which may be too small or too large depending on device
- Session info cards use `col-md-6` — stack fine but take up a lot of vertical space before you reach the note form

**Recommendation:**
- Use `modal-fullscreen-sm-down` to make it fullscreen on phones
- Prioritize the "Add Hand Note" form at the top since that's the primary action
- Collapse session info into a slim summary bar (not two cards)
- Make the hand notes list fill remaining viewport height

---

## Moderate Issues

### 5. Modals With Side-by-Side Fields Are Cramped
**Files:** Completed Session modal (`index.html:413-466`), Edit Session modal (`618-670`)

Multiple `col-6` form fields (Game Type / Location, Game / Blinds, Buy-in / Cash Out, Start / End DateTime) render at 50% width on ALL screen sizes. On a phone, each field gets ~160px — datetime inputs are particularly cramped and hard to interact with.

**Recommendation:** Use `col-12 col-sm-6` so fields go full-width on phones and side-by-side on tablets/desktop.

### 6. Filter Buttons Don't Wrap Gracefully
**File:** `index.html:192-204`

The transaction filter `.btn-group` doesn't wrap — on narrow screens the "Tournament" button text may truncate or the group may overflow its container.

**Recommendation:** Use a segmented control pattern that wraps, or abbreviate labels on mobile (All / Cash / Tourn / Online — "Tourn" is already short, but ensure the group uses `flex-wrap` or switches to a dropdown on very small screens).

### 7. Action Buttons in Table Rows Are Tiny
**File:** `app.js:860-865`

Edit and Delete buttons in the sessions table are `btn-sm` and sit side by side — hard to tap accurately on a touchscreen, especially when scrolling a table.

**Recommendation:** If keeping the table, use a swipe-to-reveal pattern or a single "..." menu button that opens an action sheet. If switching to cards, put actions behind a tap-to-expand or long-press.

### 8. No Fullscreen Modal on Mobile
**File:** `styles.css:195-197`

Current CSS sets `modal-dialog { margin: 10px }` on mobile. This still shows the backdrop/overlay edges which wastes space. For data-entry-heavy modals (new session, completed session, edit), fullscreen feels more native on a phone.

**Recommendation:** Add `modal-fullscreen-sm-down` class to key modals, or add CSS to make modals fullscreen below 576px.

---

## Minor Issues & Polish

### 9. PWA Files Are Missing
**File:** `index.html:9, 1596-1605`

The HTML references `manifest.json` and registers `sw.js`, but neither file exists. This means:
- No "Add to Home Screen" prompt
- No offline capability
- No splash screen or app icon

**Recommendation:** Create a proper `manifest.json` with app name, icons, theme color, and `display: standalone`. Add a basic service worker for offline caching of static assets. This is especially important for a poker table app where connectivity can be spotty in casinos.

### 10. No Pull-to-Refresh
Common mobile interaction pattern. Users expect to swipe down to refresh data.

**Recommendation:** Implement pull-to-refresh on the main content area, or at minimum add a visible refresh button on the Current Session tab (one already exists on the History tab).

### 11. Version Footer Wastes Vertical Space
**File:** `index.html:339-345`

The `mt-5 pt-3 border-top` footer with version info pushes content down and adds unnecessary scroll distance on mobile.

**Recommendation:** Move version info to a settings/about section, or make it much more compact (no top margin/padding on mobile).

### 12. Toast Notifications Position
**File:** `api.js:202, 226`

Toasts appear `top-0 end-0` (top-right). On mobile, this can overlap with the sticky navbar and may be hard to dismiss.

**Recommendation:** Position toasts at the bottom of the screen on mobile (`bottom-0 start-50 translate-middle-x`), or use a snackbar-style pattern.

### 13. No Haptic/Visual Feedback on Key Actions
When starting a session or cashing out, the only feedback is a small toast. On mobile, these high-stakes actions should feel more intentional.

**Recommendation:** Add a brief success animation or screen transition after key actions (session start, cash out).

---

## Suggested Priority Order

| Priority | Issue | Effort | Impact |
|----------|-------|--------|--------|
| P0 | Remove live session features, rename tab to Summary | Medium | High — simplification |
| P0 | Sessions table → card layout on mobile | Medium | High — currently unusable |
| P0 | Chart controls overflow | Low | High — broken layout |
| P1 | Form fields full-width on mobile | Low | Medium — usability |
| P1 | Monthly/yearly tables → mobile layout | Medium | Medium — unreadable |
| P1 | Promote "Add Completed Session" as primary action | Low | Medium — workflow |
| P2 | Modal fullscreen on mobile | Low | Medium — polish |
| P2 | PWA manifest + service worker | Low-Med | Medium — installability |
| P2 | Filter button wrapping | Low | Low-Med |
| P3 | Toast position | Low | Low |
| P3 | Pull-to-refresh | Low | Low |
| P3 | Footer cleanup | Low | Low |

---

## Implementation Notes

- All changes are CSS + HTML only (no backend changes needed)
- Bootstrap 5 already provides `modal-fullscreen-sm-down`, `d-none d-md-block` utilities — use these rather than custom CSS where possible
- Consider a `@media (max-width: 575.98px)` section in styles.css for phone-specific overrides
- The card-based mobile layout for sessions can reuse the existing `createSessionCard()` method in app.js
- Test on iPhone SE (375px) as the minimum target width
