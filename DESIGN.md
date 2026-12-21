# Design: Krikbuzz Live (v2.0 — The Pavilion Scoreboard)

The locked design system for **Krikbuzz Live** — **"Lord's Pavilion mechanical scoreboard meets Swiss broadcast ledger."** Full-bleed heritage turf scoreboard stage (`#0e281d`) with monumental condensed chalk numerals (`Barlow Condensed`), warm daylight cotton paper (`#f3f1ea`), hairline-ruled zero-box-soup editorial columns, brass six/milestone accents, and night-floodlight dark-mode parity.

---

## 1. Direction & Character

- **Product:** A mobile-first live cricket match centre where fans track every ball under 500ms, predict upcoming overs, chat safely, and ask data-grounded match questions.
- **Character:** Heritage-broadcast, architectural, editorial, decisive — zero SaaS box soup, zero purple-blue gradients, zero emoji icons.
- **Signature Details:**
  1. **The Full-Bleed Pavilion Scoreboard Stage:** Always deep heritage turf green (`#0e281d`) with oversized `Barlow Condensed` score figures, crease duel panel, live **Outcome Flash Strip** (`FOUR` / `SIX` / `WICKET`), and circular tactile **Live Over Discs**.
  2. **The Live Over Run-Bucket Meter:** Fills ball-by-ball across `0-5 | 6-10 | 11+` zones so fans watch their locked prediction win or miss live.
  3. **Hairline-Ruled Press Box Layout:** Zero rounded cards stacked on grey — full-bleed ruled ledger sections separated by crisp ink hairlines.
- **Typography:** `Barlow Condensed` (display scores & team codes) + `Instrument Sans` (commentary & UI) + `JetBrains Mono` (`tabular-nums` telemetry).
- **Keyboard Shortcuts:** `/` focuses *Ask the match*; `T` toggles Daylight Cotton / Night Floodlights.
- **Modes:** Light-first default (`Daylight Cotton Ledger`) + Dark toggle (`Night Match Under Floodlights`), persisted in `localStorage` before first paint.

---

## 2. System & Scope

- **Genre:** `modern-minimal` (App Screen scope — real-time telemetry & interactive fan workspace)
- **Theme:** Custom — *"Floodlit Pavilion & Broadcast Telemetry"*
- **Modes:** Light-first default (`daylight` test-match paper) with full Dark mode parity (`floodlit` night stadium) via `[data-mode="light"]` / `[data-mode="dark"]` persisted in `localStorage` and read before first paint (zero flash).
- **Component Libraries & MCP Discipline:**
  - **Astryx Design System (`@astryxdesign/core` v0.7.31 / CLI v0.7.32 via global `astryx` MCP):** Primary free component/template/hook foundation — frame-first layout, dense data as edge-to-edge rows (`Table`, `List`/`Item` with dividers, never card-wrapped lists), `Badge` reserved for counts only (`StatusDot`/`Token` for status), semantic CSS tokens (`var(--color-*)`). High-value pre-built primitives identified from live MCP inspection:
    - Templates: `dashboard-alert-rail` (always-on telemetry + independently scrolling rail), `ai-chat` / `ai-chat-landing` (*Ask the match* workspace).
    - Chat & AI blocks/hooks: `ChatLayoutPanelChat`, `ChatMessageListShowcase`, `ChatMessageGhost`, `ChatMessageMetadataStatus`, `ChatLayoutScrollButton` (unread jump prompt), `useStreamingText` (RAF-smoothed AI answers with reduced-motion support), `useChatDictation` & `ChatDictationButton` (native Web Speech API for Bonus Voice *"Ask the match"*).
    - Feedback: `Toast` / `useToast` (accessible live-region wicket/prediction alerts).
    - Verification: Run `astryx doctor --built <dir>` before finalizing UI builds.
  - **Icons:** `lucide-react` exclusively (`16px` or `18px`, `strokeWidth={1.5}`) for crisp consistency (zero emoji icons).
  - **21st.dev (`find`, `check` via global `21st` MCP):** Reference for proven structural patterns and post-build UI quality checks, always stripping external colors/fonts to obey our tokens.

---

## 3. Color Tokens (One Neutral Ramp + One Primary Accent)

Zero pure `#000000` or `#FFFFFF`. Zero hue-to-hue gradients. Zero colored glows. Depth comes from surface elevation steps and `8%` hairlines.

