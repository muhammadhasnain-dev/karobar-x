import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';

const VOICE_LANGS = [
  { code: 'ur-PK', label: 'Urdu' },
  { code: 'en-PK', label: 'English' },
];

/**
 * Browser-native Voice Note input (Web Speech API) for OrderPilot.
 * Transcribes spoken Urdu (ur-PK) or English (en-PK) directly into the
 * customer message box so the shopkeeper can review before analyzing.
 */
export default function VoiceInputButton({ onTranscript, onError, disabled = false }) {
  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState('ur-PK');
  const [interimText, setInterimText] = useState('');
  const recognitionRef = useRef(null);

  const SpeechRecognitionAPI =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore stop errors on unmount
        }
      }
    };
  }, []);

  function stopListening() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
    }
    setListening(false);
    setInterimText('');
  }

  function startListening() {
    if (!SpeechRecognitionAPI) {
      onError?.(
        'Voice input requires Chrome or Edge. You can still type or paste the message below.'
      );
      return;
    }

    onError?.('');
    const recognition = new SpeechRecognitionAPI();
    recognition.lang = voiceLang;
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setListening(true);
      setInterimText('');
    };

    recognition.onresult = (event) => {
      let finalChunk = '';
      let interimChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const transcript = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) {
          finalChunk += transcript;
        } else {
          interimChunk += transcript;
        }
      }
      setInterimText(interimChunk.trim());
      if (finalChunk.trim()) {
        onTranscript?.(finalChunk.trim());
      }
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed') {
        onError?.(
          'Microphone access was blocked. Allow microphone permission in Chrome to use voice notes.'
        );
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        onError?.('Could not capture voice note. Please try speaking again or type the message.');
      }
      setListening(false);
      setInterimText('');
    };

    recognition.onend = () => {
      setListening(false);
      setInterimText('');
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      onError?.('Could not start microphone. Please try again.');
      setListening(false);
    }
  }

  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      {/* Language Toggle */}
      <div
        className="inline-flex rounded-xl border border-line bg-paper p-0.5 text-[11px] font-semibold"
        role="group"
        aria-label="Voice note language"
      >
        {VOICE_LANGS.map((item) => (
          <button
            key={item.code}
            type="button"
            disabled={listening || disabled}
            onClick={() => setVoiceLang(item.code)}
            className={`px-2 py-1 rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
              voiceLang === item.code ? 'bg-card text-ink shadow-2xs' : 'text-ink-3'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Record / Stop Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={listening ? stopListening : startListening}
        className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 ${
          listening
            ? 'border-danger-line bg-danger-soft text-danger'
            : 'border-line bg-paper hover:bg-paper-2 text-ink'
        }`}
      >
        {listening ? (
          <>
            <span className="w-2 h-2 rounded-full bg-danger animate-ping" />
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Stop</span>
          </>
        ) : (
          <>
            <Mic className="w-3.5 h-3.5 text-brand" strokeWidth={2} />
            <span>Voice Note</span>
          </>
        )}
      </button>

      {listening && interimText && (
        <span dir="auto" className="font-urdu text-xs text-ink-2 max-w-[220px] truncate">
          {interimText}
        </span>
      )}
    </div>
  );
}
