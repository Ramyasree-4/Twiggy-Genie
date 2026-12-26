export interface SpeechResultEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}

export interface SpeechRecognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export function speechConstructor(scope: unknown): (new () => SpeechRecognizer) | undefined {
  const browser = scope as { SpeechRecognition?: new () => SpeechRecognizer; webkitSpeechRecognition?: new () => SpeechRecognizer };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

export function finalTranscript(event: SpeechResultEvent): string {
  const parts: string[] = [];
  for (let i = event.resultIndex; i < event.results.length; i++) {
    if (event.results[i].isFinal) parts.push(event.results[i][0].transcript.trim());
  }
  return parts.filter(Boolean).join(' ');
}