```css
/* Hallmark · shape: app screen · genre: modern-minimal · theme: custom (Daylight Paper + Floodlit Pavilion) · modes: light+dark · v1.1.0 */
:root {
  /* === Light Mode (Default: Daylight Test Match Paper) === */
  --color-paper: #f6f7f9;
  --color-paper-2: #ffffff;
  --color-paper-3: #edf0f4;
  --color-paper-glass: rgba(255, 255, 255, 0.82);

  --color-ink: #111622;
  --color-ink-2: #4b5565;
  --color-muted: #667185;
  --color-rule: rgba(17, 22, 34, 0.08);
  --color-rule-strong: rgba(17, 22, 34, 0.15);

  /* Primary Accent: Turf Signal Emerald */
  --color-accent: #059669;        /* Deeper emerald for >= 4.5:1 contrast on light */
  --color-accent-hover: #047857;
  --color-accent-ink: #ffffff;
  --color-accent-tint: rgba(5, 150, 105, 0.10);
  --color-focus: #059669;

  /* Semantic Cricket Outcomes (Used strictly for meaning, never chrome) */
  --color-wicket: #dc2626;
  --color-wicket-tint: rgba(220, 38, 38, 0.10);
  --color-boundary-four: #0284c7;
  --color-boundary-six: #d97706;
  --color-boundary-six-tint: rgba(217, 119, 6, 0.10);
  --color-warning: #ca8a04;

  /* Typography */
  --font-display: "Instrument Sans", system-ui, -apple-system, sans-serif;
  --font-body: "Instrument Sans", system-ui, -apple-system, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;

  /* Radius Scale (Nested radius: inner = outer - padding, min 4px) */
  --radius-tag: 6px;
  --radius-control: 10px;
  --radius-card: 14px;
  --radius-panel: 18px;
  --rule-hair: 1px;

  /* Spacing Scale (Strict 4px grid) */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;

  /* Motion */
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --dur-micro: 140ms;
  --dur-short: 200ms;
  --dur-enter: 340ms;
}

[data-mode="dark"] {
  /* === Dark Mode (Floodlit Night Match) === */
  --color-paper: #0b0e14;         /* Stadium night canvas */
  --color-paper-2: #121721;       /* Raised card / scoreboard surface (+1 elevation) */
  --color-paper-3: #1a2130;       /* Interactive row / input / active tab (+2 elevation) */
  --color-paper-glass: rgba(18, 23, 33, 0.78); /* Sticky mobile header / bottom bar backdrop */

  --color-ink: #eef2f7;           /* Primary text & live score figures */
  --color-ink-2: #a0aab8;         /* Secondary text (commentary, player meta) */
  --color-muted: #6c7789;         /* Muted text & icons */
  --color-rule: rgba(238, 242, 247, 0.08); /* 1px quiet hairline */
  --color-rule-strong: rgba(238, 242, 247, 0.14);

  --color-accent: #10b981;        /* Primary action, active selection, live indicator */
  --color-accent-hover: #0ea572;
  --color-accent-ink: #042218;    /* High-contrast dark ink on accent (>= 4.5:1) */
  --color-accent-tint: rgba(16, 185, 129, 0.12);
  --color-focus: #34d399;         /* Instant :focus-visible ring */

  --color-wicket: #ef4444;        /* Wicket / Error / Moderation block */
  --color-wicket-tint: rgba(239, 68, 68, 0.14);
  --color-boundary-four: #38bdf8; /* Boundary 4 marker */
  --color-boundary-six: #f59e0b;  /* Six / Milestone marker */
  --color-boundary-six-tint: rgba(245, 158, 11, 0.14);
  --color-warning: #eab308;       /* Reconnecting / Replay catch-up state */
}
```

---

## 4. Typography Rules

- **Interface & Display:** `Instrument Sans` (`400`, `500`, `600` max — never `700`/`800`/`900` headings).
- **Telemetry & Figures:** `JetBrains Mono` with `font-variant-numeric: tabular-nums` on every score (`148/3`), over (`14.2`), run rate (`10.32`), ball sequence (`#412`), countdown, and leaderboard rank/points.
- **Scale & Tracking:**
  - `12px / 16px` (`--font-mono` or body, `400`, `+0.01em` max): Meta, timestamps, over labels (`Over 15`).
  - `13px–14px / 20px` (`400`): Secondary labels, commentary lines, chat messages.
  - `15px / 22px` (`400`–`500`): Body prose, AI Q&A responses, navigation items.
  - `20px–24px / 1.15` (`500`, `-0.01em`): Section & panel headers.
  - `32px–40px / 1.05` (`500`–`600`, `-0.02em`, `tabular-nums`): Live team score readout.
