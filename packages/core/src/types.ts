export type Site = 'youtube' | 'bilibili';

export type CueStatus = 'idle' | 'loading' | 'error';

export interface CueWord {
  text: string;
  start: number;
  end: number;
  /** Render a single space before this token when true. */
  spaceBefore?: boolean;
}

export interface Cue {
  id: string;
  start: number;
  end: number;
  text: string;
  words?: CueWord[];
  translation?: string;
  translating?: CueStatus;
}

export interface Track {
  id: string;
  language: string;
  label: string;
  kind: 'cc' | 'asr';
  translatable: boolean;
  /** 播放器运行时字幕地址（含 PoToken / 签名），由 provider 填充。 */
  url?: string;
}

export interface VideoContext {
  site: Site;
  videoId: string;
  cid?: string;
  url: string;
}

export interface CaptionProvider {
  readonly site: Site;
  match(url: URL): boolean;
  onNavigate(cb: (ctx: VideoContext) => void): () => void;
  listTracks(ctx: VideoContext): Promise<Track[]>;
  fetchCues(ctx: VideoContext, track: Track): Promise<Cue[]>;
}

export interface PlayerAdapter {
  getTime(): number;
  getDuration(): number;
  isPaused(): boolean;
  getRate(): number;
  seek(t: number): void;
  play(): void;
  pause(): void;
  setRate(r: number): void;
  onTick(cb: (t: number) => void): () => void;
  onFullscreenChange(cb: () => void): () => void;
}

export type TranslationEngineId =
  | 'google'
  | 'chrome-builtin'
  | 'deepl'
  | 'azure'
  | 'openai'
  | 'libretranslate'
  | 'custom';

export type EngineAvailability = 'ready' | 'needs-setup' | 'unavailable';

export interface TranslationEngine {
  id: TranslationEngineId;
  runtime: 'page' | 'background';
  availability(): Promise<EngineAvailability>;
  translate(
    req: { texts: string[]; source: string; target: string },
    o?: { signal?: AbortSignal },
  ): Promise<string[]>;
}
