# Voxa

[![CI](https://github.com/julcap/voxa/actions/workflows/ci.yml/badge.svg)](https://github.com/julcap/voxa/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Private, open-source voice dictation for the desktop. Hold a hotkey, speak, release, and clean text appears wherever your cursor is. Everything runs on your own machine.

## Why Voxa

Voxa exists because I wanted dictation that is private, that runs on Linux, and that is open source, and I could not find a tool that met all three. Speech recognition and text cleanup happen locally, so your voice and your words never leave your computer. Linux is a first-class target rather than an afterthought. The code is open under the MIT license, so you can read exactly what it does, verify the privacy claims, and change it.

This repository is the cross-platform Electron app (status: v0.1 prototype, developed on macOS, with Linux being finished next). A native macOS app is a separate project: [julcap/voxa-mac](https://github.com/julcap/voxa-mac). See [docs/FEATURES.md](docs/FEATURES.md) for the features, [docs/ROADMAP.md](docs/ROADMAP.md) for the plan and [docs/LINUX.md](docs/LINUX.md) for the Linux plan.

## Privacy: everything is local

Audio, transcripts, and settings never leave your machine. There are no API keys, accounts, telemetry, or cloud models.

- **Speech-to-text:** [whisper.cpp](https://github.com/ggml-org/whisper.cpp) (`whisper-server`) runs as a child process bound to `127.0.0.1` on a random port, with the model kept warm in memory.
- **Cleanup:** local rules by default; optionally a local LLM (Ollama / llama.cpp) for self-corrections and tone.
- **Enforced in code, not just by convention:** every request the app makes goes through `localFetch`, which rejects non-loopback hosts (and refuses redirects). Renderer windows have a network filter that cancels any non-loopback http(s)/ws(s) request. Both are unit tested.
- The only network use is a **one-time download of open model weights** from Hugging Face, started by you (the Download button in Settings, or `npm run model`). It is a plain GET that sends no user data, and the code only allows `https` requests to Hugging Face hosts, checks every redirect, and verifies the file's checksum. For air-gapped machines, copy the `.bin` files into the models folder by hand.

## Run

```sh
nvm use                      # Node 22+ (.nvmrc)
npm install
npm run build:engine        # builds whisper-server into build/bin (needs git, cmake, a C++ compiler)
                             #   or on macOS instead: brew install whisper-cpp
npm start                    # then pick and download a model in Settings, which opens on first run
                             #   (or: npm run model -- turbo, ~570 MB; also small ~190 MB, base ~60 MB)
```

Click into any text field, **hold Right Cmd** (Mac) / **Right Ctrl** (Win/Linux), speak, and release.

Models live in `~/Library/Application Support/voxa/models` (Mac), `%APPDATA%\voxa\models` (Win), `~/.config/voxa/models` (Linux).

### Optional: local LLM cleanup
Settings → Cleanup → *Local LLM*. With Ollama running: `ollama pull qwen2.5:3b`. Use a small, fast model — big ones add seconds of latency. Output that looks wrong (much longer/shorter than the input) is discarded in favour of the rule-based result.

### macOS permissions
Grant **Microphone** and **Accessibility** to the app that launches it (Terminal / iTerm / Electron in dev). The tray tooltip says "waiting for Accessibility permission" until it's granted; no restart needed.

### Linux
Prototype support only: X11 sessions, with `xdotool` installed separately. Build the speech engine with `npm run build:engine` (on Debian/Ubuntu: `sudo apt install build-essential cmake git xdotool`). Wayland hotkeys and insertion, a bundled engine and AppImage/deb packaging are planned in [docs/LINUX.md](docs/LINUX.md). On stock GNOME the tray icon needs the AppIndicator extension.

## How it's laid out

```
src/main/index.js     tray, windows, wires the session to STT → clean → insert
src/main/hotkey.js    push-to-talk state machine + global key hook (uiohook-napi)
src/main/session.js   dictation state machine (idle → recording → processing) with watchdogs; Electron-free, unit tested
src/main/stt.js       speech engine behind the SttBackend interface; WhisperServer = whisper-server process manager + client (local, model kept warm)
src/main/net.js       loopback-only fetch guard (the "data stays local" enforcement)
src/main/models.js    open-weight model catalog (whisper GGML + Silero VAD)
src/main/download.js  one-time model download: Hugging Face only, redirects checked, checksum verified
src/main/paths.js     Electron-free user-data / models folder lookup (shared with scripts)
src/main/wav.js       16-bit mono WAV encoder
src/main/cleanup.js   rule-based cleanup, optional local-LLM pass, snippets
src/main/inject.js    clipboard + synthesised paste, clipboard restore
src/main/activeApp.js frontmost-app name for tone hints (macOS only for now)
src/main/settings.js  settings store (plain JSON, no secrets exist)
src/renderer/         recorder (hidden; mic → 16 kHz WAV), overlay pill, settings UI
src/types.d.ts        shared JSDoc types (SttBackend, Settings, …)
```

## Test

```sh
npm test                                      # unit tests (hotkeys, session state machine, per-language cleanup, clipboard insert, loopback guard, mock local LLM)
npm run typecheck                             # tsc over the JS sources (JSDoc types in src/types.d.ts); no build step
node scripts/e2e.js turbo                     # macOS: `say` speech → whisper-server → cleanup, incl. silence check
npx electron scripts/selftest-recorder.js     # real recorder code → WAV → whisper, no mic needed
```

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). The one hard rule: no data leaves the device. Please report security problems privately, as described in [SECURITY.md](SECURITY.md). Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md). Changes are tracked in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE) © 2026 Julian Capilla. The models Voxa downloads are separate works under their own licenses: OpenAI Whisper (MIT, via whisper.cpp GGML conversions) and Silero VAD (MIT).