- **Case Discipline:** **Sentence case everywhere.** Never `UPPERCASE` with wide letter-spacing on labels, badges, tabs, or table headers (write `Run rate`, not `RUN RATE`; `Ball by ball`, not `BALL BY BALL`).

---

## 5. Layout, Mobile-First Ergonomics & Chrome

1. **Mobile-First Single-Handed Shell (`< 768px`):**
   - **Sticky Translucent Scoreboard Top Bar** (`backdrop-filter: blur(20px) saturate(180%)` with `prefers-reduced-transparency` solid fallback): Team score, overs, CRR, live connection status (`Live · #seq` / `Catching up` / `Offline`), and the **Live Over Ribbon**.
   - **Main Fluid Stage:** Smoothly switchable or split views for `Feed` (ball-by-ball + AI commentary), `Predict` (over bucket + leaderboard), `Chat` (live fan stream), and `Ask` (Ask the match + voice).
   - **Sticky Bottom Tab Bar (Mobile):** 44px+ hit targets, translucent surface, instant pointer-down feedback.
2. **Desktop / Wide Command View (`>= 1024px`):**
   - Capped centered container (`max-width: 1440px`), `overflow-x: clip` on `html` and `body`.
   - Asymmetric multi-pane layout: Scoreboard spans top; primary column (`60%`) holds Ball-by-Ball Feed + AI Ask drawer; secondary column (`40%`) holds Over Predictions + Leaderboard + Live Fan Chat simultaneously — zero wasted space, zero equal-card template grids.
3. **4-State Completeness:** Every panel (`Balls`, `Predictions`, `Leaderboard`, `Chat`, `Ask`) renders:
   - **Loading:** Layout-matched skeletons (no layout shift).
   - **Empty:** Plain contextual guidance + direct action (e.g., *"No predictions locked for Over 15 yet"*).
   - **Error:** Clear error message + retry action.
   - **Full:** Live interactive data.

---

## 6. Fluid Motion & Interaction Physics (Apple Design + Unslop)

- **Instant Response:** Highlight controls on `pointerdown` (`transform: scale(0.97)` over `100ms` ease-out); zero artificial debounce or tap delay.
- **Interruptible Drawers & Sheets:** Bottom sheets (Ask AI / Scorecard detail / Auth modal) use pointer-tracking spring physics (`damping: 1.0`, `response: 0.35` via `motion`), respecting grab offset and velocity handoff (`project(v, 0.998)`).
- **CSS Transitions:** Explicit property lists only (`transition: background-color 140ms var(--ease-out), border-color 140ms var(--ease-out), transform 140ms var(--ease-out)`). Never `transition: all`. Never animate `width`, `height`, `top`, or `left`.
- **Live Indicators:** Only the active match live dot uses subtle status indication when connected; no gratuitous `animate-pulse` or `animate-ping` on static badges, cards, or headings.
- **Accessibility & Reduced Preferences:**
  - Instant `:focus-visible` outline (`2px solid var(--color-focus)`, `outline-offset: 2px`) on every button, input, tab, and link.
  - `@media (prefers-reduced-motion: reduce)`: disable spring overshoots/slides and cross-fade via short `opacity` transitions.
  - `@media (prefers-reduced-transparency: reduce)`: replace `backdrop-filter` glass with solid `--color-paper-2`.

---

## 7. Anti-Slop Redlines (Mandatory Pre-Ship Check)

- [ ] No purple/violet-to-blue gradients anywhere.
- [ ] No colored box-shadows or neon glows (`box-shadow` on dark mode uses hairlines/surface steps only).
- [ ] No emoji inside labels, nav tabs, pills, or headings.
- [ ] No exclamation marks (`!`) or marketing hype (`AI-powered`, `Supercharge`, `Magic`).
- [ ] No greeting headlines (`Welcome back!`) — title is always the match context (`IND vs AUS · Live`).
- [ ] No `UPPERCASE` tracked labels.
- [ ] All numbers aligned with `tabular-nums` in consistent precision (`RR 8.42`, `Over 14.3`).
- [ ] Minimum `44x44px` touch target on all mobile controls.
