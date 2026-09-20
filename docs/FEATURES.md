# Voxa features

Voxa is system-wide dictation that runs entirely on your machine. You hold a hotkey, speak, and polished text is inserted at the cursor in **any** app. What separates it from plain OS dictation is the cleanup layer: it turns messy speech into text that reads as if you typed it.

## How it works

1. **Trigger**: push-to-talk (hold a key, speak, release). Hands-free / toggle mode is planned.
2. **Capture**: microphone audio while the trigger is held, converted to 16 kHz mono.
3. **On-device transcription**: whisper.cpp with a Silero VAD in front, so silence is never sent to the model.
4. **Cleanup**: removes fillers, fixes punctuation and casing, applies the personal dictionary and snippets, and adapts tone to the active app. Rules by default, with an optional local LLM pass.
5. **Insertion**: text is pasted into the focused field and the previous clipboard is restored.

## Feature status

| Area | Feature | v0.1 |
|---|---|---|
| Input | Push-to-talk hotkey | ✅ |
| Input | Hands-free / toggle mode | ⬜ M1 |
| Input | Whisper Mode (quiet, low-volume speech) | ⬜ M3 |
| Input | Custom hotkey (incl. Fn on Mac) | ◐ presets; Fn needs native code (M1) |
| Accuracy | 100+ languages, auto-detect, code-switching | ✅ Whisper large-v3-turbo, on-device |
| Cleanup | Filler removal, punctuation, casing (per language) | ✅ local rules (+ optional local LLM) |
| Cleanup | Self-correction ("4pm, no, 5pm") | ◐ needs local LLM mode |
| Cleanup | Auto-formatting (lists, paragraphs) | ◐ prompt-level |
| Context | Per-app tone | ◐ app name (macOS only) |
| Context | Text around the cursor | ⬜ M3 |
| Personalisation | Personal dictionary (manual) | ✅ biases STT prompt + cleanup |
| Personalisation | Dictionary auto-learn from your edits | ⬜ M3 |
| Personalisation | Snippets (say trigger → expands) | ✅ |
| Editing | Command Mode: select text, speak an instruction ("make this shorter") | ⬜ M2 |
| Editing | Voice commands ("new line", "scratch that") | ⬜ M2 |
| UX | Floating status pill, tray / menu-bar app | ✅ |
| UX | Transcript history | ◐ last transcript only |
| Platforms | macOS, Windows, Linux desktop | ◐ macOS is the daily driver; Linux plan in [LINUX.md](LINUX.md) |
| Privacy | No accounts, telemetry or cloud calls | ✅ by construction, enforced in code |

## Local-only by requirement

Audio, transcripts and settings never leave the device: on-device Whisper, an optional on-device LLM, no accounts, no telemetry, and a code-level guard that blocks non-loopback network access. The tradeoff is that accuracy and latency depend on the user's hardware and the model they choose.

## Known hard parts

- Text insertion reliability across apps (terminals, Electron apps, password fields, remote desktops).
- Latency: sub-second time-to-text is the bar. Streaming STT and keeping the audio pipeline warm are the levers.
- Whisper hallucinations on silence and noise ("Thank you."): needs VAD before the audio reaches the model.
- The macOS Fn key and Wayland global hooks require platform-specific native code.
