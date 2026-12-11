import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Upload, X, Volume2 } from 'lucide-react';
import { api } from '../api/client';
import { convertAudioFileToWav } from '../utils/audioWav';

const VOICE_LANGS = [
  { code: 'ur-PK', label: 'Urdu' },
  { code: 'en-PK', label: 'English' },
];

/**
 * Dual voice input for OrderPilot:
 * 1. "Speak Order" — live microphone dictation for walk-in / phone-call orders.
 * 2. "Upload Voice Note" — upload a WhatsApp audio note (.ogg/.opus/.mp3/.m4a/.wav),
 *    play it inline, and transcribe it directly into the customer message box.
 */
export default function VoiceInputButton({ onTranscript, onError, disabled = false }) {
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceLang, setVoiceLang] = useState('ur-PK');
  const [interimText, setInterimText] = useState('');
  const [uploadedAudio, setUploadedAudio] = useState(null); // { name, url }

  const recognitionRef = useRef(null);
  const fileInputRef = useRef(null);
  const audioUrlRef = useRef(null);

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
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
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
        'Live dictation requires Chrome or Edge. You can still upload a WhatsApp voice note or type the message.'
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
          'Microphone access was blocked. Allow microphone permission in Chrome to speak an order.'
        );
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        onError?.('Could not capture voice. Please try speaking again or type the message.');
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

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    onError?.('');
    setTranscribing(true);

    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
    }
    const objectUrl = URL.createObjectURL(file);
    audioUrlRef.current = objectUrl;
    setUploadedAudio({ name: file.name, url: objectUrl });

    try {
      const wavBlob = await convertAudioFileToWav(file);
      const data = await api.transcribeVoice(wavBlob, voiceLang);
      if (data?.text) {
        onTranscript?.(data.text);
      }
    } catch (err) {
      onError?.(err.message || 'Could not transcribe the uploaded voice note.');
    } finally {
      setTranscribing(false);
    }
  }

  function clearUploadedAudio() {
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setUploadedAudio(null);
  }

  return (
    <div className="space-y-2">
      <div className="inline-flex flex-wrap items-center gap-2">
        {/* Language Toggle */}
        <div
          className="inline-flex rounded-xl border border-line bg-paper p-0.5 text-[11px] font-semibold"
          role="group"
          aria-label="Voice language"
        >
          {VOICE_LANGS.map((item) => (
            <button
              key={item.code}
              type="button"
              disabled={listening || transcribing || disabled}
              onClick={() => setVoiceLang(item.code)}
              className={`px-2 py-1 rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
                voiceLang === item.code ? 'bg-card text-ink shadow-2xs' : 'text-ink-3'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* 1. Owner Live Dictation */}
        <button
          type="button"
          disabled={transcribing || disabled}
          onClick={listening ? stopListening : startListening}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 ${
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
              <span>Speak Order</span>
            </>
          )}
        </button>

        {/* 2. Upload WhatsApp Voice Note */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".ogg,.opus,.mp3,.m4a,.wav,.webm,audio/*"
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          type="button"
          disabled={listening || transcribing || disabled}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-paper hover:bg-paper-2 px-3 py-2 text-xs font-semibold text-ink transition-all cursor-pointer disabled:opacity-50"
        >
          <Upload className="w-3.5 h-3.5 text-ok" strokeWidth={2} />
          <span>{transcribing ? 'Transcribing...' : 'Upload Voice Note'}</span>
        </button>
      </div>

      {/* Live Interim Dictation Preview */}
      {listening && interimText && (
        <p dir="auto" className="font-urdu text-xs text-ink-2">
          {interimText}
        </p>
      )}

      {/* Uploaded WhatsApp Voice Note Inline Player */}
      {uploadedAudio && (
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-line bg-paper px-3 py-2 text-xs animate-fade-up">
          <Volume2 className="w-4 h-4 text-brand shrink-0" />
          <span className="font-medium text-ink truncate max-w-[160px]">
            {uploadedAudio.name}
          </span>
          <audio controls src={uploadedAudio.url} className="h-7 max-w-[200px]" />
          <button
            type="button"
            onClick={clearUploadedAudio}
            className="ml-auto p-1 rounded-md text-ink-3 hover:text-danger hover:bg-danger-soft transition-colors"
            aria-label="Remove voice note"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
