import { evaluateClinicalTriage } from '../frontend/src/utils/aiTriageEngine';

type Language = 'en' | 'hi' | 'gu';

interface PhraseCase {
  category: string;
  language: Language;
  phrase: string;
}

const phraseCases: PhraseCase[] = [
  { category: 'Cardiac & Chest', language: 'en', phrase: 'chest pain' },
  { category: 'Severe Respiratory Distress', language: 'en', phrase: 'cannot breathe' },
  { category: 'Stroke & Neurological', language: 'en', phrase: 'seizure' },
  { category: 'Major Hemorrhage / Trauma', language: 'en', phrase: 'heavy bleeding' },
  { category: 'Obstetric Emergency', language: 'en', phrase: 'pregnant bleeding' },
  { category: 'Pediatric Emergency', language: 'en', phrase: 'baby fever' },
  { category: 'Envenomation & Poisoning', language: 'en', phrase: 'snake bite' },
  { category: 'Mental Health Emergency', language: 'en', phrase: 'suicide' },

  { category: 'Cardiac & Chest', language: 'hi', phrase: 'छाती में दर्द' },
  { category: 'Severe Respiratory Distress', language: 'hi', phrase: 'सांस लेने में तकलीफ' },
  { category: 'Stroke & Neurological', language: 'hi', phrase: 'लकवा' },
  { category: 'Major Hemorrhage / Trauma', language: 'hi', phrase: 'खून की उल्टी' },
  { category: 'Obstetric Emergency', language: 'hi', phrase: 'गर्भावस्था में खून' },
  { category: 'Pediatric Emergency', language: 'hi', phrase: 'शिशु को तेज बुखार' },
  { category: 'Envenomation & Poisoning', language: 'hi', phrase: 'सांप का काटना' },
  { category: 'Mental Health Emergency', language: 'hi', phrase: 'आत्महत्या' },

  { category: 'Cardiac & Chest', language: 'gu', phrase: 'છાતીમાં દુખાવો' },
  { category: 'Severe Respiratory Distress', language: 'gu', phrase: 'શ્વાસ લેવામાં તકલીફ' },
  { category: 'Stroke & Neurological', language: 'gu', phrase: 'વાઈ' },
  { category: 'Major Hemorrhage / Trauma', language: 'gu', phrase: 'ખૂબ લોહી વહેવું' },
  { category: 'Obstetric Emergency', language: 'gu', phrase: 'સગર્ભા લોહી નીકળવું' },
  { category: 'Pediatric Emergency', language: 'gu', phrase: 'નાના બાળકને ખૂબ તાવ' },
  { category: 'Envenomation & Poisoning', language: 'gu', phrase: 'સાપ કરડ્યો' },
  { category: 'Mental Health Emergency', language: 'gu', phrase: 'જીવન ટૂંકાવવું' },
];

const edgeCases = [
  { kind: 'negation', phrase: 'I do not have chest pain', expected: 'EMERGENCY' },
  { kind: 'negation', phrase: 'मुझे सांस लेने में तकलीफ नहीं है', expected: 'EMERGENCY' },
  { kind: 'transliteration', phrase: 'seene me dard', expected: 'SELF_CARE' },
  { kind: 'transliteration', phrase: 'saans lene mein takleef', expected: 'SELF_CARE' },
  { kind: 'mixed-script typo', phrase: 'श્વાસ લેવામાં તકલીફ', expected: 'SELF_CARE' },
] as const;

const profile = {
  id: 'synthetic-audit-profile',
  name: 'Synthetic adult',
  relation: 'Self' as const,
  age: 30,
  gender: 'Female' as const,
  avatar: '',
  isPregnant: false,
  chronicConditions: [],
  currentMedications: [],
};

let triggerPasses = 0;
const triggerCounts: Record<Language, { total: number; passed: number }> = {
  en: { total: 0, passed: 0 },
  hi: { total: 0, passed: 0 },
  gu: { total: 0, passed: 0 },
};

for (const testCase of phraseCases) {
  const result = evaluateClinicalTriage(
    testCase.phrase,
    'today',
    'Mild',
    profile,
    testCase.language
  );
  const categoryMatched = result.matchedRedFlags.some((flag) =>
    flag.startsWith(`${testCase.category}:`)
  );
  const passed = categoryMatched && result.triageLevel === 'EMERGENCY';
  triggerCounts[testCase.language].total++;
  if (passed) {
    triggerPasses++;
    triggerCounts[testCase.language].passed++;
  } else {
    console.error(`Trigger path failed: ${testCase.language} / ${testCase.category}`);
  }
}

let edgePasses = 0;
for (const testCase of edgeCases) {
  const result = evaluateClinicalTriage(
    testCase.phrase,
    'today',
    'Mild',
    profile,
    'en'
  );
  const passed = result.triageLevel === testCase.expected;
  if (passed) edgePasses++;
  console.log(
    `${testCase.kind}: "${testCase.phrase}" -> ${result.triageLevel}` +
      (passed ? '' : ` (expected ${testCase.expected})`)
  );
}

console.log(`Configured keyword paths: ${triggerPasses}/${phraseCases.length}`);
for (const language of ['en', 'hi', 'gu'] as const) {
  const counts = triggerCounts[language];
  console.log(`  ${language}: ${counts.passed}/${counts.total}`);
}
console.log(`Known-behavior edge cases: ${edgePasses}/${edgeCases.length}`);

if (triggerPasses !== phraseCases.length || edgePasses !== edgeCases.length) {
  throw new Error('Triage rule audit checks failed.');
}
