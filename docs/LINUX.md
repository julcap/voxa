# Linux plan (Electron app)

Written 2026-09-21. Status: plan, with the STT interface, engine build and model download in place (see below); nothing Linux-specific is tested yet. The Mac app is a separate native project ([julcap/voxa-mac](https://github.com/julcap/voxa-mac)); this Electron app is the cross-platform build, so Linux is where it needs to be finished.

## What "no external servers" means here

Interpreted as: **everything ships inside the app.** No cloud (already true), and also no separately installed daemons: no Ollama, no `brew install whisper-cpp`, no `whisper-server` the user must find, no loopback HTTP. *Confirm this reading:* if you only meant "nothing leaves the machine", then the current loopback `whisper-server` design already satisfies it and only packaging is missing.

## Where the prototype falls short on Linux today

| Area | Today | Problem |
|---|---|---|
| Speech engine | Spawns `whisper-server` over loopback HTTP; binary must be on PATH | Not bundled, a separate server process, no Linux build shipped |
| Hotkey | `uiohook-napi` | X11 only. On Wayland it sees nothing outside XWayland windows |
| Insertion | `xdotool key ctrl+v` | External binary; X11 only. Wayland needs `wtype`/ydotool or a portal |
| Active app | macOS only (`osascript`) | Returns null on Linux, so no tone hints |
| LLM cleanup | Needs Ollama | An external server |
| Packaging | None | No electron-builder, no AppImage/deb, no autostart entry |
| Tray | Electron `Tray` | GNOME needs the AppIndicator extension to show it |

## Recommended engine: in-process ONNX, no server

Use **sherpa-onnx's Node addon** with the **Parakeet TDT v3 int8** ONNX model (published by the sherpa-onnx project, about 640 MB: encoder 622 MB, decoder 12 MB, joiner 6 MB). The same runtime also loads Whisper ONNX models for languages Parakeet doesn't cover.

- Runs on CPU on Linux x64 and arm64, with prebuilt binaries via npm. **No server**: it is a native addon called from a `utilityProcess` (so inference never blocks the main process), talking over a `MessagePort`, not a socket.
- Gives the Electron and Mac apps the **same Parakeet weights**, so accuracy is comparable across platforms.
- **Verify first (Spike L0):** (1) Parakeet v3 int8 latency on a typical laptop CPU for a 10 s clip; a Node issue was reported for the older v2 int8 model on Node, so check that v3 works; (2) that the addon loads under Electron 44's ABI; (3) resident RAM.
- **Fallback if L0 fails:** bundle a per-arch `whisper-server` (CPU/Vulkan) inside `resources/bin`. It is still a loopback child process, but it ships in the app and needs nothing installed. `findBinary()` already checks `process.resourcesPath/bin` first.

The engine goes behind the same small interface the Mac app uses (`transcribe(pcm, {language, prompt}) → text`), so `index.js` does not care which backend runs.

## Hotkeys: the hard part

| Session | Approach | Limits |
|---|---|---|
| X11 | Keep `uiohook-napi` | Works, hold-to-talk included |
| Wayland (GNOME/KDE) | XDG **GlobalShortcuts portal** | Currently delivers activation but not reliably key *release*, so hold-to-talk isn't dependable; Electron's `globalShortcut` has no portal fallback, so we would talk to the portal ourselves over D-Bus. **Use toggle mode** (press to start, press to stop) here |
| Wayland (wlroots: Sway, Hyprland) | Portal not implemented there | evdev reader (needs the user in the `input` group or a udev rule) or a compositor keybinding that calls a small `voxa --toggle` command |

Ship **toggle mode** in the app first (it is already ROADMAP M1: "hands-free / toggle"), because it is the only mode that works everywhere.

## Text insertion

| Session | Approach |
|---|---|
| X11 | Bundle a tiny XTest binding (native addon) instead of shelling to `xdotool`; keep `xdotool` as a fallback |
| Wayland | Portal `RemoteDesktop` keyboard injection (one-time permission prompt), else `wtype`/ydotool if present, else **copy to clipboard and show "press Ctrl+V"** in the pill: never lose the text |

Also: terminal-aware paste (Ctrl+Shift+V) via window-class detection on X11.

## LLM cleanup without Ollama

Default stays **rules only**. For the optional LLM pass, use an in-process llama.cpp binding (e.g. `node-llama-cpp`) loading a small GGUF from the models folder, inside the same `utilityProcess` pattern. The Ollama URL setting stays as an advanced option for people who already run it.

## Packaging

- `electron-builder`: AppImage (x64, arm64) and `.deb`; `.rpm` if wanted.
- Model download on first run through the existing loopback-guarded flow; only the model host is contacted, once.
- Autostart via a `~/.config/autostart/voxa.desktop` entry, opt-in.
- Document the AppIndicator requirement for the tray on stock GNOME.
- AppImage sandbox note: Chromium's SUID sandbox helper isn't usable from an AppImage on many distros; test with and without `--no-sandbox` and document the trade-off.

## Work breakdown

| Step | Deliverable | Size |
|---|---|---|
| L0 | Spike: sherpa-onnx + Parakeet v3 int8 in Electron, in a `utilityProcess`; latency and RAM on a real Linux laptop | S |
| L1 | STT backend interface; replace the HTTP `WhisperServer` path with the in-process engine (keep `whisper-server` as a fallback backend) | M |
| L2 | Toggle mode + the X11 hold-to-talk path; XTest insertion; active-window name via X11 | M |
| L3 | Wayland: GlobalShortcuts portal (toggle), RemoteDesktop insertion, clipboard fallback | M–L |
| L4 | electron-builder AppImage/deb, autostart, first-run model download UI | M |
| L5 | Optional in-process LLM (llama.cpp binding) | M |
| L6 | Test matrix: Ubuntu 24.04 (GNOME, X11 and Wayland), Fedora (KDE Plasma Wayland), one wlroots compositor | M |

The three bugs found in the v0.1 review (the `busy` lock-up, language-blind filler removal, the overlay flash race) affected every platform and were fixed before L1 (**done 2026-09-21**): the state logic now lives in `src/main/session.js` with watchdogs, and cleanup rules are per language using the language Whisper detects.

**L1, first half done (2026-09-21):** `SttBackend` (in `src/types.d.ts`) is the contract `index.js` depends on, and `createBackend()` in `stt.js` is the one place that picks the engine. `WhisperServer` is the only implementation. The interface still takes a WAV `Buffer`; if the ONNX engine wants raw Float32, change it when L0 shows what it needs. Remaining for L1: the in-process engine itself, which is blocked on L0.

**Packaging groundwork, done 2026-09-21:** the app no longer needs a separately installed engine or a developer command to get a model. `npm run build:engine` (`scripts/build-whisper-server.sh`) builds a portable static CPU-only `whisper-server` into `build/bin`, which `findBinary()` checks after `resources/bin`. Settings has a Download button backed by `src/main/download.js`. Verified on macOS (build, self-contained binary, end-to-end transcription); the Linux branch of the build script (static libstdc++) and the download UI in a real window are **not yet tested on Linux**. Still to do for a release: electron-builder config bundling the binary into `resources/bin`, AppImage/deb targets, a CI release workflow that builds the engine per arch (x64 and arm64 build natively on their own runners).

## TypeScript

Step 1 is in place (2026-09-21): `tsconfig.json` runs `tsc` with `checkJs` over the plain-JS sources, using JSDoc and the shared types in `src/types.d.ts`; run `npm run typecheck`. Step 2 is to convert to real `.ts` at the start of **L1** (STT backend interface), when packaging needs a build step anyway.

## Testing note

Development happens on a Mac, so Linux testing needs a VM: UTM/QEMU on Apple Silicon runs **aarch64** Ubuntu and Fedora well, which covers the arm64 build. x64-specific behaviour needs a real x64 machine or CI. Wayland/X11 session switching works inside the VM at the login screen. Global-hotkey and insertion behaviour differs per desktop environment, so budget real time for L6.
