// Shared shapes used by JSDoc annotations across main, preload and renderer.
// Global declarations only — no runtime code. Checked by `npm run typecheck`.

type Snippet = { trigger: string; text: string };

type Settings = {
  hotkey: string[]; // uiohook key names, see hotkey.js PRESETS
  language: string; // "auto" or an ISO code such as "es"
  stt: { model: string; binary: string };
  cleanup: { mode: 'rules' | 'local-llm'; baseUrl: string; model: string };
  dictionary: string[];
  snippets: Snippet[];
};

// What clean() actually reads; lets tests pass a minimal object.
type CleanSettings = {
  language?: string;
  cleanup: { mode: string; baseUrl?: string; model?: string };
  dictionary: string[];
  snippets: Snippet[];
};

type SttModel = { file: string; url: string; note: string };

// What index.js needs from a speech engine. WhisperServer (loopback child process) is the only
// implementation today; an in-process ONNX engine slots in behind this (docs/LINUX.md, L1).
interface SttBackend {
  /** Load the model. Idempotent; resolves when transcribe() can run without a cold start. */
  start(): Promise<void>;
  /** wav: 16 kHz mono 16-bit PCM. language is what the engine detected, by English name ("spanish"). */
  transcribeDetailed(
    wav: Buffer,
    opts?: { language?: string; prompt?: string; signal?: AbortSignal },
  ): Promise<{ text: string; language: string | null }>;
  /** Release the model / kill the child. A later start() or transcribe() reloads it. */
  stop(): void;
}

type EngineStatus ={ binary: string | null; models: Record<string, boolean>; vad: boolean };

// Model download progress; total is 0 when the server didn't say.
type DownloadProgress = { received: number; total: number };

// The overlay pill's states.
type Status = 'idle' | 'listening' | 'processing' | 'done' | 'error';

// main → recorder window
type RecCommand = { cmd: 'start' } | { cmd: 'stop'; discard: boolean };

// The API exposed to renderer windows by preload.js.
interface VoxaApi {
  onRecCommand(cb: (msg: RecCommand) => void): void;
  sendAudio(buf: ArrayBuffer): void;
  sendRecEmpty(): void;
  sendRecError(msg: string): void;
  onStatus(cb: (msg: { status: Status; message: string }) => void): void;
  getSettings(): Promise<{ settings: Settings; presets: Record<string, string[]>; models: Record<string, SttModel>; engine: EngineStatus }>;
  saveSettings(s: Omit<Settings, never>): Promise<{ settings: Settings; engine: EngineStatus }>;
  /** Downloads the named model (and the VAD model if missing). Rejects if cancelled or failed. */
  downloadModel(name: string): Promise<EngineStatus>;
  cancelDownload(): void;
  onDownloadProgress(cb: (msg: DownloadProgress & { file: string }) => void): void;
}

interface Window {
  voxa: VoxaApi;
}
