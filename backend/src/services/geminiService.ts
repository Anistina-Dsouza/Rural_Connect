import { IFamilyProfile, Language, TriageLevel } from '../models/types.js';

export interface GeminiChatTurnMessage {
  sender: 'ai' | 'user' | 'system';
  text: string;
}

export interface GeminiTriageChatOutput {
  reply: string;
  quickReplies: string[];
  isComplete: boolean;
  triageLevel?: TriageLevel;
  confidenceScore?: number;
  isAmbiguous?: boolean;
  matchedRedFlags?: string[];
  primaryComplaint?: string;
  duration?: string;
  severity?: 'Mild' | 'Moderate' | 'Severe';
  chronicConditions?: string[];
  currentMedicines?: string[];
  pregnancy?: boolean;
  approvedInterimAdvice?: string[];
  warningSignsToWatch?: string[];
  doctorCaseSummary?: {
    chiefComplaint: string;
    timeline: string;
    vitalsNotes: string;
    redFlagCheck: string;
    recommendedAction: string;
  };
}

const LANGUAGE_LABELS: Record<Language, string> = {
  en: 'English (clear, simple everyday English suitable for rural patients)',
  hi: 'Hindi (simple, warm conversational Hindi in Devanagari script suitable for rural patients)',
  gu: 'Gujarati (simple, warm conversational Gujarati script suitable for rural patients)'
};

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'your_gemini_api_key_here');
}

function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
}

const TRIAGE_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: {
      type: 'STRING',
      description: 'Conversational reply to the patient in their selected language.'
    },
    quickReplies: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: '2 to 4 short tappable quick-reply options in the patient language for the next question. Empty array if isComplete is true.'
    },
    isComplete: {
      type: 'BOOLEAN',
      description: 'True only when enough intake information has been collected OR an emergency red flag is detected.'
    },
    triageLevel: {
      type: 'STRING',
      enum: ['EMERGENCY', 'CONSULT_SOON', 'SELF_CARE'],
      description: 'Required when isComplete is true.'
    },
    confidenceScore: {
      type: 'NUMBER',
      description: 'Confidence from 0.5 to 0.99 when isComplete is true.'
    },
    isAmbiguous: {
      type: 'BOOLEAN',
      description: 'True if user symptoms remain vague or uncertain.'
    },
    matchedRedFlags: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: 'List of emergency red flags detected, empty if none.'
    },
    primaryComplaint: {
      type: 'STRING',
      description: 'Concise summary of the chief complaint.'
    },
    duration: {
      type: 'STRING',
      description: 'Symptom duration reported by patient (e.g., "2 days").'
    },
    severity: {
      type: 'STRING',
      enum: ['Mild', 'Moderate', 'Severe']
    },
    chronicConditions: {
      type: 'ARRAY',
      items: { type: 'STRING' }
    },
    currentMedicines: {
      type: 'ARRAY',
      items: { type: 'STRING' }
    },
    pregnancy: {
      type: 'BOOLEAN'
    },
    approvedInterimAdvice: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: '2-3 safe, strictly non-pharmacological home care steps in the patient language (NO drugs or doses).'
    },
    warningSignsToWatch: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: '3-4 clear warning signs in the patient language that require immediate hospital care.'
    },
    doctorCaseSummary: {
      type: 'OBJECT',
      properties: {
        chiefComplaint: { type: 'STRING' },
        timeline: { type: 'STRING' },
        vitalsNotes: { type: 'STRING' },
        redFlagCheck: { type: 'STRING' },
        recommendedAction: { type: 'STRING' }
      }
    }
  },
  required: ['reply', 'quickReplies', 'isComplete']
};

