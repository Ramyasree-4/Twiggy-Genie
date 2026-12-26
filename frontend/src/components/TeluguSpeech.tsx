import { useEffect, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { teluguVoice } from '../utils/teluguTranslation';

export function TeluguSpeech({ text }: { text: string }) {
  const [available, setAvailable] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const update = () => setAvailable(Boolean(teluguVoice(window.speechSynthesis.getVoices())));
    update(); window.speechSynthesis.addEventListener('voiceschanged', update);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', update);
  }, []);
  const speak = () => {
    const voice = teluguVoice(window.speechSynthesis.getVoices());
    if (!voice) { setMessage('Telugu voice is unavailable on this device. Read the text above.'); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.replace(/\*\*/g, ''));
    utterance.voice = voice; utterance.lang = voice.lang;
    utterance.onerror = () => setMessage('Speech output failed. The text remains available.');
    window.speechSynthesis.speak(utterance); setMessage('');
  };
  return <div className="text-xs text-[#E8D9C5]">{available
    ? <button type="button" onClick={speak} className="inline-flex items-center gap-1"><Volume2 size={15} /> తెలుగు వినండి</button>
    : <span>Telugu speech output is unavailable on this device. Text remains available.</span>}
    {message && <p role="status">{message}</p>}
  </div>;
}
