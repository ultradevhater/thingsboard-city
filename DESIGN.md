---
name: "SmartCity HVKTMM"
description: "Crisp alabaster operational sheets anchored by deep berry controls and obsidian inspector docks across web, desktop, and mobile."
colors:
  primary: "#780037"
  primary-container: "#9D174D"
  primary-soft: "#FDE7EF"
  inverse-primary: "#FFB1C3"
  alabaster: "#F7F9FF"
  surface-white: "#FFFFFF"
  surface-well: "#F1F4F9"
  surface-container: "#EBEEF3"
  border-hairline: "#C3C7CC"
  outline-strong: "#74777C"
  ink-obsidian: "#181C20"
  ink-secondary: "#43474C"
  ink-muted: "#5C6066"
  obsidian-surface: "#181C20"
  obsidian-card: "#262A2E"
  obsidian-border: "#43474C"
  obsidian-ink: "#EEF1F6"
  obsidian-muted: "#A8ABB1"
  success: "#15803D"
  success-soft: "#DCFCE7"
  success-ink: "#14532D"
  warning: "#B45309"
  warning-soft: "#FEF3C7"
  warning-ink: "#78350F"
  danger: "#BA1A1A"
  danger-soft: "#FFDAD6"
  danger-ink: "#93000A"
typography:
  display:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 300
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  display-sm:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 300
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "0em"
  body:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "0.02em"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
  caption:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "0em"
rounded:
  sm: "4px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface-white}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.primary-container}"
    textColor: "{colors.surface-white}"
  button-secondary:
    backgroundColor: "{colors.surface-well}"
    textColor: "{colors.ink-obsidian}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  status-badge-success:
    backgroundColor: "{colors.success-soft}"
    textColor: "{colors.success-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "2px 8px"
  status-badge-warning:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.warning-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "2px 8px"
  status-badge-danger:
    backgroundColor: "{colors.danger-soft}"
    textColor: "{colors.danger-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "2px 8px"
  surface-card:
    backgroundColor: "{colors.surface-white}"
    textColor: "{colors.ink-obsidian}"
    rounded: "{rounded.lg}"
    padding: "16px"
  obsidian-dock:
    backgroundColor: "{colors.obsidian-surface}"
    textColor: "{colors.obsidian-ink}"
    padding: "20px"
---

# Design System: SmartCity HVKTMM

## Overview
**Creative North Star: "The Municipal Telemetry Sheet"**

SmartCity HVKTMM is a unified municipal operations suite spanning an Admin Website (`apps/web-admin`), a Desktop Command Center (`apps/desktop-control`), and a Mobile Field Controller (`apps/mobile-control`). Its visual language treats live IoT telemetry like a crisp, high-legibility engineering dossier: cool alabaster reading fields, pure white hairline-framed control cards, deep berry primary actions, and high-contrast obsidian inspector docks dedicated to live logs, rapid RPC overrides, and active alarms.

The system rejects neon dashboard clichés, decorative glassmorphism, and saturated gradient backgrounds. Contrast does the hierarchy work: operators scan calm alabaster sheets for sensor readings (`lux`, `°C`, `AQI`, `cm`, `%`), spot semantic status pills instantaneously, and drop into the obsidian panel only when issuing active overrides or reviewing latency-timed RPC transcripts.

**Key Characteristics:**
- Alabaster canvas (`#F7F9FF`) paired with pure white surface cards (`#FFFFFF`) and cool metric wells (`#F1F4F9`).
- Singular Deep Berry (`#780037`) primary accent reserved strictly for active navigation, primary RPC actions, sliders, and focus rings.
- High-contrast Obsidian (`#181C20`) inspector panels, brand headers, and activity docks providing deliberate visual separation between monitoring and active logging.
- Strictly bilingual Vietnamese UI copy paired with standard IoT telemetry abbreviations (`AUTO`/`MANUAL`, `FSM`, `AQI`, `lux`, `RPC`, `ms`).
- Full AA contrast compliance across light, obsidian, and automatic mobile dark themes (`#5C6066` muted ink instead of sub-AA grays).

## Colors
An engineered light-first neutral stack punctuated by one restrained brand accent and high-contrast semantic status chips.

### Primary
- **Deep Berry** (`#780037`): Primary buttons, active navigation tabs, active map pins, focus rings, text selection foreground, and brightness slider track.
- **Berry Container** (`#9D174D`): Hover state for primary buttons and active mobile dark-mode brand fill.
- **Berry Mist** (`#FDE7EF`): Text selection tint and active bottom navigation highlight on mobile phones.
- **Blush Inverse** (`#FFB1C3`): Primary focus ring and accent highlight inside dark obsidian docks and mobile dark mode.

