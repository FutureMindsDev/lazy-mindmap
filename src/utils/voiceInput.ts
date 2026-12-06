export interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results: SpeechRecognitionResultListLike;
}

export interface SpeechRecognitionErrorEventLike {
  error?: string;
  message?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives?: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

export type SpeechRecognitionCtorLike = new () => SpeechRecognitionLike;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionCtorLike;
  webkitSpeechRecognition?: SpeechRecognitionCtorLike;
}

const PREFERRED_AUDIO_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/ogg",
] as const;

export function getSpeechRecognitionCtor(win?: Window | null): SpeechRecognitionCtorLike | null {
  const target = (win ?? (typeof window !== "undefined" ? window : null)) as WindowWithSpeech | null;
  if (!target) return null;
  return target.SpeechRecognition || target.webkitSpeechRecognition || null;
}

export function isWebSpeechSupported(win?: Window | null): boolean {
  return getSpeechRecognitionCtor(win) !== null;
}

export function isMediaRecorderSupported(
  win?: Window | null,
  nav?: Navigator | null
): boolean {
  const targetWin = win ?? (typeof window !== "undefined" ? window : null);
  const targetNav = nav ?? (typeof navigator !== "undefined" ? navigator : null);
  if (!targetWin || !targetNav) return false;
  return (
    typeof (targetWin as unknown as { MediaRecorder?: unknown }).MediaRecorder === "function" &&
    typeof targetNav.mediaDevices?.getUserMedia === "function"
  );
}

export function pickPreferredAudioMimeType(
  isTypeSupported?: (mime: string) => boolean
): string {
  const checker =
    isTypeSupported ??
    (typeof MediaRecorder !== "undefined" && typeof MediaRecorder.isTypeSupported === "function"
      ? (mime: string) => MediaRecorder.isTypeSupported(mime)
      : undefined);

  if (!checker) return "";
  for (const mime of PREFERRED_AUDIO_MIME_TYPES) {
    try {
      if (checker(mime)) return mime;
    } catch {
      // Ignore probe errors
    }
  }
  return "";
}

export function audioExtensionForMime(mime: string): string {
  const lower = (mime || "").toLowerCase();
  if (lower.includes("mp4") || lower.includes("m4a") || lower.includes("aac")) return "m4a";
  if (lower.includes("ogg")) return "ogg";
  if (lower.includes("wav")) return "wav";
  if (lower.includes("mpeg") || lower.includes("mp3")) return "mp3";
  return "webm";
}

export function mergeVoiceTranscript(existing: string, spoken: string): string {
  const cleanSpoken = (spoken || "").trim();
  if (!cleanSpoken) return existing;
  if (!existing || !existing.trim()) return cleanSpoken;
  return /\s$/.test(existing) ? `${existing}${cleanSpoken}` : `${existing} ${cleanSpoken}`;
}
