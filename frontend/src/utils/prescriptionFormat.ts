import { Language, PrescriptionMedicine } from '../types';
import { translations } from '../data/translations';

export function getDoctorDisplayName(name: string): string {
  const withoutEnglishAlias = name.trim().replace(/\s*\(\s*Dr\.?\s*[^)]*\)\s*$/i, '');
  const withoutTitle = withoutEnglishAlias.replace(/^(?:Dr\.?|डॉ\.?)\s*/i, '').trim();
  return withoutTitle ? `Dr. ${withoutTitle}` : 'Doctor';
}

export function getLocalizedMedicineTiming(timing: PrescriptionMedicine['timing'], language: Language): string {
  const t = translations[language];
  switch (timing) {
    case 'Before Food': return t.medTimingBeforeFood;
    case 'After Food': return t.medTimingAfterFood;
    case 'With Food': return t.medTimingWithFood;
    case 'Anytime': return t.medTimingAnytime;
  }
}

export function getLocalizedMedicineFrequency(frequency: string, language: Language): string {
  return frequency.trim().toLowerCase() === 'as directed'
    ? translations[language].asDirected
    : frequency;
}

export function getLocalizedMedicineInstruction(
  medicine: PrescriptionMedicine,
  language: Language
): string {
  const localizedInstruction = language === 'hi'
    ? medicine.instructionHi
    : language === 'gu'
      ? medicine.instructionGu
      : '';
  return localizedInstruction && localizedInstruction !== medicine.instructionEn
    ? localizedInstruction
    : medicine.instructionEn;
}