### Neutral
- **Alabaster Field** (`#F7F9FF`): Root application canvas on Web Admin, Desktop Command Center, and Mobile light mode.
- **Sheet White** (`#FFFFFF`): Elevated primary cards, sticky headers, popups, and modal surfaces.
- **Inset Well** (`#F1F4F9`): Nested telemetry readout wells, inactive tab tracks, secondary buttons, and form inputs.
- **Mist Divider** (`#EBEEF3`): Subtle Recharts gridlines and light table row dividers.
- **Hairline Steel** (`#C3C7CC`): Structural 1px borders around cards, inputs, headers, and controls.
- **Outline Graphite** (`#74777C`): Decorative non-text icons, form borders, and scrollbar hover states (never used for small body text).
- **Obsidian Ink** (`#181C20`): Primary text on light surfaces and background surface for high-contrast inspector/activity docks.
- **Slate Secondary** (`#43474C`): Secondary descriptions, axis ticks, and table metadata (`9.36:1` on white).
- **Muted Pewter** (`#5C6066`): Captions, timestamps, and divider labels (`6.35:1` on white, `5.76:1` on `#F1F4F9`).
- **Obsidian Elevated** (`#262A2E`): Log and alarm cards inside obsidian contrast docks.
- **Obsidian Border** (`#43474C`): Hairline structural borders inside obsidian panels and mobile dark mode.
- **Obsidian Ice** (`#EEF1F6`): Primary text inside obsidian panels (`15.13:1` on `#181C20`).
- **Obsidian Ash** (`#A8ABB1`): Secondary metadata and timestamps inside obsidian panels (`6.28:1` on `#262A2E`).

### Semantic Status
- **Operational Emerald** (`#15803D` / `#DCFCE7` fill / `#14532D` ink): Online devices, vacant parking, normal environment, successful RPC logs (`8.30:1`).
- **Caution Amber** (`#B45309` / `#FEF3C7` fill / `#78350F` ink): Polling fallback, occupied bay, muted alarm, warning banners (`8.15:1`).
- **Critical Crimson** (`#BA1A1A` / `#FFDAD6` fill / `#93000A` ink): Emergency gate override, active unmuted alarm, failed RPC calls (`7.24:1`).

**The AA Muted Ink Rule.** Small descriptive text on light surfaces must use Muted Pewter (`#5C6066`) or darker; reserve `#74777C` exclusively for non-text outlines, borders, and decorative icons.

**The Mobile Dark Parity Rule.** Mobile automatically switches to Stitch dark tokens (`#101418` canvas, `#1C2024` card, `#262A2E` well, `#43474C` border, `#EEF1F6` text, `#9D174D` primary) via `useAppTheme()` matching the OS `colorScheme`.

## Typography
**Display & Body Font:** `Plus Jakarta Sans` (self-hosted offline via `@fontsource-variable/plus-jakarta-sans`; fallback: `ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`).
**Data & Mono Font:** `JetBrains Mono` (self-hosted offline via `@fontsource-variable/jetbrains-mono`; fallback: `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`).

### Hierarchy
- **Display** (Light 300, 32px mobile / 36px desktop, line-height 1.15, tracking `-0.02em`): Top-level Web Admin page headers (`Biểu đồ lịch sử`, `Cảnh báo`).
- **Headline** (SemiBold 600, 20px–24px, line-height 1.25, tracking `-0.01em`): Desktop workspace title (`Điều khiển thiết bị`) and mobile app bar title.
- **Title** (SemiBold 600, 16px, line-height 1.35): Subsystem card titles, modal headers, and dock headings.
- **Body** (Regular 400, 14px, line-height 1.5): Form controls, modal copy, and alert descriptions.
- **Label** (Medium/SemiBold 500–600, 12px, line-height 1.35, tracking `0.02em`): Buttons, navigation tabs, status badges, and metric labels.
- **Mono** (Medium 500, 12px, line-height 1.4, `tabular-nums`): Device IDs (`Smart-Streetlight-01`), table timestamps, and coordinates.
- **Caption** (Medium 500, 11px, line-height 1.35, `tabular-nums`): Compact telemetry micro-labels, RPC latency badges (`ms`), and log timestamps.

**The Tabular Telemetry Rule.** Every numeric sensor reading, badge count, clock timestamp, coordinate, and latency readout uses `font-variant-numeric: tabular-nums` so live 2-second refreshes never jitter layout columns.

**The Dynamic Type Safety Rule.** On mobile, input wrappers and buttons use `minHeight` rather than fixed `height`, and compact pill/tab labels cap `maxFontSizeMultiplier` at `1.25`–`1.35` so large system font scales remain legible without clipping.

## Layout
- **Web Admin (`apps/web-admin`):** Sticky white top navigation bar (64px height) over a centered `1440px` max-width container. Responsive horizontal padding (`16px` mobile, `24px` desktop). Mobile/tablet menu toggle and icon controls expand to `44×44px` below `lg` (`1024px`).
- **Desktop Command Center (`apps/desktop-control`):** Top command/emergency bar + 12-column split (`8` columns equal-height 3-subsystem matrix, `4` columns memoized Obsidian Activity Dock). Narrow windows (`< 1024px`) flow vertically as one scrollable document (`min-h-screen`); wide windows lock to `h-screen` with independent panel scrolling.
- **Mobile Field Controller (`apps/mobile-control`):** Respects hardware safe-area insets on all four edges in both portrait and landscape (`orientation: "default"`). Phones (`< 768px`) use a thumb-friendly 3-destination bottom tab bar (`minHeight: 58px`); tablets and wide landscape (`≥ 768px`) switch to a left navigation rail (`96px`) and a centered `1040px` 2-column subsystem card grid.

