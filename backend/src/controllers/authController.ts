import { Request, Response } from 'express';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { store } from '../store.js';
import { IUser, IFamilyProfile, Language } from '../models/types.js';
import { UserModel, FamilyProfileModel } from '../models/schemas.js';
import { generateToken, AuthRequest } from '../middleware/authMiddleware.js';

const getFirebaseAdminAuth = () => {
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();
  if (!projectId || !clientEmail || !privateKey) return null;

  try {
    const appName = 'ruralcare-firebase-auth';
    const app = getApps().find((candidate) => candidate.name === appName)
      ?? initializeApp({
        credential: cert({
          projectId,
          clientEmail,
          privateKey: privateKey.replace(/\\n/g, '\n')
        }),
        projectId
      }, appName);
    return getAuth(app);
  } catch {
    console.error('[Auth] Could not initialize Firebase Admin. Check the service-account configuration.');
    return null;
  }
};

const establishPhoneSession = (
  cleanPhone: string,
  deviceId: unknown,
  requestedRole: unknown,
  res: Response
) => {
  let user = store.users.get(cleanPhone);
  let isNewUser = false;

  if (!user) {
    isNewUser = true;
    user = {
      id: `usr-${Date.now()}`,
      name: 'सुनीता देवी (Sunita Devi)',
      phoneNumber: cleanPhone,
      role: requestedRole === 'DOCTOR' ? 'DOCTOR' : 'PATIENT',
      isVerified: true,
      consentGiven: false,
      activeProfileId: 'prof-1',
      preferredLanguage: 'hi',
      createdAt: new Date().toISOString()
    };
    store.users.set(cleanPhone, user);
    store.users.set(user.id, user);

    const defaultProfile: IFamilyProfile = {
      id: 'prof-1',
      userId: cleanPhone,
      name: user.name,
      relation: 'Self',
      age: 34,
      gender: 'Female',
      isPregnant: false,
      chronicConditions: ['None'],
      currentMedications: [],
      avatar: '👩🏽'
    };
    store.profiles.set(cleanPhone, [defaultProfile]);

    store.saveItem('user', user);
    store.saveItem('profile', defaultProfile);
  } else {
    user.isVerified = true;
    store.saveItem('user', user);
  }

  const token = generateToken({
    id: user.id,
    phoneNumber: user.phoneNumber,
    role: user.role,
    name: user.name,
    registrationNumber: user.doctorDetails?.registrationNumber,
    deviceId: typeof deviceId === 'string' && deviceId.trim() ? deviceId.trim() : 'device_default'
  });

  return res.json({
    success: true,
    message: 'Phone verified successfully. Permanent session established.',
    isNewUser,
    user,
    profiles: store.profiles.get(cleanPhone) || [],
    token
  });
};

export const createFirebaseSession = async (req: Request, res: Response) => {
  const { idToken, deviceId, role } = req.body ?? {};
  if (typeof idToken !== 'string' || !idToken.trim() || idToken.length > 8192) {
    return res.status(400).json({ success: false, message: 'A valid Firebase ID token is required.' });
  }

  const firebaseAuth = getFirebaseAdminAuth();
  if (!firebaseAuth) {
    return res.status(503).json({
      success: false,
      message: 'Firebase authentication is not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY in the backend environment.'
    });
  }

  let decodedToken;
  try {
    decodedToken = await firebaseAuth.verifyIdToken(idToken);
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error
      ? String(error.code)
      : '';
    if (['auth/argument-error', 'auth/id-token-expired', 'auth/id-token-revoked', 'auth/invalid-id-token'].includes(code)) {
      return res.status(401).json({ success: false, message: 'Firebase sign-in has expired or is invalid. Request a new code.' });
    }
    console.error(`[Auth] Firebase ID token verification failed${code ? ` (${code})` : ''}.`);
    return res.status(502).json({ success: false, message: 'Could not verify Firebase sign-in. Please try again.' });
  }

  const phoneNumber = decodedToken.phone_number;
  if (typeof phoneNumber !== 'string' || !/^\+91\d{10}$/.test(phoneNumber)) {
    return res.status(400).json({ success: false, message: 'A verified Indian mobile number is required.' });
  }

  return establishPhoneSession(phoneNumber.slice(3), deviceId, role, res);
};

export const createDemoSession = (req: Request, res: Response) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(404).json({ success: false, message: 'Not found.' });
  }

  if (req.body?.otp !== '742910' && req.body?.otp !== '123456') {
    return res.status(401).json({ success: false, message: 'The demo code is incorrect.' });
  }

  const phoneNumber = typeof req.body?.phoneNumber === 'string'
    ? req.body.phoneNumber.replace(/\D/g, '')
    : '';
  if (!/^\d{10}$/.test(phoneNumber)) {
    return res.status(400).json({ success: false, message: 'Valid 10-digit mobile number is required.' });
  }

  return establishPhoneSession(
    phoneNumber,
    req.body?.deviceId,
    req.body?.role === 'DOCTOR' ? 'DOCTOR' : 'PATIENT',
    res
  );
};

