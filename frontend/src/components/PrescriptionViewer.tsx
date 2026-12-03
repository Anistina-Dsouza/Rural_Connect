import React, { useState, useEffect } from 'react';
import { Prescription, Language } from '../types';
import { translations } from '../data/translations';
import { generatePrescriptionPdf } from '../utils/pdfGenerator';
import {
  getDoctorDisplayName,
  getLocalizedMedicineFrequency,
  getLocalizedMedicineInstruction,
  getLocalizedMedicineTiming,
} from '../utils/prescriptionFormat';
import QRCode from 'qrcode';
import { 
  FileDown, 
  Share2, 
  QrCode, 
  CheckCircle2, 
  WifiOff, 
  ShieldCheck, 
  Building, 
  Clock, 
  Printer,
  ExternalLink
} from 'lucide-react';

interface PrescriptionViewerProps {
  currentLanguage: Language;
  prescription: Prescription;
  onVerifyPrescription: (id: string) => void;
}

export const PrescriptionViewer: React.FC<PrescriptionViewerProps> = ({
  currentLanguage,
  prescription,
  onVerifyPrescription
}) => {
  const t = translations[currentLanguage];
  const localizedContent = prescription.localizedContent?.[currentLanguage];
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [showShareToast, setShowShareToast] = useState(false);

  useEffect(() => {
    // Generate QR code for pharmacist verification
    QRCode.toDataURL(
      JSON.stringify({
        id: prescription.id,
        doctor: prescription.doctorName,
        reg: prescription.doctorRegNo,
        patient: prescription.patientName,
        date: prescription.doctorSignatureDate
      }),
      { width: 140, margin: 1 }
    ).then((url) => setQrCodeDataUrl(url));
  }, [prescription]);

  const handleDownloadPdf = async () => {
    setIsGeneratingPdf(true);
    try {
      await generatePrescriptionPdf(prescription, currentLanguage);
    } catch (err) {
      console.error('Failed to generate PDF:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleShareWhatsapp = () => {
    const text = `*RuralCare Connect e-Prescription*\nPatient: ${prescription.patientName}\nDoctor: Dr. ${prescription.doctorName} (Reg: ${prescription.doctorRegNo})\nRx ID: ${prescription.id}\nVerification Link: https://ruralcare.gov.in/verify/${prescription.id}`;
    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
    setShowShareToast(true);
    setTimeout(() => setShowShareToast(false), 3000);
  };

  const diagnosis = localizedContent?.diagnosis || prescription.diagnosis;
  const symptoms = localizedContent?.symptoms?.length
    ? localizedContent.symptoms
    : prescription.symptoms;
  const advice = localizedContent?.generalAdvice || prescription.generalAdvice;

  const getMedicineInstruction = (medicine: Prescription['medicines'][number]) => {
    const translated = localizedContent?.medicineInstructions?.[medicine.id]
      || getLocalizedMedicineInstruction(medicine, currentLanguage);
    return translated && translated !== medicine.instructionEn
      ? translated
      : medicine.instructionEn;
  };

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Offline Storage & Verification Header Badge (PRD FR-5.5) */}
      <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 text-emerald-900">
          <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-bold text-sm">{t.officialRxIssued}</h4>
            <p className="text-slate-600 mt-0.5">{t.offlineAvailable}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleDownloadPdf}
            disabled={isGeneratingPdf}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center gap-2 shadow-xs transition"
          >
            <FileDown className="w-4 h-4" />
            <span>{isGeneratingPdf ? t.generatingPdf : t.downloadPdf}</span>
          </button>

          <button
            onClick={handleShareWhatsapp}
            className="px-3.5 py-2 bg-green-600 hover:bg-green-700 text-white font-bold rounded-xl flex items-center gap-2 shadow-xs transition"
          >
            <Share2 className="w-4 h-4" />
            <span>{t.shareWhatsapp}</span>
          </button>
        </div>
      </div>

      {showShareToast && (
        <div className="p-3 bg-slate-900 text-white text-xs rounded-xl text-center shadow-lg animate-bounce">
          {t.whatsappCopiedToast}
        </div>
      )}

      {/* Main Prescription Paper Preview */}
      <div className="bg-white border-2 border-slate-200 rounded-3xl p-6 sm:p-8 shadow-md">
        {/* Paper Header */}
        <div className="border-b-2 border-emerald-600 pb-5 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl">🩺</span>
              <h2 className="text-xl font-black text-slate-900">{t.appTitle} Telemedicine Network</h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {t.prescriptionSubtitle}
            </p>
          </div>

          <div className="text-right">
            <span className="text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-full border border-emerald-200">
              {t.rxIdLabel} {prescription.id}
            </span>
            <p className="text-[11px] text-slate-500 mt-1">{t.dateLabel} {prescription.doctorSignatureDate}</p>
          </div>
        </div>

        {/* Doctor and Patient Meta Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-2xl p-4 mb-6 text-xs">
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
              {t.authorizedPractitioner}
            </span>
            <h4 className="font-bold text-slate-900 text-sm">{getDoctorDisplayName(prescription.doctorName)}</h4>
            <p className="text-slate-600">{t.nmcRegLabel} <span className="font-mono font-semibold">{prescription.doctorRegNo}</span></p>
            <p className="text-slate-500">{prescription.doctorCouncil}</p>
          </div>

          <div>
            <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
              {t.patientDetailsHeading}
            </span>
            <h4 className="font-bold text-slate-900 text-sm">{prescription.patientName}</h4>
            <p className="text-slate-600">{t.ageGenderLabel} {prescription.patientAge} {t.yearsUnit} / {prescription.patientGender}</p>
            <p className="text-slate-500">{t.phoneLabel} {prescription.patientPhone}</p>
          </div>
        </div>

        {/* Clinical Diagnosis */}
        <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3.5 mb-6 text-xs">
          <span className="font-bold text-emerald-800 uppercase text-[10px] block mb-0.5">
            {t.clinicalDiagnosisFindings}
          </span>
          <p className="font-bold text-slate-900 text-sm">{diagnosis}</p>
          {currentLanguage !== 'en' && !localizedContent?.diagnosis && (
            <p className="text-amber-800 text-[10px] mt-1">{t.translationUnavailable}</p>
          )}
          <p className="text-slate-600 text-[11px] mt-0.5">{t.symptomsLabel} {symptoms.join(', ')}</p>
          {currentLanguage !== 'en' && !localizedContent?.symptoms?.length && (
            <p className="text-amber-800 text-[10px] mt-1">{t.translationUnavailable}</p>
          )}
        </div>

        {/* Medication Schedule Table with Bilingual Instructions (PRD FR-5.4) */}
        <div className="mb-6">
          <h3 className="font-bold text-xs uppercase tracking-wider text-slate-700 mb-2">
            {t.scheduleHeading}
          </h3>

          <div className="hidden sm:block border border-slate-200 rounded-2xl overflow-x-auto shadow-xs">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold text-[11px]">
                <tr>
                  <th className="p-3">#</th>
                  <th className="p-3">{t.medTableColMedicine}</th>
                  <th className="p-3">{t.medTableColFrequency}</th>
                  <th className="p-3">{t.medTableColDuration}</th>
                  <th className="p-3">{t.medTableColInstructions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {prescription.medicines.map((med, idx) => (
                  <tr key={med.id} className="hover:bg-slate-50/80">
                    <td className="p-3 font-bold text-slate-400">{idx + 1}</td>
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{med.name}</div>
                      <div className="text-[11px] text-slate-500">{med.dosage}</div>
                    </td>
                    <td className="p-3 text-slate-700">
                      <div className="font-semibold">{getLocalizedMedicineFrequency(med.frequency, currentLanguage)}</div>
                      <div className="text-[10px] text-emerald-700 font-medium">{getLocalizedMedicineTiming(med.timing, currentLanguage)}</div>
                    </td>
                    <td className="p-3 font-semibold text-slate-700">{med.durationDays} {t.daysUnit}</td>
                    <td className="p-3 text-[11px] text-slate-700">
                      <div>{getMedicineInstruction(med)}</div>
                      {currentLanguage !== 'en' && getMedicineInstruction(med) === med.instructionEn && (
                        <div className="text-amber-800 text-[10px] mt-1">{t.translationUnavailable}</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="sm:hidden space-y-3">
            {prescription.medicines.map((med, idx) => (
              <article key={med.id} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                <div className="flex items-start gap-2">
                  <span className="w-6 h-6 shrink-0 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center text-xs font-bold">{idx + 1}</span>
                  <div className="min-w-0">
                    <h4 className="font-bold text-slate-900 break-words">{med.name}</h4>
                    <p className="text-xs text-slate-600">{med.dosage}</p>
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div><dt className="text-slate-500">{t.medTableColFrequency}</dt><dd className="font-semibold break-words">{getLocalizedMedicineFrequency(med.frequency, currentLanguage)}<br />{getLocalizedMedicineTiming(med.timing, currentLanguage)}</dd></div>
                  <div><dt className="text-slate-500">{t.medTableColDuration}</dt><dd className="font-semibold">{med.durationDays} {t.daysUnit}</dd></div>
                </dl>
                <div className="border-t border-slate-100 pt-2 text-xs break-words">
                  <span className="font-semibold text-slate-600">{t.medTableColInstructions}: </span>
                  {getMedicineInstruction(med)}
                  {currentLanguage !== 'en' && getMedicineInstruction(med) === med.instructionEn && (
                    <p className="text-amber-800 text-[10px] mt-1">{t.translationUnavailable}</p>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>

        {/* Advice & Follow up */}
        <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-3.5 mb-6 text-xs text-amber-950">
          <span className="font-bold uppercase text-[10px] text-amber-800 block mb-0.5">
            {t.generalAdviceHeading}
          </span>
          <p className="leading-relaxed whitespace-pre-wrap break-words">{advice}</p>
          {currentLanguage !== 'en' && !localizedContent?.generalAdvice && (
            <p className="text-amber-800 text-[10px] mt-1">{t.translationUnavailable}</p>
          )}
          {prescription.followUpDays && (
            <p className="mt-2 font-bold text-amber-900">
            {t.followUpPrefix} {prescription.followUpDays} {t.followUpSuffix}
            </p>
          )}
        </div>

        {/* Prescription Footer: QR Code & Signature Verification Block */}
        <div className="pt-4 border-t-2 border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-6">
          {/* Pharmacist QR Code (PRD FR-5.6) */}
          <div className="flex items-center gap-3">
            {qrCodeDataUrl ? (
              <img src={qrCodeDataUrl} alt="Prescription Verification QR" className="w-24 h-24 border border-slate-200 rounded-xl p-1" />
            ) : (
              <div className="w-24 h-24 bg-slate-100 rounded-xl flex items-center justify-center">
                <QrCode className="w-10 h-10 text-slate-400" />
              </div>
            )}
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                {t.pharmacistQrHeading}
              </span>
              <p className="text-xs font-bold text-slate-800 mt-0.5">{t.scanToVerifyText}</p>
              <button
                onClick={() => onVerifyPrescription(prescription.id)}
                className="text-xs text-emerald-700 font-bold hover:underline flex items-center gap-1 mt-1"
              >
                <span>{t.openVerificationCheck}</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Digital Signature Box */}
          <div className="border border-slate-200 bg-slate-50 p-3 rounded-xl text-right min-w-[200px]">
            <span className="text-[10px] font-bold text-emerald-700 block uppercase">
              {t.digitallySignedBy}
            </span>
            <div className="font-serif italic text-base font-bold text-slate-900 my-0.5">
              {getDoctorDisplayName(prescription.doctorName)}
            </div>
            <p className="text-[10px] text-slate-500 font-mono">{t.regLabel} {prescription.doctorRegNo}</p>
            <p className="text-[10px] text-slate-400">{t.timestampLabel} {prescription.createdAt.slice(0, 10)}</p>
          </div>
        </div>
      </div>
    </div>
  );
};

