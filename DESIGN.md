---
name: "EchoSurvey â€” Tactile Swiss Instrument"
description: "Crisp, high-contrast daylight design system for a hybrid voice and tap expert survey platform, pairing archival alabaster surfaces with cobalt selection states and vermilion live-audio telemetry."
---

## Overview

EchoSurvey is a **Tactile Swiss Research Instrument**: a daylight-first, high-precision interface built for domain experts completing complex multi-parameter evaluations (such as Fuzzy Delphi panels) via seamless voice and touch. Rejecting dark acoustic-studio tropes, the system treats every screen like a calibrated Swiss laboratory instrumentâ€”warm archival paper ground, crisp white measurement cards, hairline structural grids, and unambiguous state color coding.

- **Brand Personality:** Rigorous, calm, immediate, and verifiable.
- **Target Audience:** Industry researchers, engineering experts, and panel moderators working across mobile field environments and desktop studio workspaces.
- **Visual Style:** Swiss typographic discipline combined with tactile hardware-like button affordances, 1px hairline borders, and strict state-color isolation.

## Colors

The palette is strictly daylight-only, anchored by warm archival alabaster (`#F8F7F4`) and pure-white elevated surfaces (`#FFFFFF`) framed by 1px structural borders (`#DFDDD5`). Primary ink (`#111315`) and secondary slate (`#4B5058`) clear WCAG AAA contrast across all light surfaces.

- **Cobalt Blue (`#1D4ED8`):** Reserved for active tap selections, primary interactive actions, progress indicators, and verified proof badges.
- **International Vermilion (`#D9381E`):** Reserved *strictly* for live voice, listening, dictation, and active audio recording telemetry. Never use vermilion for generic errors or decorative accents.
- **Neutral & Surface Hierarchy:** Stepping from warm alabaster ground (`#F8F7F4`) to pure-white active cards (`#FFFFFF`) and subtle recessed wells (`#F2F1EE`) for inputs and inactive tracks.

```yaml
colors:
  cobalt-blue: "#1D4ED8"
  international-vermilion: "#D9381E"
  light:
    primary: "#1D4ED8"
    on-primary: "#FFFFFF"
    primary-container: "#EFEFFF"
    on-primary-container: "#1E3A8A"
    secondary: "#D9381E"
    on-secondary: "#FFFFFF"
    secondary-container: "#FFEDE9"
    on-secondary-container: "#9A200E"
    surface: "#F8F7F4"
    on-surface: "#111315"
    on-surface-variant: "#374151"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F2F1EE"
    surface-container: "#EAE8E2"
    surface-container-high: "#E3E2DF"
    muted-surface: "#F3F4F6"
    on-muted-surface: "#374151"
    outline: "#DFDDD5"
    outline-strong: "#4B5058"
    success: "#166534"
    on-success: "#FFFFFF"
    success-container: "#DCFCE7"
    on-success-container: "#0F5132"
    error-container: "#FEE2E2"
    on-error-container: "#7F1D1D"
    warning-container: "#FEF3C7"
    on-warning-container: "#78350F"
    disabled-bg: "#EAE8E2"
    on-disabled: "#374151"
```

## Typography

A dual-sans plus tabular monospace hierarchy built for rapid scanning on 390px mobile viewports and dense desktop tables:

- **Headlines (`Mulish`):** Clean geometric sans-serif for survey titles, section headers, and high-level prompts.
- **Body & Controls (`Instrument Sans`):** Neo-grotesque sans-serif with open counters for Likert option labels, UI controls, and expert justifications.
- **Telemetry & Counters (`Source Code Pro`):** Monospace with `tabular-nums` for question counters (`14 / 50`), Likert scale indices (`1`â€“`5`), audio timestamps (`00:24`), and shareable URLs.

```yaml
typography:
  display-lg:
    fontFamily: "Mulish"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Mulish"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.3px
  headline-lg:
    fontFamily: "Mulish"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Mulish"
    fontSize: 20px
    fontWeight: 700
    lineHeight: 26px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  mono-lg:
    fontFamily: "Source Code Pro"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
    fontFeature: "tnum"
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
    fontFeature: "tnum"
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
    fontFeature: "tnum"
```

## Layout & Spacing

Mobile screens target a clean 390px single-column fluid grid with `16px` horizontal page padding and `16px` vertical section rhythm, ensuring zero truncated labels or IDs and minimum `48px` touch targets on every interactive control. Desktop Studio screens use a 12-column fluid workspace grid with `24px` gutters and `24px` outer margins, splitting schema editing on the left from live mobile preview and response telemetry on the right.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 16px
  desktop-margin: 24px
```

## Elevation & Depth

Depth is achieved through **structural 1px borders (`#DFDDD5`) and surface tonal stepping** (`#F8F7F4` ground to `#FFFFFF` elevated cards), never heavy drop shadows or glassmorphism/backdrop-blur. The docked bottom Voice Control Bar on mobile uses a crisp `1px` top/outer border (`#DFDDD5`) with a subtle, tight grounding shadow (`0 4px 16px rgba(17, 19, 21, 0.08)`) so it separates cleanly from scrolling content while remaining legible at a glance.

## Shapes

Precision-milled Swiss instrument geometry: crisp `8px` (`DEFAULT`) and `12px` (`md`) corners on cards and tactile option buttons, `6px` (`sm`) on inputs and command pills, and `9999px` (`full`) reserved strictly for status indicators, segmented progress pills, and toggle switches.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Interactions feel immediate and mechanical, like detents on a calibrated instrument. Tap interruptions and Likert selections respond within `100ms` (`ease-out`), while voice bar state transitions and drawer sheets settle in `200ms`. Audio level bars animate `transform: scaleY(...)` only; no decorative loops or layout-shifting transitions.

```yaml
motion:
  tap-detent:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  voice-state:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  drawer-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone of Voice:** Objective, concise, and respectful of expert time. No marketing fluff or conversational filler.
- **Capitalisation:** Sentence case for prompts, labels, and status lines; Title Case for formal survey titles and primary action buttons (`Resume Saved Draft`, `Download Auto-Checked PDF Report`).
- **Terminology:** Always use *Parameter* (not "item" or "step") for numbered Delphi questions, *Audio Proof* for spoken verification clips, and *Manual Tap* vs. *Hands-Free Voice* for input modes.
- **Telemetry Formatting:** Counters always render as `14 / 50` with spaces around the slash; durations render as `00:24` (`MM:SS`) in tabular monospace.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** â†’ `@components/badge.html` â€” `badge-numeric`, `badge-dot`
- **Button** â†’ `@components/button.html` â€” `button-primary`, `button-icon`, `button-with-icon`
- **Card** â†’ `@components/card.html` â€” `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** â†’ `@components/input-field.html` â€” `input-field-text`, `input-field-icon`
- **Table** â†’ `@components/table.html` â€” `table-standard`, `table-interactive`, `table-selectable`
