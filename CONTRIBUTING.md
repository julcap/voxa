# Contributing to Voxa

Thanks for your interest. Voxa is small and early, so the best first step is to open an issue and describe what you'd like to change before writing a lot of code.

## The one rule: nothing leaves the device

Audio, transcripts and settings must never be sent anywhere. No cloud speech or LLM services, accounts, telemetry or crash reporting. Every network request goes through `localFetch` in [src/main/net.js](src/main/net.js), which only allows loopback hosts. The only permitted outbound use is the one-time download of open model weights. Pull requests that add other network access will not be merged.

## Development setup

You need Node.js 22 or newer (see `.nvmrc`).

```sh
git clone https://github.com/julcap/voxa.git
cd voxa
nvm use
npm install
npm run model -- base     # small model, enough for development
npm start
```

You also need a `whisper-server` binary from [whisper.cpp](https://github.com/ggml-org/whisper.cpp) (`brew install whisper-cpp` on macOS). See the [README](README.md) for platform notes.

## Before you open a pull request

```sh
npm run typecheck
npm test
```

Both must pass; CI runs them on every pull request.

- Keep changes focused: one topic per pull request.
- Add or update tests when you change behaviour. The dictation state machine, cleanup rules, hotkey matching, clipboard insertion and the network guard are all unit tested without Electron.
- Match the surrounding style: plain JavaScript (CommonJS) with JSDoc types, shared types in [src/types.d.ts](src/types.d.ts), two-space indentation, single quotes. `.editorconfig` covers the basics.
- Update [CHANGELOG.md](CHANGELOG.md) under "Unreleased" for user-visible changes.
- Commit messages: a short imperative summary line, then a body explaining why if it isn't obvious.

## Where to help

The [roadmap](docs/ROADMAP.md) and the [Linux plan](docs/LINUX.md) list what's planned. Testing on Linux desktops (X11 and Wayland) and on Windows is especially useful, since development happens on macOS.

## Reporting bugs and security issues

Use the issue templates for bugs and feature requests. For security problems, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

By contributing you agree that your work is released under the [MIT license](LICENSE) and that you will follow the [Code of Conduct](CODE_OF_CONDUCT.md).
