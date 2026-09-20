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

type EngineStatus = { binary: string | null; models: Record<string, boolean>; vad: boolean };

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
}

interface Window {
  voxa: VoxaApi;
}
