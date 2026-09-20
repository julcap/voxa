# Security policy

## Supported versions

Voxa is pre-1.0. Only the latest commit on `main` receives fixes.

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Use GitHub's private reporting instead: go to the repository's **Security** tab and choose **Report a vulnerability**.

Include what you found, steps to reproduce, and the platform and version affected. You can expect an initial response within a week.

## What counts as a vulnerability here

Voxa's core promise is that no data leaves the device. These are in scope and treated as high severity:

- Any way to make the app send audio, transcripts or settings to a non-loopback host (a bypass of `localFetch` or the renderer network filter).
- Any outbound network access other than the one-time model download.
- Local privilege or file-access issues in how the app spawns `whisper-server`, reads models, or pastes text.