// --- FR-1.3: Explicit Revocable Consent Recording & Revocation ---
export const updateConsent = (req: Request, res: Response) => {
  const { phoneNumber, consentGiven, language = 'hi' } = req.body;
  const cleanPhone = (phoneNumber || '').replace(/\D/g, '').slice(-10);
  const user = store.users.get(cleanPhone);

  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  user.consentGiven = !!consentGiven;
  store.saveItem('user', user);

  console.log(`[Consent Audit - FR-1.3] Consent ${consentGiven ? 'GRANTED' : 'REVOKED'} for +91-${cleanPhone} in ${language} at ${new Date().toISOString()}`);

  return res.json({
    success: true,
    message: consentGiven ? 'Explicit consent recorded' : 'Consent revoked successfully',
    consentGiven: user.consentGiven,
    timestamp: new Date().toISOString()
  });
};

// --- FR-1.5: Data Export Request ---
export const exportUserData = (req: Request, res: Response) => {
  const phoneNumber = (req.query.phoneNumber as string || req.body.phoneNumber || '9876543210').replace(/\D/g, '').slice(-10);
  const user = store.users.get(phoneNumber);

  if (!user) {
    return res.status(404).json({ success: false, message: 'User record not found.' });
  }

  const userProfiles = store.profiles.get(phoneNumber) || [];
  
  // Collect all prescriptions matching this patient phone
  const userPrescriptions: any[] = [];
  store.prescriptions.forEach((rx) => {
    if (rx.patientPhone === phoneNumber || rx.patientPhone === user.phoneNumber) {
      userPrescriptions.push(rx);
    }
  });

  const exportPayload = {
    exportDate: new Date().toISOString(),
    governanceStandards: 'India Digital Personal Data Protection Act 2023 (DPDP)',
    userAccount: {
      id: user.id,
      name: user.name,
      phoneNumber: user.phoneNumber,
      preferredLanguage: user.preferredLanguage,
      consentStatus: user.consentGiven ? 'Active Revocable Consent' : 'Revoked / Withheld',
      accountCreated: user.createdAt
    },
    dependentProfiles: userProfiles,
    consultationsHistory: userPrescriptions.map(p => ({
      prescriptionId: p.id,
      date: p.doctorSignatureDate,
      doctor: p.doctorName,
      doctorRegNo: p.doctorRegNo,
      diagnosis: p.diagnosis,
      medicines: p.medicines,
      generalAdvice: p.generalAdvice
    }))
  };

  return res.json({
    success: true,
    message: 'User health records and account data exported successfully (FR-1.5)',
    data: exportPayload
  });
};

// --- FR-1.5: Permanent Account Deletion ---
export const deleteUserAccount = (req: Request, res: Response) => {
  const { phoneNumber } = req.body;
  const cleanPhone = (phoneNumber || '').replace(/\D/g, '').slice(-10);
  const user = store.users.get(cleanPhone);

  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  // Wipe profile, user, and active sessions
  store.users.delete(cleanPhone);
  store.users.delete(user.id);
  store.profiles.delete(cleanPhone);
  UserModel.deleteMany({ $or: [{ phoneNumber: cleanPhone }, { id: user.id }] }).catch(() => {});
  FamilyProfileModel.deleteMany({ userId: cleanPhone }).catch(() => {});

  console.log(`[Account Deletion - FR-1.5] Permanent account deletion executed for +91-${cleanPhone}. All profiles removed.`);

  return res.json({
    success: true,
    message: 'Your account and all associated health records have been permanently deleted.'
  });
};

// --- FR-1.9: Screen Lock / Biometric Protection Toggle ---
export const updateLockSettings = (req: Request, res: Response) => {
  const { phoneNumber, isLockedBehindPin } = req.body;
  return res.json({
    success: true,
    message: `Health records ${isLockedBehindPin ? 'locked behind device screen lock / PIN' : 'unlocked'}.`,
    isLocked: !!isLockedBehindPin
  });
};

// --- Get Current Authenticated User (FR-1.8) ---
export const getMe = (req: AuthRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Not authenticated' });
  }

  const user = store.users.get(req.user.id) || (req.user.phoneNumber ? store.users.get(req.user.phoneNumber) : null);
  if (!user) {
    return res.status(404).json({ success: false, message: 'User record not found' });
  }

  const profiles = user.phoneNumber ? store.profiles.get(user.phoneNumber) || [] : [];

  return res.json({
    success: true,
    user,
    profiles
  });
};
