# Wispr Flow — what it is and what it does

Wispr Flow is a system-wide AI dictation tool. You hold a hotkey, speak, and polished text is inserted at the cursor in **any** app. The product's promise is "4× faster than typing" (~220 wpm speaking vs ~45 wpm typing), and the differentiator versus OS dictation is the **AI cleanup layer**: it turns messy speech into text that reads as if you typed it.

Sources: wisprflow.ai, its privacy/data-controls pages, and several 2026 reviews (tl;dv, efficient.app, Zack Proser, Letterly, Voibe, LumeVoice).

## How it works (architecture)

1. **Trigger** – push-to-talk (hold key, speak, release) or hands-free (double-tap / separate shortcut starts, same stops). Default is Fn on Mac; customisable.
2. **Capture** – microphone audio while the trigger is active.
3. **Cloud transcription** – *always* in the cloud (no offline mode) for accuracy and low latency.
4. **LLM cleanup** – an LLM pass removes fillers, resolves self-corrections, fixes punctuation/casing, applies the personal dictionary, and adapts tone using **context**: the active app's name (formal in email, casual in chat) and, if "Context Awareness" is on, text around the cursor.
5. **Insertion** – text is inserted into the focused field (accessibility APIs / paste).

## Feature inventory

| Area | Feature | Voxa v0.1 |
|---|---|---|
| Input | Push-to-talk hotkey | ✅ |
| Input | Hands-free / toggle mode | ⬜ M1 |
| Input | Whisper Mode (quiet, low-volume speech) | ⬜ M3 (STT tuning + gain) |
| Input | Custom hotkey (incl. Fn on Mac) | ◐ presets; Fn needs native code (M1) |
| Accuracy | 100+ languages, auto-detect, code-switching | ✅ Whisper large-v3-turbo, on-device |
| Accuracy | Accent robustness | ✅ inherited from Whisper |
| Cleanup | Filler removal, punctuation, casing | ✅ local rules (+ optional local LLM) |
| Cleanup | Self-correction ("4pm, no, 5pm") | ◐ needs local LLM mode |
| Cleanup | Auto-formatting (lists, paragraphs) | ◐ prompt-level |
| Context | Per-app tone / writing styles | ◐ app name (macOS only) |
| Context | Context awareness (text around cursor) | ⬜ M3 |
| Personalisation | Personal dictionary (manual) | ✅ biases STT prompt + cleanup |
| Personalisation | Dictionary auto-learn from your edits | ⬜ M3 |
| Personalisation | Snippets (say trigger → expands) | ✅ |
| Editing | **Command Mode** – select text, speak an instruction ("make this shorter") | ⬜ M2 |
| Editing | Voice commands ("new line", "delete that") | ⬜ M2 |
| UX | Floating status pill, tray/menu-bar app | ✅ |
| UX | History of transcripts | ◐ last transcript only |
| UX | Sync settings/dictionary/snippets across devices | ⬜ M5 (needs backend) |
| Platforms | Mac, Windows, iOS, Android | Mac/Win/Linux desktop; mobile out of scope |
| Business | Free tier 2,000 words/wk; Pro ~$12/mo annual; Teams; Enterprise (SSO, audit logs) | ⬜ post-MVP |
| Privacy | SOC 2 / HIPAA / ISO 27001; no training on your data | ✅ stronger by construction: nothing leaves the device |
| Adjacent | Notetaker (meeting notes) | out of scope |

## Where Voxa differs (a hard requirement)

Wispr Flow is cloud-only, and its privacy record has drawn criticism (reviewers cite context-capture concerns). **Voxa is local-only by requirement**: on-device Whisper, optional on-device LLM, no accounts, no telemetry, and a code-level guard that blocks non-loopback network access. The tradeoff is that accuracy and latency depend on the user's hardware and the bundled model.

## Known hard parts (from the research)

- Text insertion reliability across apps (terminals, Electron apps, password fields, remote desktops).
- Latency: reviewers treat sub-second time-to-text as the bar. Streaming STT and keeping the audio pipeline warm are the levers.
- Whisper hallucinations on silence/noise ("Thank you."): needs VAD before sending audio.
- macOS Fn key and Wayland global hooks require platform-specific native code.
