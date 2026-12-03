import { Request, Response } from 'express';
import { Language } from '../models/types.js';
import {
  isGeminiConfigured,
  transcribeAudioWithGemini,
  translateTextWithGemini
} from '../services/geminiService.js';

function parseLanguage(lang: unknown): Language {
  return lang === 'hi' || lang === 'gu' || lang === 'en' ? lang : 'hi';
}

export const getVoiceStatus = (_req: Request, res: Response) => {
  return res.json({
    success: true,
    voiceEngine: isGeminiConfigured() ? 'web-speech-and-gemini' : 'web-speech',
    geminiConfigured: isGeminiConfigured(),
    supportedLanguages: ['gu', 'hi', 'en']
  });
};

// Free Speech-to-Text via Gemini Multimodal Audio (free tier), with browser Web Speech fallback
export const transcribeVoice = async (req: Request, res: Response) => {
  const { audioBase64, language = 'hi', mimeType = 'audio/wav' } = req.body;
  const lang = parseLanguage(language);

  if (!audioBase64 || typeof audioBase64 !== 'string') {
    return res.status(400).json({ success: false, message: 'audioBase64 is required' });
  }

  if (!isGeminiConfigured()) {
    return res.json({
      success: false,
      fallbackToBrowser: true,
      provider: 'web-speech',
      message: 'GEMINI_API_KEY not configured; using free browser Web SpeechRecognition.'
    });
  }

  try {
    const transcript = await transcribeAudioWithGemini({
      audioBase64,
      mimeType,
      language: lang
    });

    return res.json({
      success: true,
      provider: 'gemini-audio',
      transcript
    });
  } catch (err) {
    console.warn('[Gemini Audio ASR] Falling back to browser speech:', (err as Error).message);
    return res.json({
      success: false,
      fallbackToBrowser: true,
      provider: 'web-speech',
      message: (err as Error).message
    });
  }
};

// Free Text-to-Speech signal (uses zero-cost native Browser speechSynthesis for gu-IN / hi-IN / en-IN)
export const synthesizeVoice = async (_req: Request, res: Response) => {
  return res.json({
    success: false,
    fallbackToBrowser: true,
    provider: 'web-speech',
    message: 'Using free zero-latency browser Web Speech Synthesis (gu-IN / hi-IN / en-IN).'
  });
};

// Free Regional Translation: Gemini Free Tier -> MyMemory free public API fallback
export const translateVoiceText = async (req: Request, res: Response) => {
  const { text, sourceLanguage = 'hi', targetLanguage = 'en' } = req.body;
  const src = parseLanguage(sourceLanguage);
  const tgt = parseLanguage(targetLanguage);

  if (!text || typeof text !== 'string') {
    return res.status(400).json({ success: false, message: 'text is required' });
  }

  if (src === tgt) {
    return res.json({ success: true, provider: 'passthrough', translatedText: text });
  }

  if (isGeminiConfigured()) {
    try {
      const translatedText = await translateTextWithGemini({
        text,
        sourceLanguage: src,
        targetLanguage: tgt
      });
      return res.json({
        success: true,
        provider: 'gemini',
        translatedText
      });
    } catch (err) {
      console.warn('[Gemini Translate] Trying free MyMemory fallback:', (err as Error).message);
    }
  }

  // Completely free, zero-key public MyMemory translation fallback
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${src}|${tgt}`;
    const mmRes = await fetch(url);
    if (mmRes.ok) {
      const mmData: any = await mmRes.json();
      const translated = mmData?.responseData?.translatedText;
      if (translated) {
        return res.json({
          success: true,
          provider: 'mymemory-free',
          translatedText: translated
        });
      }
    }
  } catch (err) {
    console.warn('[MyMemory Translate] Fallback note:', (err as Error).message);
  }

  return res.json({
    success: false,
    fallback: true,
    provider: 'passthrough',
    translatedText: text
  });
};
