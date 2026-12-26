import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { finalTranscript, speechConstructor, SpeechRecognizer } from '../utils/speechRecognition';

export function VoiceInput({ onTranscript, disabled, language, onLanguage }: { onTranscript: (text: string) => void; disabled: boolean; language: string; onLanguage: (language: string) => void }) {
  const recognition = useRef<SpeechRecognizer | null>(null);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState('');
  const Constructor = typeof window !== 'undefined' ? speechConstructor(window) : undefined;
  useEffect(() => () => { recognition.current?.abort(); recognition.current = null; }, []);
  const toggle = () => {
    if (listening) { recognition.current?.stop(); return; }
    if (!Constructor) return;
    const instance = new Constructor();
    instance.lang = language; instance.continuous = false; instance.interimResults = false;
    instance.onresult = event => { const text = finalTranscript(event); if (text) { onTranscript(text); setMessage('Review the transcript before sending.'); } };
    instance.onerror = event => { setMessage(`Voice input unavailable (${event.error}). You can still type.`); setListening(false); };
    instance.onend = () => { setListening(false); recognition.current = null; };
    recognition.current = instance; setMessage('');
    try { instance.start(); setListening(true); }
    catch { recognition.current = null; setListening(false); setMessage('Could not start microphone. Check browser permissions.'); }
  };
  return <div className="flex flex-wrap items-center gap-2 text-xs text-[#E8D9C5]">
    {Constructor ? <button type="button" disabled={disabled} onClick={toggle} className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-2 py-1" aria-label={listening ? 'Stop listening' : 'Start voice input'}>
      {listening ? <MicOff size={16} /> : <Mic size={16} />}{listening ? 'Stop' : 'Voice'}</button>
      : <span>Voice input is unavailable in this browser. Type your request below.</span>}
      <select aria-label="Voice and response language" value={language} disabled={listening} onChange={e => onLanguage(e.target.value)} className="rounded bg-[#26201C] p-1">
        <option value="en-IN">English (India)</option><option value="hi-IN">Hindi (India)</option><option value="te-IN">Telugu (తెలుగు)</option>
      </select>
    {message && <span role="status">{message}</span>}
  </div>;
}
