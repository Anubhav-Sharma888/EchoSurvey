# EchoSurvey

Zero-cost, mobile-first **Hybrid Voice & Tap Expert Survey** web app with audio proof recording, instant tap interruption, and automated checked-PDF reporting.

## Highlights

- **Seamless Voice ↔ Manual Switching:** Reads questions aloud via `window.speechSynthesis`, listens via Web Speech Recognition (`SpeechRecognition` / `webkitSpeechRecognition`), supports voice commands (`repeat`, `back`, `skip`, `pause`), and immediately interrupts to manual mode on any button tap or text focus (`interruptToManual()`).
- **One-Tap Resume:** Floating bottom voice bar resumes hands-free mode from the next unanswered item.
- **Schema-Driven Questionnaire (`src/data/questions.json`):** Supports `likert_5`, `yes_no`, and `short_text` with custom scale labels. Pre-seeded with the 50-parameter *EV Manufacturing Environmental Sustainability (Fuzzy Delphi Method)* expert questionnaire.
- **Crash-Safe Local Auto-Save:** Continuously saves drafts to `localStorage` with a one-tap Resume prompt on reload.
- **Audio Proof & Checked PDF Export:** Records optional spoken verification audio and generates a downloadable PDF summary with offline backup controls.

## Project Structure

- **Track A (Core UI, Voice State Machine & Schema):**
  - `src/App.jsx`, `src/components/*`, `src/engine/voiceController.js`, `src/data/questions.json`
- **Track B (Client Engines — Branch `feat/engines`):**
  - `src/engine/validator.js`
  - `src/engine/audioRecorder.js`
  - `src/engine/pdfGenerator.js`
  - `src/services/submitter.js`

## Quick Start

```bash
npm install
npm run dev
```

Run tests & production build:

```bash
npm test
npm run build
```
