import { Language } from '../types';
import { ApiService } from '../services/api';

let cachedVoiceStatus: {
  voiceEngine: string;
  geminiConfigured: boolean;
  checkedAt: number;
} | null = null;

export async function getVoiceCapabilities(forceRefresh = false): Promise<{
  voiceEngine: string;
  geminiConfigured: boolean;
}> {
  if (!forceRefresh && cachedVoiceStatus && Date.now() - cachedVoiceStatus.checkedAt < 60_000) {
    return {
      voiceEngine: cachedVoiceStatus.voiceEngine,
      geminiConfigured: cachedVoiceStatus.geminiConfigured
    };
  }

  const res = await ApiService.getVoiceStatus();
  cachedVoiceStatus = {
    voiceEngine: res?.voiceEngine || 'web-speech',
    geminiConfigured: Boolean(res?.geminiConfigured),
    checkedAt: Date.now()
  };
  return {
    voiceEngine: cachedVoiceStatus.voiceEngine,
    geminiConfigured: cachedVoiceStatus.geminiConfigured
  };
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

function selectRegionalVoice(language: Language): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const targetLocale = language === 'hi' ? 'hi-in' : language === 'gu' ? 'gu-in' : 'en-in';
  const targetPrefix = language === 'hi' ? 'hi' : language === 'gu' ? 'gu' : 'en';

  return (
    voices.find((v) => v.lang.toLowerCase() === targetLocale) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix)) ||
    null
  );
}

// 100% Free zero-key spoken output using Browser Web Speech Synthesis (gu-IN / hi-IN / en-IN)
export const speakText = async (
  text: string,
  language: Language = 'en'
): Promise<'web-speech'> => {
  stopSpeaking();

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    console.warn('Text-to-speech not supported in this browser.');
    return 'web-speech';
  }

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = language === 'hi' ? 'hi-IN' : language === 'gu' ? 'gu-IN' : 'en-IN';
  const matchedVoice = selectRegionalVoice(language);
  if (matchedVoice) {
    utterance.voice = matchedVoice;
  }

  utterance.rate = 0.9;
  utterance.pitch = 1.0;
  window.speechSynthesis.speak(utterance);
  return 'web-speech';
};

// Encode PCM float32 audio buffer to 16kHz 16-bit mono WAV Base64 for Gemini Audio fallback ASR
function encodeWav16kBase64(samples: Float32Array, originalSampleRate: number): string {
  const targetRate = 16000;
  const ratio = originalSampleRate / targetRate;
  const newLength = Math.max(1, Math.round(samples.length / ratio));
  const resampled = new Float32Array(newLength);

  for (let i = 0; i < newLength; i++) {
    const idx = Math.min(samples.length - 1, Math.floor(i * ratio));
    resampled[i] = samples[idx];
  }

  const buffer = new ArrayBuffer(44 + resampled.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + resampled.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, resampled.length * 2, true);

  let offset = 44;
  for (let i = 0; i < resampled.length; i++) {
    const s = Math.max(-1, Math.min(1, resampled[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export class VoiceRecognition {
  private recognition: any = null;
  private isListening = false;
  private mediaRecorder: MediaRecorder | null = null;
  private mediaStream: MediaStream | null = null;
  private audioChunks: BlobPart[] = [];
  private language: Language;
  private onResult?: (text: string, provider?: 'gemini-audio' | 'web-speech') => void;
  private onError?: (err: any) => void;
  private usingGeminiRecorder = false;

  constructor(
    language: Language = 'en',
    onResult?: (text: string, provider?: 'gemini-audio' | 'web-speech') => void,
    onError?: (err: any) => void
  ) {
    this.language = language;
    this.onResult = onResult;
    this.onError = onError;

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (SpeechRecognition) {
      this.recognition = new SpeechRecognition();
      this.recognition.continuous = false;
      this.recognition.interimResults = false;
      this.recognition.lang =
        language === 'hi' ? 'hi-IN' : language === 'gu' ? 'gu-IN' : 'en-IN';

      this.recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        this.isListening = false;
        this.onResult?.(transcript, 'web-speech');
      };

      this.recognition.onerror = (event: any) => {
        this.isListening = false;
        this.onError?.(event);
      };

      this.recognition.onend = () => {
        this.isListening = false;
      };
    }
  }

  // Uses instant free Browser Web Speech API first, or Gemini Free Audio ASR if SpeechRecognition is unsupported
  public async startSmart(): Promise<'web-speech' | 'gemini-audio' | null> {
    if (this.recognition) {
      const started = this.start();
      if (started) return 'web-speech';
    }

    const caps = await getVoiceCapabilities();
    if (
      caps.geminiConfigured &&
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices?.getUserMedia &&
      typeof MediaRecorder !== 'undefined'
    ) {
      try {
        this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        this.audioChunks = [];
        this.mediaRecorder = new MediaRecorder(this.mediaStream);
        this.usingGeminiRecorder = true;
        this.isListening = true;

        this.mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) this.audioChunks.push(e.data);
        };

        this.mediaRecorder.onstop = async () => {
          try {
            const blob = new Blob(this.audioChunks, { type: this.mediaRecorder?.mimeType || 'audio/webm' });
            const arrayBuf = await blob.arrayBuffer();
            const audioCtx = new AudioContext();
            const decoded = await audioCtx.decodeAudioData(arrayBuf);
            const channelData = decoded.getChannelData(0);
            const wavBase64 = encodeWav16kBase64(channelData, decoded.sampleRate);
            await audioCtx.close();

            const asrRes = await ApiService.transcribeAudio(wavBase64, this.language, 'audio/wav');
            if (asrRes?.success && asrRes.transcript) {
              this.onResult?.(asrRes.transcript, 'gemini-audio');
            } else {
              this.onError?.(new Error(asrRes?.message || 'Gemini Audio ASR produced no transcript'));
            }
          } catch (err) {
            this.onError?.(err);
          } finally {
            this.cleanupMediaStream();
          }
        };

        this.mediaRecorder.start();
        return 'gemini-audio';
      } catch (err) {
        console.warn('[Voice] Gemini audio capture failed:', err);
        this.cleanupMediaStream();
      }
    }

    return null;
  }

  public start(): boolean {
    if (!this.recognition) return false;
    try {
      this.usingGeminiRecorder = false;
      this.recognition.start();
      this.isListening = true;
      return true;
    } catch (e) {
      console.warn('Speech recognition start failed', e);
      return false;
    }
  }

  public stop(): void {
    if (this.usingGeminiRecorder && this.mediaRecorder && this.isListening) {
      this.isListening = false;
      this.mediaRecorder.stop();
      return;
    }

    if (this.recognition && this.isListening) {
      this.recognition.stop();
      this.isListening = false;
    }
  }

  private cleanupMediaStream(): void {
    this.isListening = false;
    this.usingGeminiRecorder = false;
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }
  }

  public active(): boolean {
    return this.isListening;
  }

  public isUsingAudioUpload(): boolean {
    return this.usingGeminiRecorder;
  }
}