## Elevation & Depth
The system is deliberately flat and structured via tonal layering and hairline borders rather than heavy drop shadows.

- **Canvas-to-Card Layering:** `#F7F9FF` canvas → `#FFFFFF` card with `1px solid #C3C7CC` → `#F1F4F9` inset metric well.
- **Contrast Separation:** Obsidian panels (`#181C20`) sit flush with a `1px solid #43474C` seam rather than casting dark shadows.
- **Shadow Vocabulary:**
  - *Map Pin / Popup*: `0 2px 6px rgba(24, 28, 32, 0.14)` for pins and `0 8px 24px -6px rgba(24, 28, 32, 0.14)` for Leaflet popups floating over map tiles.
  - *Mobile Card*: subtle `elevation: 1` / `shadowOpacity: 0.04` for native depth separation.

## Shapes
Clean architectural radii scaled consistently across web, desktop, and mobile:
- **Small (`4px`):** Status badges, segmented tab items, inline code/action buttons inside docks.
- **Medium (`8px`):** Primary/secondary buttons, form inputs, metric wells, map pin capsules, and icon buttons.
- **Large (`12px`):** Subsystem cards, banner notices, log/alarm cards, and mobile obsidian footer card.
- **Extra Large (`16px`):** Login card shells with full-bleed obsidian brand headers.
- **Full (`9999px`):** Status indicator dots, count pills, scrollbar thumbs, and slider thumbs.

## Components
- **Primary Button (`button-primary`):** Solid Deep Berry (`#780037`) fill with white semibold label, gently rounded (`8px`), `minHeight: 44px` on mobile, Berry Container (`#9D174D`) hover, `2px` Berry focus-visible ring on light surfaces (`#FFB1C3` ring on dark).
- **Secondary / Outline Button:** Inset Well (`#F1F4F9`) or White (`#FFFFFF`) fill with `1px solid #C3C7CC` hairline border and Obsidian Ink text.
- **StatusBadge:** Compact `4px`-radius rectangular pill (`2px 8px` padding) with optional `6px` leading dot. Full border and tinted semantic fill, never raw floating colored text.
- **SegmentedControl:** `role="tablist"` pill track (`#F1F4F9` light / `#0B0F12` dark) with active Deep Berry pill and optional tabular count badge. Full `accessibilityState.selected` support on mobile.
- **SurfaceCard:** White card (`#FFFFFF`), `1px solid #C3C7CC`, `12px` radius, calm `16px–20px` padding. No side-bar stripe accents on rounded cards.
- **ModalDialog:** Centered dialog over dimmed obsidian backdrop (`#181C20/60`), wired with `role="dialog"`, `aria-modal`, `aria-labelledby`, `Escape` dismissal, Tab/Shift+Tab focus trap, and focus restoration on close.
- **BrightnessSlider (Mobile):** Custom pan-responder slider with `44×44` `-10` / `+10` steppers, `44px` touch track height, preset chips (`0%`, `30%`, `60%`, `100%`), and full screen-reader `adjustable` increment/decrement actions.
- **Obsidian Activity Dock / Inspector:** High-contrast `#181C20` panel hosting live RPC latency cards (full hairline `#43474C` border + semantic status dot), alarm acknowledgement/clear actions, CSV export, and tabbed switching.

## Do's and Don'ts
### Do:
- **Do** keep all raw hex color values centralized in `index.css` `@theme`, `apps/web-admin/src/lib/tokens.ts`, and `apps/mobile-control/src/theme.ts`.
- **Do** use `1px solid #C3C7CC` (light) or `1px solid #43474C` (dark/obsidian) hairline borders with full perimeter strokes for cards and log items.
- **Do** pair every form `<input>` with a matching `<label htmlFor>` (web) or `accessibilityLabel` (mobile), and every icon-only button with an explicit `aria-label` / `accessibilityLabel`.
- **Do** apply `tabular-nums` to all live telemetry metrics, latency badges, coordinates, and timestamps.
- **Do** maintain `44×44` touch targets on mobile and mobile-breakpoint web header controls, and respect `prefers-reduced-motion` / `AccessibilityInfo.isReduceMotionEnabled()`.

### Don't:
- **Don't** place a thick one-sided accent bar (`border-l-2` / `borderLeftWidth: 3`) down one side of a rounded card; encode status with a full hairline border, tinted fill, or leading status dot/badge.
- **Don't** use `#74777C` for small body or caption text on `#FFFFFF` or `#F1F4F9`; use `#5C6066` so contrast stays above WCAG AA (`≥ 4.5:1`).
- **Don't** introduce neon gradients, drop-shadow-heavy card stacks, or unprompted extra accent hues alongside Deep Berry (`#780037`).
- **Don't** lock mobile orientation to portrait-only or hardcode fixed pixel heights on text inputs and buttons that clip under larger font scales.
- **Don't** tear down and recreate Leaflet markers on every telemetry tick; update marker position, icon, and popup content in place so open popups persist.
