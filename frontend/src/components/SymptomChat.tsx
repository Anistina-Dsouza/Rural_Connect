import React, { useState, useEffect, useRef } from 'react';
import {
  Language,
  FamilyProfile,
  SymptomMessage,
  ClinicalTriageResult
} from '../types';
import { translations } from '../data/translations';
import { detectRedFlags, evaluateClinicalTriage } from '../utils/aiTriageEngine';
import { speakText, stopSpeaking, VoiceRecognition, getVoiceCapabilities } from '../utils/speech';
import { ApiService } from '../services/api';
import {
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  ShieldAlert,
  Stethoscope,
  Clock,
  ArrowRight,
  Info,
  Sparkles,
  ChevronRight,
  AlertCircle
} from 'lucide-react';

interface SymptomChatProps {
  currentLanguage: Language;
  activeProfile: FamilyProfile;
  phoneNumber?: string;
  onTriageComplete: (result: ClinicalTriageResult) => void;
  onEmergencyTriggered: (redFlags: string[]) => void;
  onDirectDoctorRequest: () => void;
  onMessagesChange?: (messages: SymptomMessage[]) => void;
}

export const SymptomChat: React.FC<SymptomChatProps> = ({
  currentLanguage,
  activeProfile,
  phoneNumber = '9876543210',
  onTriageComplete,
  onEmergencyTriggered,
  onDirectDoctorRequest,
  onMessagesChange
}) => {
  const t = translations[currentLanguage];

  const [messages, setMessages] = useState<SymptomMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [voiceEngineLabel, setVoiceEngineLabel] = useState<string>('Web Speech');
  const [triageResult, setTriageResult] = useState<ClinicalTriageResult | null>(null);
  const [aiEngineLabel, setAiEngineLabel] = useState<'gemini' | 'rule-engine' | 'safety-guardrail' | null>(null);

  const voiceRecognitionRef = useRef<VoiceRecognition | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    getVoiceCapabilities()
      .then((caps) => {
        if (caps.geminiConfigured) {
          setVoiceEngineLabel('Free Voice + Gemini');
          setAiEngineLabel((prev) => prev || 'gemini');
        }
      })
      .catch(() => {});
    return () => {
      stopSpeaking();
    };
  }, []);

  // Initial welcome message per language (FR-2.1)
  useEffect(() => {
    const greetingText =
      currentLanguage === 'hi'
        ? `नमस्ते ${activeProfile.name} जी। आपको क्या परेशानी हो रही है? बताएं कि यह शरीर में कहाँ है, कब शुरू हुई और इसके साथ और क्या लक्षण हैं। अपनी बात अपने शब्दों में लिखें या माइक दबाकर बोलें।`
        : currentLanguage === 'gu'
        ? `નમસ્તે ${activeProfile.name}જી. આપને શું તકલીફ થાય છે? શરીરમાં ક્યાં તકલીફ છે, ક્યારથી છે અને સાથે બીજાં કયાં લક્ષણો છે તે આપના શબ્દોમાં લખો અથવા માઇક દબાવીને કહો.`
        : `Hello ${activeProfile.name}. What is bothering you? In your own words, tell me where you feel it, when it started, and any other symptoms. You can type or tap the microphone to speak.`;

    setTriageResult(null);
    setAiEngineLabel(null);
    setMessages([
      {
        id: 'msg-welcome',
        sender: 'ai',
        text: greetingText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ]);
  }, [currentLanguage, activeProfile]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    onMessagesChange?.(messages);
  }, [messages, isProcessing, onMessagesChange]);

  // Handle Speech-to-text via Free Web Speech API or Gemini Audio ASR fallback (FR-2.1)
  const toggleVoiceInput = async () => {
    if (isListening) {
      if (voiceRecognitionRef.current?.isUsingAudioUpload()) {
        setIsTranscribing(true);
      }
      voiceRecognitionRef.current?.stop();
      setIsListening(false);
    } else {
      stopSpeaking();
      voiceRecognitionRef.current = new VoiceRecognition(
        currentLanguage,
        (text: string, provider) => {
          setInputText(text);
          if (provider === 'gemini-audio') setVoiceEngineLabel('Gemini Audio');
          setIsListening(false);
          setIsTranscribing(false);
        },
        (err: any) => {
          console.warn('Voice recognition error:', err);
          setIsListening(false);
          setIsTranscribing(false);
        }
      );
      const startedMode = await voiceRecognitionRef.current.startSmart();
      if (startedMode) {
        if (startedMode === 'gemini-audio') setVoiceEngineLabel('Gemini Audio');
        setIsListening(true);
      } else {
        alert('Microphone speech recognition is not supported in this browser. Please type your message.');
      }
    }
  };

  const handleSendMessage = async (textToSend?: string) => {
    const query = (textToSend || inputText).trim();
    if (!query || isProcessing) return;

    const userMsg: SymptomMessage = {
      id: `usr-${Date.now()}`,
      sender: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    // Strip old quickReplies so only the latest prompt displays tappable options
    const historySnapshot = messages.map((m) => ({ sender: m.sender, text: m.text }));
    setMessages((prev) => [...prev.map((m) => ({ ...m, quickReplies: undefined })), userMsg]);
    setInputText('');
    setIsProcessing(true);

    // 1. Immediate client-side Red Flag Safety Guardrail (FR-2.6)
    const redFlags = detectRedFlags(query);
    if (redFlags.length > 0) {
      const emergencyText =
        currentLanguage === 'hi'
          ? `⚠️ गंभीर खतरे के संकेत मिले हैं (${redFlags[0]})! आगे के प्रश्न रोककर हम आपको तुरंत आपातकालीन सहायता पृष्ठ पर ले जा रहे हैं।`
          : currentLanguage === 'gu'
          ? `⚠️ ગંભીર કટોકટીના સંકેતો મળ્યા છે (${redFlags[0]})! આગળના પ્રશ્નો રોકી અમે આપને તાત્કાલિક ઇમરજન્સી હેલ્પલાઇન સાથે જોડી રહ્યા છીએ.`
          : `⚠️ CRITICAL RED FLAG DETECTED (${redFlags[0]})! Bypassing further questions and redirecting immediately to Emergency 108 protocol.`;

      setAiEngineLabel('safety-guardrail');
      setIsProcessing(false);
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          sender: 'ai',
          text: emergencyText,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          triageOutcome: 'EMERGENCY'
        }
      ]);
      onEmergencyTriggered(redFlags);
      return;
    }

    // 2. Call Gemini-backed conversational triage endpoint (/api/triage/chat)
    try {
      const res = await ApiService.triageChat(
        historySnapshot,
        query,
        activeProfile,
        currentLanguage,
        phoneNumber
      );

      if (res.poweredBy) {
        setAiEngineLabel(res.poweredBy);
      }

      const aiMsg: SymptomMessage = {
        id: `ai-${Date.now()}`,
        sender: 'ai',
        text: res.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        quickReplies: !res.isComplete && res.quickReplies?.length > 0 ? res.quickReplies : undefined,
        triageOutcome: res.isComplete ? res.triageResult?.triageLevel : undefined
      };

      setMessages((prev) => [...prev, aiMsg]);

      if (autoSpeak) {
        speakText(res.reply, currentLanguage).catch(() => {});
      }

      if (res.isComplete && res.triageResult) {
        setTriageResult(res.triageResult);
        onTriageComplete(res.triageResult);
        if (res.triageResult.triageLevel === 'EMERGENCY' && res.triageResult.matchedRedFlags?.length > 0) {
          onEmergencyTriggered(res.triageResult.matchedRedFlags);
        }
      }
    } catch (err) {
      // Offline / unreachable backend resilience fallback
      console.warn('Gemini triage endpoint unreachable, using offline triage fallback:', err);
      setAiEngineLabel('rule-engine');
      const offlineEval = evaluateClinicalTriage(query, '2-3 days', 'Moderate', activeProfile, currentLanguage);
      setTriageResult(offlineEval);
      onTriageComplete(offlineEval);

      const fallbackReply =
        currentLanguage === 'hi'
          ? `📋 नेटवर्क सीमित होने के कारण ऑफलाइन जांच पूरी हुई। कृपया डॉक्टर की कतार में जुड़ें।`
          : currentLanguage === 'gu'
          ? `📋 ઓફલાઇન પ્રાથમિક તપાસ પૂર્ણ થઈ છે. કૃપા કરીને ડૉક્ટરની કતારમાં જોડાઓ.`
          : `📋 Offline preliminary assessment complete. Please join the doctor queue for clinical evaluation.`;

      setMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          sender: 'ai',
          text: fallbackReply,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          triageOutcome: offlineEval.triageLevel
        }
      ]);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-140px)] max-w-4xl mx-auto bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
      {/* Top Bar with FR-2.5 Disclaimer, Voice Toggle & FR-2.9 Direct Doctor Bypass */}
      <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center justify-between gap-2 text-xs text-amber-950">
        <div className="flex items-center gap-2 min-w-0">
          <Info className="w-4 h-4 text-amber-600 flex-shrink-0" />
          <span className="font-medium text-[11px] leading-tight">
            {t.chatDisclaimer}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => {
              const next = !autoSpeak;
              setAutoSpeak(next);
              if (!next) stopSpeaking();
            }}
            className={`text-[11px] font-semibold px-2.5 py-1.5 rounded-xl border transition flex items-center gap-1 ${
              autoSpeak
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
            title={`${voiceEngineLabel} (gu / hi / en)`}
          >
            {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{autoSpeak ? 'Voice On' : 'Voice Off'}</span>
          </button>

          {/* FR-2.9: Users can skip the AI and request a doctor directly */}
          <button
            onClick={onDirectDoctorRequest}
            className="text-[11px] font-bold text-blue-700 hover:text-blue-900 bg-white border border-blue-200 hover:border-blue-400 px-3 py-1.5 rounded-xl transition shadow-xs flex items-center gap-1.5"
            title="Bypass AI to Doctor Queue (FR-2.9)"
          >
            <Stethoscope className="w-3.5 h-3.5 text-blue-600" />
            <span>{t.skipToDoctor}</span>
          </button>
        </div>
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/50">
        {messages.map((msg) => {
          const isAi = msg.sender === 'ai';
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isAi ? 'items-start' : 'items-end'}`}
            >
              <div
                className={`max-w-[85%] sm:max-w-[75%] rounded-3xl p-4 shadow-sm text-sm ${
                  isAi
                    ? msg.triageOutcome === 'EMERGENCY'
                      ? 'bg-red-50 border-2 border-red-500 text-red-950 font-medium'
                      : msg.triageOutcome === 'CONSULT_SOON'
                      ? 'bg-amber-50 border-2 border-amber-500 text-amber-950 font-medium'
                      : 'bg-white border border-slate-200 text-slate-800'
                    : 'bg-emerald-600 text-white rounded-br-none'
                }`}
              >
                {/* AI Badge & Audio Speaker (FR-2.1) */}
                {isAi && (
                  <div className="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-slate-100">
                    <span className="text-[10px] font-bold tracking-wide text-emerald-800 uppercase flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-emerald-600" />
                      RuralCare AI Assistant
                      {aiEngineLabel === 'gemini' && (
                        <span className="ml-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-semibold">
                          Gemini AI
                        </span>
                      )}
                      <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[9px] font-semibold">
                        {voiceEngineLabel}
                      </span>
                    </span>
                    <button
                      onClick={() => speakText(msg.text, currentLanguage)}
                      className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-emerald-700 transition"
                      title={t.readAloud}
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <p className="whitespace-pre-line leading-relaxed">{msg.text}</p>

                {/* FR-2.5 Notice badge inside message */}
                {isAi && (
                  <p className="text-[10px] text-slate-400 mt-2 italic pt-1 border-t border-slate-100">
                    *Triage support only • Not a medical prescription
                  </p>
                )}

                <div className={`text-[10px] mt-1.5 ${isAi ? 'text-slate-400' : 'text-emerald-100'} text-right`}>
                  {msg.timestamp}
                </div>
              </div>

              {/* Quick reply buttons (Ideal for low-literacy users, FR-2.2) */}
              {isAi && msg.quickReplies && (
                <div className="flex flex-wrap gap-2 mt-2 max-w-[85%]">
                  {msg.quickReplies.map((qr, idx) => (
                    <button
                      key={idx}
                      disabled={isProcessing}
                      onClick={() => handleSendMessage(qr)}
                      className="bg-white hover:bg-emerald-50 text-slate-800 hover:text-emerald-900 text-xs font-semibold py-2 px-3.5 rounded-full border border-slate-200 hover:border-emerald-300 shadow-xs transition flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <span>{qr}</span>
                      <ChevronRight className="w-3 h-3 text-slate-400" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {isProcessing && (
          <div className="flex items-center gap-2 text-xs text-slate-500 p-2.5 bg-white rounded-2xl border border-slate-200 w-fit animate-pulse">
            <div className="w-2 h-2 rounded-full bg-emerald-600 animate-bounce" />
            <div className="w-2 h-2 rounded-full bg-emerald-600 animate-bounce delay-100" />
            <div className="w-2 h-2 rounded-full bg-emerald-600 animate-bounce delay-200" />
            <span>Analyzing symptoms &amp; safety guardrails...</span>
          </div>
        )}

        {/* Triage Decision Card Banner (FR-2.3 & FR-2.4) */}
        {triageResult && (
          <div className="mt-4 p-5 rounded-3xl border-2 shadow-md bg-white">
            {triageResult.triageLevel === 'EMERGENCY' ? (
              <div className="border-l-4 border-red-600 pl-3.5">
                <h3 className="font-bold text-red-700 text-base flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-red-600" />
                  {t.triageEmergencyTitle}
                </h3>
                <p className="text-xs text-slate-700 mt-1">{t.triageEmergencyDesc}</p>
                <button
                  onClick={() => onEmergencyTriggered(triageResult.matchedRedFlags)}
                  className="mt-3 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs flex items-center gap-2 shadow-sm"
                >
                  <span>{t.callAmbulance108}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ) : triageResult.triageLevel === 'CONSULT_SOON' ? (
              <div className="border-l-4 border-amber-600 pl-3.5">
                <h3 className="font-bold text-amber-800 text-base flex items-center gap-2">
                  <Stethoscope className="w-5 h-5 text-amber-600" />
                  {t.triageConsultSoonTitle}
                </h3>
                <p className="text-xs text-slate-700 mt-1">{t.triageConsultSoonDesc}</p>
                <div className="flex items-center gap-3 mt-3">
                  <button
                    onClick={onDirectDoctorRequest}
                    className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-2 shadow-sm"
                  >
                    <span>{t.joinDoctorQueue}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <span className="text-xs text-slate-500 font-medium flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    {t.estimatedWait}
                  </span>
                </div>
              </div>
            ) : (
              <div className="border-l-4 border-emerald-600 pl-3.5 space-y-3">
                <h3 className="font-bold text-emerald-800 text-base flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-emerald-600" />
                  {t.triageSelfCareTitle}
                </h3>
                <p className="text-xs text-slate-700 leading-relaxed">{t.triageSelfCareDesc}</p>

                <div className="space-y-2 bg-emerald-50/50 p-3.5 rounded-2xl border border-emerald-100">
                  <h4 className="font-bold text-xs text-emerald-950 uppercase tracking-wider">
                    {t.approvedHomeMeasures}:
                  </h4>
                  {triageResult.approvedInterimAdvice.map((adv, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-xs text-slate-800">
                      <span className="text-emerald-600 font-bold">•</span>
                      <span>{adv}</span>
                    </div>
                  ))}
                </div>

                {triageResult.warningSignsToWatch && (
                  <div className="bg-amber-50/60 p-3.5 rounded-2xl border border-amber-200 text-xs">
                    <h4 className="font-bold text-amber-900 mb-1 flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 text-amber-600" />
                      <span>{t.warningSignsToWatch}</span>
                    </h4>
                    <ul className="list-disc pl-4 space-y-1 text-slate-700 text-[11px]">
                      {triageResult.warningSignsToWatch.map((ws, i) => (
                        <li key={i}>{ws}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="pt-2 flex items-center justify-between">
                  <p className="text-[11px] text-slate-500 italic">
                    If symptoms do not improve within 48 hours, seek clinical care.
                  </p>
                  <button
                    onClick={onDirectDoctorRequest}
                    className="text-xs font-bold text-emerald-700 hover:text-emerald-900 underline"
                  >
                    {t.consultDoctorAnyway}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input controls with Voice Tap (FR-2.1) */}
      <div className="p-3.5 bg-white border-t border-slate-200">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="flex items-center gap-2"
        >
          {/* FR-2.1: Voice Input Button */}
          <button
            type="button"
            onClick={toggleVoiceInput}
            className={`p-3.5 rounded-2xl border flex items-center justify-center transition shadow-xs ${
              isListening
                ? 'bg-red-600 text-white border-red-700 animate-pulse'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
            }`}
            title={isListening ? t.stopSpeaking : t.tapToSpeak}
          >
            {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          {/* Text input */}
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={
              isTranscribing
                ? 'Transcribing speech...'
                : isListening
                ? t.listening
                : t.askSymptomPlaceholder
            }
            disabled={isProcessing || isTranscribing}
            className="flex-1 px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium disabled:opacity-60"
          />

          {/* Send button */}
          <button
            type="submit"
            disabled={!inputText.trim() || isProcessing}
            className="p-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition shadow-xs disabled:opacity-40 disabled:hover:bg-emerald-600"
          >
            <Send className="w-5 h-5" />
          </button>
        </form>
      </div>
    </div>
  );
};
