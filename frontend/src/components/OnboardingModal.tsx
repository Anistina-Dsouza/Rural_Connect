import React, { useState } from 'react';
import type { ConfirmationResult } from 'firebase/auth';
import { Language, UserSession, FamilyProfile } from '../types';
import { translations } from '../data/translations';
import { speakText } from '../utils/speech';
import { ApiService } from '../services/api';
import { setAuthToken } from '../services/auth';
import { confirmFirebasePhoneOtp, sendFirebasePhoneOtp } from '../services/firebaseAuth';
import {
  Phone,
  ShieldCheck, 
  Volume2, 
  CheckCircle2, 
  Lock,
  Globe,
  ArrowRight
} from 'lucide-react';

const DEMO_ONBOARDING_OTP = '123456';

interface OnboardingModalProps {
  currentLanguage: Language;
  onLanguageChange: (lang: Language) => void;
  isOpen: boolean;
  onComplete: (session: UserSession) => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  currentLanguage,
  onLanguageChange,
  isOpen,
  onComplete
}) => {
  const t = translations[currentLanguage];

  // Steps: LANGUAGE (FR-1.2) -> PHONE (FR-1.1) -> OTP (FR-1.1, FR-1.6) -> CONSENT (FR-1.3)
  const [step, setStep] = useState<'LANGUAGE' | 'PHONE' | 'OTP' | 'CONSENT'>('LANGUAGE');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [firebaseConfirmation, setFirebaseConfirmation] = useState<ConfirmationResult | null>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  
  // Consent Checkbox (FR-1.3)
  const [consentChecked, setConsentChecked] = useState(true);

  if (!isOpen) return null;

  // Language Audio Prompts (FR-1.2, FR-1.6)
  const handleSelectLanguageWithAudio = (lang: Language) => {
    onLanguageChange(lang);
    const audioPrompt = lang === 'hi'
      ? 'रूरलकेयर कनेक्ट में आपका स्वागत है।'
      : lang === 'gu'
      ? 'રૂરલકેર કનેક્ટમાં આપનું સ્વાગત છે.'
      : 'Welcome to RuralCare Connect.';
    speakText(audioPrompt, lang);
  };

  // Use a local demo code during development; production uses Firebase Phone Auth.
  const handleSendOtp = async () => {
    if (!/^\d{10}$/.test(phoneNumber)) return;
    setError('');
    if (import.meta.env.DEV) {
      setFirebaseConfirmation(null);
      setOtp(DEMO_ONBOARDING_OTP);
      setStep('OTP');
      return;
    }
    setIsLoading(true);
    try {
      const confirmation = await sendFirebasePhoneOtp(phoneNumber, 'firebase-recaptcha-onboarding');
      setFirebaseConfirmation(confirmation);
      setOtp('');
      setStep('OTP');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not send OTP. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  // FR-1.6: The user can tap a speaker button to hear the OTP read aloud in their language
  const handleReadOtpAloud = () => {
    if (otp.length !== 6) return;
    const spacedDigits = otp.split('').join(' . ');
    const textToSpeak = currentLanguage === 'hi' 
      ? `आपका ओटीपी कोड है: ${spacedDigits}` 
      : currentLanguage === 'gu'
      ? `તમારો ઓટીપી કોડ છે: ${spacedDigits}`
      : `Your OTP code is: ${spacedDigits}`;
    speakText(textToSpeak, currentLanguage);
  };

  // FR-1.1 & FR-1.8: Verify OTP
  const handleVerifyOtp = async () => {
    if (otp.length === 6) {
      setError('');
      setIsLoading(true);
      try {
        let res;
        if (import.meta.env.DEV) {
          if (otp !== DEMO_ONBOARDING_OTP) throw new Error('The demo code is incorrect.');
          res = await ApiService.createDemoSession(phoneNumber, otp, 'PATIENT');
        } else {
          if (!firebaseConfirmation) throw new Error('Request a new verification code before continuing.');
          const idToken = await confirmFirebasePhoneOtp(firebaseConfirmation, otp);
          res = await ApiService.createFirebaseSession(idToken, 'PATIENT');
        }
        if (!res.success || !res.token) {
          throw new Error(res.message || 'OTP verification failed.');
        }
        setAuthToken(res.token);
        setStep('CONSENT');
      } catch (verificationError) {
        setError(verificationError instanceof Error ? verificationError.message : 'OTP verification failed. Please try again.');
      } finally {
        setIsLoading(false);
      }
    }
  };

  // FR-1.3: Explicit, revocable consent for teleconsultation and data processing in user's language
  const handleFinalConsent = async () => {
    setError('');
    setIsLoading(true);
    try {
      const res = await ApiService.recordConsent(phoneNumber, consentChecked, currentLanguage);
      if (!res.success) throw new Error(res.message || 'Could not save your consent.');
    } catch (consentError) {
      setError(consentError instanceof Error ? consentError.message : 'Could not save your consent. Please try again.');
      setIsLoading(false);
      return;
    }

    // Default household dependent profiles (FR-1.4: Single account holds multiple dependent profiles)
    const initialProfiles: FamilyProfile[] = [
      {
        id: 'prof-1',
        name: 'सुनीता देवी (Sunita Devi)',
        relation: 'Self',
        age: 34,
        gender: 'Female',
        isPregnant: false,
        chronicConditions: ['None'],
        currentMedications: [],
        avatar: '👩🏽'
      },
      {
        id: 'prof-2',
        name: 'रमेश पटेल (Ramesh Patel, Father)',
        relation: 'Parent',
        age: 62,
        gender: 'Male',
        isPregnant: false,
        chronicConditions: ['Hypertension', 'Type 2 Diabetes'],
        currentMedications: ['Amlodipine 5mg', 'Metformin 500mg'],
        avatar: '👴🏽'
      },
      {
        id: 'prof-3',
        name: 'राजू (Raju, Child)',
        relation: 'Child',
        age: 4,
        gender: 'Male',
        isPregnant: false,
        chronicConditions: [],
        currentMedications: [],
        avatar: '👦🏽'
      }
    ];

    // FR-1.8: User stays signed in on that device until they sign out
    localStorage.setItem('ruralcare_session_phone', phoneNumber);
    localStorage.setItem('ruralcare_session_verified', 'true');
    localStorage.setItem('ruralcare_session_consent', 'true');

    onComplete({
      phoneNumber,
      isVerified: true,
      consentGiven: true,
      activeProfileId: 'prof-1',
      profiles: initialProfiles,
      preferredLanguage: currentLanguage
    });
    setIsLoading(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100">
        <div id="firebase-recaptcha-onboarding"></div>
        
        {/* STEP 1: FR-1.2 - Users select app language at first launch and can change it anytime */}
        {step === 'LANGUAGE' && (
          <div className="space-y-4">
            <div className="text-center space-y-1">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto mb-2">
                <Globe className="w-6 h-6" />
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-800 px-2.5 py-0.5 rounded border border-emerald-200">
                PRD Requirement FR-1.2
              </span>
              <h2 className="text-lg font-bold text-slate-900 mt-1">
                Choose App Language / भाषा चुनें
              </h2>
              <p className="text-xs text-slate-500">
                You can change the language anytime from the top bar.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 pt-2">
              {/* Hindi */}
              <button
                type="button"
                onClick={() => handleSelectLanguageWithAudio('hi')}
                className={`p-3.5 rounded-2xl border-2 flex items-center justify-between transition text-left ${
                  currentLanguage === 'hi'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-950 font-bold shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 text-slate-800'
                }`}
              >
                <div>
                  <div className="text-sm font-bold">हिन्दी (Hindi)</div>
                  <div className="text-[11px] text-slate-500">सरल ग्रामीण स्वास्थ्य सेवा</div>
                </div>
                <Volume2 className="w-4 h-4 text-emerald-600" />
              </button>

              {/* Gujarati */}
              <button
                type="button"
                onClick={() => handleSelectLanguageWithAudio('gu')}
                className={`p-3.5 rounded-2xl border-2 flex items-center justify-between transition text-left ${
                  currentLanguage === 'gu'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-950 font-bold shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 text-slate-800'
                }`}
              >
                <div>
                  <div className="text-sm font-bold">ગુજરાતી (Gujarati)</div>
                  <div className="text-[11px] text-slate-500">સરળ ગ્રામીણ ટેલિમેડિસિન સેવા</div>
                </div>
                <Volume2 className="w-4 h-4 text-emerald-600" />
              </button>

              {/* English */}
              <button
                type="button"
                onClick={() => handleSelectLanguageWithAudio('en')}
                className={`p-3.5 rounded-2xl border-2 flex items-center justify-between transition text-left ${
                  currentLanguage === 'en'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-950 font-bold shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 text-slate-800'
                }`}
              >
                <div>
                  <div className="text-sm font-bold">English</div>
                  <div className="text-[11px] text-slate-500">Accessible Rural Telemedicine</div>
                </div>
                <Volume2 className="w-4 h-4 text-emerald-600" />
              </button>
            </div>

            <button
              onClick={() => setStep('PHONE')}
              className="w-full mt-4 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-md transition text-xs flex items-center justify-center gap-2"
            >
              <span>{t.acceptAndProceed}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* STEP 2: FR-1.1 - Mobile Number Registration */}
        {step === 'PHONE' && (
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <Phone className="w-6 h-6" />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded border border-emerald-200">
                  PRD Requirement FR-1.1
                </span>
                <h2 className="text-base font-bold text-slate-900 mt-0.5">{t.welcomeTitle}</h2>
                <p className="text-xs text-slate-500">{t.welcomeSubtitle}</p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 mb-5">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.phonePlaceholder}
              </label>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-slate-700 bg-slate-200 px-3 py-2.5 rounded-xl">+91</span>
                <input
                  type="tel"
                  maxLength={10}
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, ''))}
                  placeholder="98765 43210"
                  className="w-full text-base font-semibold px-3 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-2 flex items-center gap-1">
                <Lock className="w-3 h-3 text-emerald-600" />
                Permanent sign-in on this device • OTP verification (FR-1.8)
              </p>
            </div>

            {error && <p role="alert" className="mb-3 text-xs text-red-700">{error}</p>}

            <button
              onClick={handleSendOtp}
              disabled={phoneNumber.length !== 10 || isLoading}
              className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl shadow-md transition disabled:opacity-50 text-xs flex items-center justify-center gap-2"
            >
              <span>{isLoading ? 'Sending...' : t.getOtp}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* STEP 3: FR-1.1 & FR-1.6 - OTP Verification and Spoken Audio */}
        {step === 'OTP' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded border border-emerald-200">
                  FR-1.1 • FR-1.6
                </span>
                <h2 className="text-base font-bold text-slate-900 mt-0.5">{t.otpPlaceholder}</h2>
                <p className="text-xs text-slate-500">{t.otpSentTo} +91 {phoneNumber}</p>
              </div>

              {/* FR-1.6: The user can tap a speaker button to hear the OTP read aloud in their language */}
              <button
                type="button"
                onClick={handleReadOtpAloud}
                disabled={otp.length !== 6}
                className="flex items-center gap-1.5 text-xs text-emerald-800 bg-emerald-50 hover:bg-emerald-100 font-bold px-3 py-2 rounded-xl border border-emerald-200 transition disabled:opacity-50"
                title="Hear code read aloud (FR-1.6)"
              >
                <Volume2 className="w-4 h-4 text-emerald-600" />
                <span className="text-[11px]">{t.readOtpAloud}</span>
              </button>
            </div>

            <div className="bg-slate-100 text-slate-600 text-[11px] px-3 py-1.5 rounded-lg text-center font-medium">
              {import.meta.env.DEV
                ? 'Enter the local demo code.'
                : currentLanguage === 'hi'
                ? 'SMS में आया 6 अंकों का कोड दर्ज करें।'
                : currentLanguage === 'gu'
                ? 'SMSમાં આવેલો 6 અંકનો કોડ દાખલ કરો.'
                : 'Enter the 6-digit code sent to your phone by SMS.'}
            </div>

            {import.meta.env.DEV && (
              <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs px-3 py-2 rounded-lg text-center">
                Local demo OTP: <strong className="font-mono tracking-widest">{DEMO_ONBOARDING_OTP}</strong>
              </div>
            )}

            <div>
              <input
                type="text"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                placeholder="1 2 3 4 5 6"
                className="w-full text-center tracking-[0.5em] text-2xl font-bold py-3 border-2 border-emerald-500 rounded-2xl bg-slate-50 focus:outline-none"
              />
            </div>

            {error && <p role="alert" className="text-xs text-red-700">{error}</p>}

            <button
              onClick={handleVerifyOtp}
              disabled={otp.length !== 6 || isLoading}
              className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl shadow-md transition disabled:opacity-50 text-xs flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isLoading ? 'Verifying...' : t.verifyOtp}</span>
            </button>

          </div>
        )}

        {/* STEP 4: FR-1.3 - Explicit, Revocable Consent for Teleconsultation & Data Processing in User's Language */}
        {step === 'CONSENT' && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <ShieldCheck className="w-7 h-7" />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded border border-emerald-200">
                  PRD Requirement FR-1.3
                </span>
                <h2 className="text-base font-bold text-slate-900 mt-0.5">
                  {t.telemedicineConsentTitle}
                </h2>
              </div>
            </div>

            <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 p-4 rounded-2xl space-y-2 leading-relaxed">
              <p className="font-medium">
                {t.telemedicineConsentBody}
              </p>
              <ul className="list-disc pl-4 text-[11px] text-slate-600 space-y-1">
                <li>AI assists with triage only; licensed doctor makes clinical decisions.</li>
                <li>Data is processed in compliance with India's Digital Personal Data Protection Act (DPDP 2023).</li>
                <li><strong>Revocable anytime:</strong> You may withdraw consent or delete your account at any moment under Account Settings (FR-1.5).</li>
              </ul>
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-800 bg-emerald-50/50 border border-emerald-200 p-3 rounded-xl">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
              />
              <span className="text-[11px] font-medium leading-normal">
                I hereby provide explicit, revocable consent for telemedicine consultation and secure health data processing in my language.
              </span>
            </label>

            {error && <p role="alert" className="text-xs text-red-700">{error}</p>}

            <button
              onClick={handleFinalConsent}
              disabled={!consentChecked || isLoading}
              className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl shadow-md transition disabled:opacity-50 text-xs flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{t.acceptAndProceed}</span>
            </button>
          </div>
        )}

      </div>
    </div>
  );
};