export async function runGeminiTriageChat(params: {
  history: GeminiChatTurnMessage[];
  userMessage: string;
  profile?: Partial<IFamilyProfile>;
  language: Language;
}): Promise<GeminiTriageChatOutput> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const { history, userMessage, profile, language } = params;
  const model = getGeminiModel();
  const userTurnCount = history.filter((m) => m.sender === 'user').length + 1;

  const isFemaleChildbearing =
    profile?.gender === 'Female' &&
    typeof profile?.age === 'number' &&
    profile.age >= 15 &&
    profile.age <= 49 &&
    !profile?.isPregnant;

  const systemInstruction = `You are RuralCare AI Assistant, a warm, safety-first clinical symptom triage assistant for rural patients in India.

PATIENT PROFILE:
- Name: ${profile?.name || 'Patient'}
- Age: ${profile?.age ?? 'Unknown'}
- Gender: ${profile?.gender || 'Unknown'}
- Known Pregnancy: ${profile?.isPregnant ? 'Yes' : 'No'}
- Existing Chronic Conditions: ${profile?.chronicConditions?.length ? profile.chronicConditions.join(', ') : 'None recorded'}
- Current Medications: ${profile?.currentMedications?.length ? profile.currentMedications.join(', ') : 'None recorded'}
- Childbearing-age female pregnancy check needed: ${isFemaleChildbearing ? 'Yes (ask gently before finishing unless already answered)' : 'No'}
- Selected Language: ${LANGUAGE_LABELS[language]}
- Current User Turn Number: ${userTurnCount}

STRICT CLINICAL & SAFETY RULES (INDIA TELEMEDICINE GUIDELINES 2020):
1. NEVER provide a definitive medical diagnosis ("you have malaria/typhoid/etc."). Use triage framing only ("your symptoms suggest a doctor should evaluate...").
2. NEVER recommend, name, or prescribe ANY prescription or OTC drug dosages (NO paracetamol, antibiotics, aspirin, syrups, etc.). Only safe non-pharmacological home advice (clean water/ORS hydration, cool water sponging, warm salt-water gargle, steam inhalation, light food, rest).
3. STRICT SINGLE-LANGUAGE PURITY RULE: Write 100% of "reply", "quickReplies", "approvedInterimAdvice", and "warningSignsToWatch" strictly in the patient's Selected Language (${language}). When ${language} is "hi" (Hindi) or "gu" (Gujarati), NEVER include English words, English acronyms in parentheses like "(Mild)" / "(Emergency)" / "(BP)", or bilingual translations—use pure ${language === 'hi' ? 'Hindi (Devanagari)' : language === 'gu' ? 'Gujarati' : 'English'} only. Keep "doctorCaseSummary" in concise clinical English for the physician.
4. EMERGENCY RED FLAG SCREENING (HIGHEST PRIORITY):
   If the user mentions chest pain/heaviness/tightness, difficulty breathing, seizures/convulsions/fits, loss of consciousness/fainting, stroke signs (face drooping, slurred speech, limb weakness), vomiting blood/severe bleeding, pregnancy bleeding/severe pain, infant lethargy/inability to feed/high fever in baby, snake/scorpion bite, pesticide/poison ingestion, or self-harm:
   - IMMEDIATELY set "isComplete": true, "triageLevel": "EMERGENCY", populate "matchedRedFlags", and urge immediate 108 ambulance / nearest hospital care. Do NOT ask follow-up questions.
5. CONVERSATIONAL INTAKE FLOW (up to 5 patient turns):
   Read the entire conversation before responding. Extract only details the patient actually reported; never invent a symptom, duration, severity, medicine, or answer.
   Ask ONE concise, friendly follow-up question per turn, with 2-4 tappable "quickReplies" when useful. Prioritize details that clarify this complaint, such as:
   - Main symptom, body location, and when/how it began
   - Other symptoms, change over time, and impact on daily activity
   - Duration and severity (Mild, Moderate, or Severe)
   - Relevant chronic conditions or regular medicines
   - Pregnancy possibility (only if female 15-49 and not already answered)
   Skip anything the patient already answered, including details in earlier messages. Do not ask a generic question when a symptom-specific question would clarify the complaint better.
   Complete as soon as the reported information supports a cautious assessment. If important details remain unclear, mark the case ambiguous and recommend clinical evaluation rather than guessing. Never continue past Turn 5.
6. TRIAGE LEVEL DECISION (when isComplete is true):
   - "EMERGENCY": any red flag, or infant (<1 yr) with non-mild symptoms, or pregnant patient with severe symptoms.
   - "CONSULT_SOON": Moderate or Severe symptoms, duration >= 3 days / >1 week, chronic conditions present, pregnant with acute complaint, or uncertain/ambiguous input.
   - "SELF_CARE": Mild, recent (< 3 days) uncomplicated symptoms with no red flags and no high-risk profile.
7. Output MUST be strictly valid JSON matching the requested schema.`;

  const contents = [
    ...history
      .filter((m) => m.sender === 'ai' || m.sender === 'user')
      .map((m) => ({
        role: m.sender === 'ai' ? 'model' : 'user',
        parts: [{ text: m.text }]
      })),
    {
      role: 'user',
      parts: [{ text: userMessage }]
    }
  ];

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }]
        },
        contents,
        generationConfig: {
          temperature: 0.3,
          topP: 0.9,
          maxOutputTokens: 1200,
          responseMimeType: 'application/json',
          responseSchema: TRIAGE_RESPONSE_SCHEMA
        }
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => response.statusText);
      throw new Error(`Gemini API HTTP ${response.status}: ${errorText}`);
    }

    const data: any = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      throw new Error('Gemini API returned an empty response payload');
    }

    const parsed = JSON.parse(rawText) as GeminiTriageChatOutput;
    return {
      ...parsed,
      quickReplies: Array.isArray(parsed.quickReplies) ? parsed.quickReplies : [],
      isComplete: Boolean(parsed.isComplete)
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function transcribeAudioWithGemini(params: {
  audioBase64: string;
  mimeType?: string;
  language: Language;
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const { audioBase64, mimeType = 'audio/wav', language } = params;
  const model = getGeminiModel();
  const langName =
    language === 'hi'
      ? 'Hindi (Devanagari script)'
      : language === 'gu'
      ? 'Gujarati (Gujarati script)'
      : 'English';

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Transcribe this patient voice recording verbatim in ${langName}. Return ONLY the spoken words as plain text with no extra commentary or labels.`
              },
              {
                inlineData: {
                  mimeType,
                  data: audioBase64
                }
              }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 256
        }
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => response.statusText);
      throw new Error(`Gemini Audio ASR HTTP ${response.status}: ${errText}`);
    }

    const data: any = await response.json();
    const transcript = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return transcript.trim();
  } finally {
    clearTimeout(timeout);
  }
}

export async function translateTextWithGemini(params: {
  text: string;
  sourceLanguage: Language;
  targetLanguage: Language;
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const { text, sourceLanguage, targetLanguage } = params;
  if (sourceLanguage === targetLanguage) return text;

  const model = getGeminiModel();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Translate the following healthcare triage text accurately from ${LANGUAGE_LABELS[sourceLanguage]} to ${LANGUAGE_LABELS[targetLanguage]}. Return ONLY the translated text.\n\nText: ${text}`
              }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 512
        }
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => response.statusText);
      throw new Error(`Gemini Translate HTTP ${response.status}: ${errText}`);
    }

    const data: any = await response.json();
    return (data?.candidates?.[0]?.content?.parts?.[0]?.text || text).trim();
  } finally {
    clearTimeout(timeout);
  }
}
