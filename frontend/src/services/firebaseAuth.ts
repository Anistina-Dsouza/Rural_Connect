import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  RecaptchaVerifier,
  getAuth,
  signInWithPhoneNumber
} from 'firebase/auth';
import type { ConfirmationResult } from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

const getFirebaseAuth = () => {
  const missingConfig = Object.entries(firebaseConfig)
    .filter(([, value]) => !value?.trim())
    .map(([key]) => key);

  if (missingConfig.length > 0) {
    throw new Error(`Firebase phone authentication is not configured. Missing: ${missingConfig.join(', ')}.`);
  }

  const appName = 'ruralcare-auth';
  const app = getApps().some((candidate) => candidate.name === appName)
    ? getApp(appName)
    : initializeApp(firebaseConfig, appName);

  return getAuth(app);
};

export const sendFirebasePhoneOtp = async (
  phoneNumber: string,
  recaptchaContainerId: string
): Promise<ConfirmationResult> => {
  const digits = phoneNumber.replace(/\D/g, '').slice(-10);
  if (!/^\d{10}$/.test(digits)) {
    throw new Error('Enter a valid 10-digit Indian mobile number.');
  }

  const auth = getFirebaseAuth();
  const verifier = new RecaptchaVerifier(auth, recaptchaContainerId, { size: 'invisible' });

  try {
    return await signInWithPhoneNumber(auth, `+91${digits}`, verifier);
  } finally {
    verifier.clear();
  }
};

export const confirmFirebasePhoneOtp = async (
  confirmation: ConfirmationResult,
  code: string
): Promise<string> => {
  const result = await confirmation.confirm(code);
  return result.user.getIdToken();
};
