# Roadmap

**v0.1 (this skeleton)** — Electron tray app, fully local. Hold hotkey → record → whisper.cpp (loopback server, warm model, Silero VAD) → rule-based (or local-LLM) cleanup → paste at cursor. Settings UI, dictionary, snippets, overlay pill, loopback-only network guard, tests.

**Hard requirement: no data leaves the device.** No cloud STT/LLM, accounts, telemetry, or cloud crash reporting. Auto-update (M4) must be the only outbound call and must be opt-in, or replaced by manual updates.

## M1 — Reliable core
- Hands-free mode (double-tap to lock, tap to stop) and a separate toggle hotkey
- Native key hook with **Fn** support on macOS (small Swift/Rust helper, or CGEventTap)
- ~~VAD~~ done via whisper.cpp's built-in Silero VAD + RMS gate. Remaining: warm-up inference at launch (first call is ~2× slower)
- Keep the audio graph warm with a rolling pre-buffer so first words are never clipped
- Insertion: real keystroke injection (nut.js / enigo), rich-clipboard restore, terminal-aware paste (Ctrl+Shift+V), Wayland via `wtype`/ydotool
- Active-app detection on Windows/Linux
- Latency budget + timing logs; target <1s from release to text for a 10s utterance

## M2 — Editing by voice
- **Command Mode**: read selection (simulate copy), apply spoken instruction with the LLM, replace selection
- Voice commands: "new line", "new paragraph", "scratch that", punctuation words
- Transcript history window with re-insert / copy

## M3 — Smarter, still local
- Bundled local LLM (llama.cpp + a small quantised model) so cleanup works without Ollama; first-run model manager UI with progress
- Streaming transcription (partial results in the overlay)
- Context awareness via accessibility APIs (text around cursor) — opt-in, never persisted
- Dictionary auto-learn from user corrections; Whisper Mode (low-volume speech)
- Hardware-aware model choice (Metal / CUDA / Vulkan / CPU) and per-machine benchmark

## M4 — Ship it (Mac / Windows / Linux)
- `electron-builder`: `.dmg` + `.zip` (arm64/x64), NSIS `.exe`, `.AppImage` + `.deb`; bundle per-platform `whisper-server` builds (Metal/CUDA/Vulkan/CPU) under `resources/bin`, ship the small VAD model, download the big model on first run (or offer an offline installer with it included)
- macOS: Developer ID signing + notarisation, hardened runtime, mic/Accessibility entitlements and usage strings
- Windows: Authenticode signing (Azure Trusted Signing / EV cert)
- Updates: opt-in `electron-updater` check (the only allowed outbound call, no user data) or manual; CI matrix build on GitHub Actions
- Launch at login, first-run onboarding (permissions walkthrough), local-only crash logs the user can attach to a bug report
- Decide: stay on Electron or port to Tauri for a ~10× smaller binary

## M5 — Product (local-first)
- Optional encrypted export/import of settings, dictionary, snippets (file-based; no sync service)
- Team deployment: managed config file, silent installers, policy to lock cleanup mode
- Privacy docs and a third-party network audit of the shipped build

## Open decisions
- Electron vs Tauri for the shipping app (Tauri: ~10× smaller, needs newer Rust than 1.81 here)
- Which model is the default on low-end hardware (base vs small)?
- Business model, if any (paid license / one-time purchase — no hosted service needed)
