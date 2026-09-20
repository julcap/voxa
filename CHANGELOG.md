# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project aims to follow [Semantic Versioning](https://semver.org/) once it reaches 1.0.

## [Unreleased]

### Added
- Model download from the Settings window (progress, cancel), replacing the developer-only `npm run model` for normal use. Downloads are restricted to Hugging Face over HTTPS, redirects are checked, and the file's checksum is verified.
- `npm run build:engine`: builds a portable, CPU-only `whisper-server` (pinned whisper.cpp v1.9.4) into `build/bin`, which the app finds automatically. This is the binary packages will bundle.
- `SttBackend` interface and a `createBackend()` factory, so the speech engine can be swapped without touching the dictation pipeline.
- MIT license, contributing guide, code of conduct, security policy, issue and PR templates, CI workflow.
- `tsc` type checking over the JS sources (`npm run typecheck`).
- Linux plan in `docs/LINUX.md`.

### Fixed
- Dictation lock-up after a failed or stalled transcription (state machine with watchdogs in `src/main/session.js`).
- Filler-word cleanup no longer assumes English; rules are chosen from the language Whisper detects.
- Stale overlay timer that could hide the status pill too early.
- Clipboard calls are awaited, matching Electron 44's promise-based API.

## [0.1.0]

Initial prototype: Electron tray app, fully local. Hold a hotkey, speak, and cleaned-up text is pasted at the cursor. whisper.cpp with Silero VAD, rule-based (or optional local-LLM) cleanup, dictionary and snippets, status pill, settings UI, loopback-only network guard, unit tests.

[Unreleased]: https://github.com/julcap/voxa/compare/v0.1.0...HEAD
