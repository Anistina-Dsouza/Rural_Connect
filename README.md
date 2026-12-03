# RuralCare Connect 🩺🌾
### Full-Stack MERN AI-Assisted Rural Telemedicine & Clinical Triage Platform

[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](LICENSE)
[![Stack: MERN](https://img.shields.io/badge/Stack-MongoDB%20%7C%20Express%20%7C%20React%20%7C%20Node-success.svg)]()
[![Telemedicine Practice Guidelines](https://img.shields.io/badge/Compliant-India%20Telemedicine%202020-blue.svg)](https://www.nmc.org.in/)
[![Build Status](https://img.shields.io/badge/build-passing-brightgreen.svg)]()

> **RuralCare Connect** is a full-stack MERN telemedicine and clinical AI triage platform engineered for residents living far from clinics across rural India (Hindi, Gujarati, English).

---

## 🏛️ Project Architecture (MERN Monorepo)

```
RuralConnect/
├── package.json              # Root orchestrator scripts (dev, build)
├── README.md                 # Complete system documentation
├── .gitignore                # Production ignore rules
│
├── backend/                  # Express.js REST API & Database Service
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── server.ts         # Express server & CORS configuration
│       ├── db.ts             # MongoDB connection with zero-latency in-memory fallback
│       ├── store.ts          # Centralized repository & pilot seed data
│       ├── models/
│       │   └── types.ts      # Clinical & User data schemas
│       ├── controllers/
│       │   ├── authController.ts         # Firebase ID token verification and DPDP consent
│       │   ├── profileController.ts      # Multi-profile household dependent management
│       │   ├── triageController.ts       # AI clinical triage, red-flag escalation, interim advice
│       │   ├── consultationController.ts # Waiting room queue, in-call chat, WebRTC handover
│       │   ├── prescriptionController.ts # Rx builder, Schedule X drug blocker, QR verification
│       │   ├── adminController.ts        # Clinical governance & concordance tracking
│       │   └── facilityController.ts     # Nearby CHC/PHC hospital emergency directory
│       └── routes/
│           └── api.ts                    # Clean unified /api route map
│
└── frontend/                 # React 18 + Vite + TypeScript + Tailwind Client
    ├── package.json
    ├── vite.config.ts
    ├── tailwind.config.js
    └── src/
        ├── services/
        │   ├── api.ts        # Unified API Client connecting to backend
        │   └── firebaseAuth.ts # Firebase Phone Auth and reCAPTCHA helpers
        ├── components/
        │   ├── Header.tsx                # Language switcher, 2G low-data toggle, emergency dialer
        │           ├── OnboardingModal.tsx       # Phone sign-in, SMS OTP entry, spoken OTP
        │   ├── ProfilePicker.tsx         # Household profile switcher (Sunita, Ramesh, Child)
        │   ├── SymptomChat.tsx           # Voice & text AI triage assistant
        │   ├── EmergencyScreen.tsx       # 108/112 dialer & nearby health center locator
        │   ├── ConsultationQueue.tsx     # Virtual waiting room with live countdown
        │   ├── VideoCallRoom.tsx         # Video/Audio consultation room with in-call chat
        │   ├── DoctorConsole.tsx         # Doctor workspace with AI summary & Rx builder
        │   ├── PrescriptionViewer.tsx    # Verifiable e-Prescription with QR & PDF download
        │   ├── PrescriptionVerifier.tsx  # Pharmacist verification portal (/verify)
        │   └── AdminDashboard.tsx        # Clinical governance metrics & safety audit
        ├── data/
        │   ├── translations.ts           # Complete Hindi, Gujarati, English dictionaries
        │   └── clinicalLibrary.ts        # Red flags, non-pharmacological advice, formulary
        ├── utils/
        │   ├── aiTriageEngine.ts         # Clinical triage heuristic evaluation
        │   ├── pdfGenerator.ts           # jsPDF e-Prescription generator with QR code
        │   └── speech.ts                 # Web Speech API recognition & speech synthesis
        └── App.tsx                       # Main application shell with seamless dynamic flow
```

---

## ⚡ REST API Endpoints

| Category | Method | Endpoint | Description |
|----------|--------|----------|-------------|
| **Auth** | `POST` | `/api/auth/firebase-session` | Verifies a Firebase ID token and returns the application session |
| **Auth** | `POST` | `/api/auth/demo-session` | Development-only static OTP session; disabled in production |
| **Auth** | `POST` | `/api/auth/consent` | Stores explicit DPDP Act 2023 consent |
| **Profiles** | `GET` | `/api/profiles` | Fetches all dependent profiles for account |
| **Profiles** | `POST` | `/api/profiles/add` | Adds new family member (Child, Elder, etc.) |
| **Profiles** | `POST` | `/api/profiles/switch` | Switches active household profile |
| **Triage** | `POST` | `/api/triage/assess` | AI clinical triage evaluation & doctor summary |
| **Queue** | `POST` | `/api/queue/join` | Enqueues patient in virtual waiting room |
| **Queue** | `GET` | `/api/queue/:id` | Polls live queue position and wait time |
| **Consultation**| `POST` | `/api/consultations/:id/chat` | Sends in-call text message |
| **Consultation**| `POST` | `/api/consultations/:id/end` | Concludes consultation session |
| **Consultation**| `GET` | `/api/consultations/:id/agora-token` | Issues a short-lived Agora RTC token to an authenticated participant |
| **Prescriptions**| `POST`| `/api/prescriptions` | Issues e-prescription with drug safety check |
| **Prescriptions**| `GET` | `/api/prescriptions/:id` | Fetches prescription by ID |
| **Prescriptions**| `GET` | `/api/prescriptions/verify/:id` | Pharmacist QR code verification portal |
| **Admin** | `GET` | `/api/admin/metrics` | Clinical governance KPIs (emergency recall &ge;99%) |
| **Admin** | `GET` | `/api/admin/audit` | Clinical review audit log |
| **Facilities** | `GET` | `/api/facilities` | Nearby emergency centers & first-aid guidelines (FR-3) |
| **Consultation**| `POST` | `/api/consultations/:id/reconnect` | 5-minute reconnect grace window (FR-4.3) |
| **Consultation**| `POST` | `/api/consultations/:id/bandwidth` | Dynamic bandwidth mode switching (FR-4.2) |
| **Consultation**| `POST` | `/api/consultations/:id/referral` | In-person clinical referral note builder (FR-4.5) |
| **Prescriptions**| `GET` | `/api/prescriptions/phone/:phone` | Offline-cached prescriptions by phone (FR-5.5) |
| **ASHA** | `GET` | `/api/asha/households` | Assigned village household cluster roster (FR-6.1) |
| **ASHA** | `POST` | `/api/asha/vitals` | Doorstep clinical vitals logging (FR-6.2) |
| **ASHA** | `GET` | `/api/asha/vitals/:phone` | Patient doorstep vitals history (FR-6.2) |
| **ASHA** | `POST` | `/api/asha/sync` | Batch synchronization for offline vitals (FR-6.4) |
| **Follow-up** | `POST` | `/api/follow-up/check-in` | Post-prescription recovery check-in (FR-6.5) |
| **Follow-up** | `GET` | `/api/follow-up/:prescriptionId` | Prescription check-in audit history (FR-6.5) |

---

## 🧪 Automated Clinical Test Suite (100% PRD Verification)

Run all clinical and functional tests across all sections:
```bash
npm test
```

This executes the complete automated test matrix:
- **`backend/test/fr1.test.mjs`**: Section 7.1 Account, Registration, Multi-Profile & DPDP Consent (FR-1.1 - FR-1.9)
- **`backend/test/fr2.test.mjs`**: Section 7.2 AI Symptom Chat, Red Flags & Zero AI Rx (FR-2.1 - FR-2.9)
- **`backend/test/fr3.test.mjs`**: Section 7.3 Emergency Hotlines (108/112/102/14416), Facilities & First Aid (FR-3.1 - FR-3.3)
- **`backend/test/fr4.test.mjs`**: Section 7.4 Virtual Waiting Room, 150kbps Low-Bandwidth Mode, 5-Min Reconnect Grace Window & In-Person Referral (FR-4.1 - FR-4.7)
- **`backend/test/fr5.test.mjs`**: Section 7.5 Digital Prescription, QR Verification, Trilingual Schedule & Schedule X Drug Blocker (FR-5.1 - FR-5.7)
- **`backend/test/fr6.test.mjs`**: Section 7.6 ASHA Doorstep Vitals (BP, SpO2, Temp, Sugar), Offline Sync & Interactive Follow-Up Check-In (FR-6.1 - FR-6.5)
- **`backend/test/fr7.test.mjs`**: Section 7.7 Doctor NMC Verification, Clinical Governance KPIs (&ge;99% recall, &lt;5% discordance) & Audit Log (FR-7.1 - FR-7.4)
- **`test/triageEngine.test.mjs`**: Heuristic clinical safety validation

---

## 🚀 Running the Project

### 1. Start Both Frontend & Backend Together
From the root directory:
```bash
npm run dev
```

- **Frontend Client:** [http://localhost:3000](http://localhost:3000)
- **Backend API:** [http://localhost:5000/api](http://localhost:5000/api)
- **API Health Check:** [http://localhost:5000/health](http://localhost:5000/health)

### 2. Independent Service Scripts
```bash
# Start backend server only
npm run dev:backend

# Start frontend client only
npm run dev:frontend

# Build both services for production
npm run build
```

### Agora Video Calls

Set `AGORA_APP_ID` and `AGORA_APP_CERTIFICATE` in `backend/.env` using credentials from the Agora Console. The backend issues consultation-scoped RTC tokens that expire after one hour; the certificate is never sent to the browser. Both the patient and assigned doctor must be signed in to join the same consultation channel.

### Gemini Symptom Chat

To enable Gemini-powered symptom intake, add `GEMINI_API_KEY` to `backend/.env` (optionally set `GEMINI_MODEL`, which defaults to `gemini-2.5-flash`):

```env
GEMINI_API_KEY=your_google_ai_studio_api_key
GEMINI_MODEL=gemini-2.5-flash
```

Keep the key on the backend; do not add it to frontend environment variables or commit it. Without a configured key, symptom chat uses the deterministic rule-based fallback.

### Phone OTP Verification

Sign-in, signup, and onboarding use Firebase Phone Authentication. In Firebase Console, create a project, register a Web app, enable **Authentication → Phone**, and add the app's local/deployed domains to the authorized domains list. Firebase phone SMS may be billable; for development, configure Firebase test phone numbers to verify the flow without delivering SMS.

The Vite development app also provides a local static demo flow, so Firebase configuration is not needed for local UI testing. Sign In uses `742910`; Sign Up and onboarding use `123456`. The backend demo-session endpoint is disabled when `NODE_ENV=production`. Production builds continue to use Firebase and never accept these demo codes.

Set the Web app config in `frontend/.env.local`:

```env
VITE_FIREBASE_API_KEY=your_web_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_APP_ID=your_web_app_id
```

For the backend, create a service-account key in Firebase Console → Project settings → Service accounts. Keep the downloaded JSON private and copy its `project_id`, `client_email`, and `private_key` values into `backend/.env`:

```env
FIREBASE_PROJECT_ID=your_project_id
FIREBASE_CLIENT_EMAIL=your_service_account_email
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
```

The backend verifies Firebase ID tokens before issuing its application JWT. Never expose or commit the service-account private key. Restart both frontend and backend after changing environment variables. The Firebase web API key is public configuration; the service-account private key is secret.

---

## 🛡️ Telemedicine & Safety Compliance

1. **Zero AI Diagnosis & Prescriptions (`FR-2.4`, `FR-2.5`)**:
   The AI assistant acts exclusively as a triage and guidance tool. It never diagnoses and never recommends prescription medications or specific doses.
2. **Statutory Drug Safety Block (`FR-5.7`)**:
   Controlled substances (Schedule X, narcotics, sedatives) are blocked from teleconsultation prescriptions per National Medical Commission (NMC) Guidelines 2020.
3. **Emergency Escalation (`FR-2.6`, `FR-3.1`)**:
   Red flags (cardiac, acute respiratory distress, stroke signs, severe hemorrhage, obstetric complications, infant fever) trigger direct escalation to the 108 Ambulance protocol.
