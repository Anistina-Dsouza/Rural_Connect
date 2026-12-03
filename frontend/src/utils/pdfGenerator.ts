import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import html2canvas from 'html2canvas';
import { Language, Prescription } from '../types';
import { translations } from '../data/translations';
import {
  getDoctorDisplayName,
  getLocalizedMedicineFrequency,
  getLocalizedMedicineInstruction,
  getLocalizedMedicineTiming,
} from './prescriptionFormat';

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character);

const getSafeFileName = (name: string, prescriptionId: string): string => {
  const asciiName = name
    .normalize('NFKD')
    .replace(/[^\x00-\x7F]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Patient';
  return `Prescription_${asciiName}_${prescriptionId}.pdf`;
};

export async function generatePrescriptionPdf(
  prescription: Prescription,
  language: Language = 'en'
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const t = translations[language];
  const content = prescription.localizedContent?.[language];
  const patientDoctorName = getDoctorDisplayName(prescription.doctorName);
  const diagnosis = content?.diagnosis || prescription.diagnosis;
  const symptoms = content?.symptoms?.length ? content.symptoms : prescription.symptoms;
  const advice = content?.generalAdvice || prescription.generalAdvice;
  const qrCode = await QRCode.toDataURL(JSON.stringify({
    rxId: prescription.id,
    doctorReg: prescription.doctorRegNo,
    patient: prescription.patientName,
    date: prescription.doctorSignatureDate,
    verificationUrl: `https://ruralcare.gov.in/verify/${prescription.id}`,
  }), {
    width: 180,
    margin: 1,
    color: { dark: '#14532d', light: '#ffffff' },
  });

  const medicineRows = prescription.medicines.map((medicine, index) => {
    const instruction = content?.medicineInstructions?.[medicine.id]
      || getLocalizedMedicineInstruction(medicine, language);

    return `<tr>
      <td class="number">${index + 1}</td>
      <td><strong>${escapeHtml(medicine.name)}</strong><span class="sub">${escapeHtml(medicine.dosage)}</span></td>
      <td>${escapeHtml(getLocalizedMedicineFrequency(medicine.frequency, language))}<span class="sub">${escapeHtml(getLocalizedMedicineTiming(medicine.timing, language))}</span></td>
      <td>${medicine.durationDays} ${escapeHtml(t.daysUnit)}</td>
      <td>${escapeHtml(instruction)}${language !== 'en' && instruction === medicine.instructionEn
        ? `<span class="sub translation-warning">${escapeHtml(t.translationUnavailable)}</span>`
        : ''}</td>
    </tr>`;
  }).join('');

  const container = document.createElement('div');
  container.setAttribute('aria-hidden', 'true');
  container.style.cssText = [
    'position:fixed',
    'left:-10000px',
    'top:0',
    'width:794px',
    'z-index:-1',
  ].join(';');
  container.innerHTML = `
    <article class="prescription">
      <style>
        .prescription {
          box-sizing: border-box;
          width: 794px;
          padding: 28px;
          background: #fff;
          color: #1e293b;
          font: 14px/1.45 "Nirmala UI", "Noto Sans Devanagari", "Noto Sans Gujarati", Arial, sans-serif;
          overflow-wrap: anywhere;
        }
        .prescription * { box-sizing: border-box; }
        .banner {
          margin: -28px -28px 22px;
          padding: 20px 28px;
          color: #fff;
          background: #15803d;
        }
        .banner h1 { margin: 0 0 5px; font-size: 24px; line-height: 1.25; }
        .banner p { margin: 3px 0; font-size: 11px; }
        .section-title {
          margin: 20px 0 9px;
          color: #166534;
          font-size: 15px;
          font-weight: 700;
        }
        .meta { display: flex; gap: 12px; }
        .card {
          flex: 1;
          min-width: 0;
          padding: 13px;
          border: 1px solid #cbd5e1;
          border-radius: 9px;
          background: #f8fafc;
          break-inside: avoid;
        }
        .card h2, .diagnosis h2, .advice h2 {
          margin: 0 0 7px;
          font-size: 12px;
          color: #334155;
        }
        .card p { margin: 4px 0; font-size: 11px; }
        .diagnosis, .advice {
          margin-top: 16px;
          padding: 12px 14px;
          border: 1px solid #bbf7d0;
          border-radius: 8px;
          background: #f0fdf4;
          break-inside: avoid;
        }
        .diagnosis p, .advice p { margin: 4px 0; font-size: 11px; white-space: pre-wrap; }
        .advice { border-color: #fde68a; background: #fefce8; }
        .advice h2 { color: #92400e; }
        table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10px; }
        thead { display: table-header-group; }
        th {
          padding: 8px 6px;
          color: #334155;
          background: #e2e8f0;
          text-align: left;
          font-size: 9px;
        }
        td { padding: 8px 6px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
        tr { break-inside: avoid; page-break-inside: avoid; }
        th:nth-child(1), td:nth-child(1) { width: 6%; }
        th:nth-child(2), td:nth-child(2) { width: 23%; }
        th:nth-child(3), td:nth-child(3) { width: 20%; }
        th:nth-child(4), td:nth-child(4) { width: 12%; }
        th:nth-child(5), td:nth-child(5) { width: 39%; }
        .number { color: #64748b; font-weight: 700; }
        .sub { display: block; margin-top: 3px; color: #64748b; font-size: 9px; }
        .translation-warning { color: #92400e; font-weight: 600; }
        .follow-up { margin-top: 8px !important; color: #78350f; font-weight: 700; }
        .verification {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 20px;
          margin-top: 20px;
          padding-top: 14px;
          border-top: 2px solid #e2e8f0;
          break-inside: avoid;
        }
        .qr { width: 112px; height: 112px; }
        .signature {
          width: 290px;
          padding: 12px;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          text-align: right;
        }
        .signature strong { color: #15803d; font-size: 10px; }
        .signature p { margin: 4px 0; font-size: 9px; }
        .signature .doctor-name { margin: 9px 0; font: italic 18px Georgia, serif; }
      </style>
      <header class="banner">
        <h1>${escapeHtml(t.appTitle)} e-Prescription</h1>
        <p>${escapeHtml(t.prescriptionSubtitle)}</p>
        <p>${escapeHtml(t.rxIdLabel)} ${escapeHtml(prescription.id)} &nbsp; | &nbsp; ${escapeHtml(t.dateLabel)} ${escapeHtml(prescription.doctorSignatureDate)}</p>
      </header>
      <section class="meta">
        <div class="card">
          <h2>${escapeHtml(t.authorizedPractitioner)}</h2>
          <p><strong>${escapeHtml(patientDoctorName)}</strong></p>
          <p>${escapeHtml(t.nmcRegLabel)} ${escapeHtml(prescription.doctorRegNo)}</p>
          <p>${escapeHtml(prescription.doctorCouncil)}</p>
          <p>${escapeHtml(t.videoConsultation)}</p>
        </div>
        <div class="card">
          <h2>${escapeHtml(t.patientDetailsHeading)}</h2>
          <p><strong>${escapeHtml(prescription.patientName)}</strong></p>
          <p>${escapeHtml(t.ageGenderLabel)} ${prescription.patientAge} ${escapeHtml(t.yearsUnit)} / ${escapeHtml(prescription.patientGender === 'Female' ? t.genderFemale : prescription.patientGender === 'Male' ? t.genderMale : t.genderOther)}</p>
          <p>${escapeHtml(t.phoneLabel)} ${escapeHtml(prescription.patientPhone)}</p>
        </div>
      </section>
      <section class="diagnosis">
        <h2>${escapeHtml(t.clinicalDiagnosisFindings)}</h2>
        <p><strong>${escapeHtml(diagnosis)}</strong></p>
        ${language !== 'en' && !content?.diagnosis
          ? `<p class="translation-warning">${escapeHtml(t.translationUnavailable)}</p>`
          : ''}
        <p>${escapeHtml(t.symptomsLabel)} ${escapeHtml(symptoms.join(', '))}</p>
        ${language !== 'en' && !content?.symptoms?.length
          ? `<p class="translation-warning">${escapeHtml(t.translationUnavailable)}</p>`
          : ''}
      </section>
      <h2 class="section-title">${escapeHtml(t.scheduleHeading)}</h2>
      <table>
        <thead><tr>
          <th>#</th>
          <th>${escapeHtml(t.medTableColMedicine)}</th>
          <th>${escapeHtml(t.medTableColFrequency)}</th>
          <th>${escapeHtml(t.medTableColDuration)}</th>
          <th>${escapeHtml(t.medTableColInstructions)}</th>
        </tr></thead>
        <tbody>${medicineRows}</tbody>
      </table>
      <section class="advice">
        <h2>${escapeHtml(t.generalAdviceHeading)}</h2>
        <p>${escapeHtml(advice)}</p>
        ${language !== 'en' && !content?.generalAdvice
          ? `<p class="translation-warning">${escapeHtml(t.translationUnavailable)}</p>`
          : ''}
        ${prescription.followUpDays
          ? `<p class="follow-up">${escapeHtml(t.followUpPrefix)} ${prescription.followUpDays} ${escapeHtml(t.followUpSuffix)}</p>`
          : ''}
      </section>
      <footer class="verification">
        <div>
          <img class="qr" src="${qrCode}" alt="Prescription verification QR code">
          <p><strong>${escapeHtml(t.pharmacistQrHeading)}</strong></p>
          <p>${escapeHtml(t.scanToVerifyText)}</p>
        </div>
        <div class="signature">
          <strong>${escapeHtml(t.digitallySignedBy)}</strong>
          <p class="doctor-name">${escapeHtml(patientDoctorName)}</p>
          <p>${escapeHtml(t.regLabel)} ${escapeHtml(prescription.doctorRegNo)}</p>
          <p>${escapeHtml(t.timestampLabel)} ${escapeHtml(prescription.createdAt.slice(0, 10))}</p>
          <p>Prescription ID: ${escapeHtml(prescription.id)}</p>
        </div>
      </footer>
    </article>`;

  document.body.appendChild(container);
  try {
    await document.fonts.ready;
    const prescriptionElement = container.firstElementChild;
    if (!(prescriptionElement instanceof HTMLElement)) {
      throw new Error('Prescription PDF content could not be prepared.');
    }

    const renderedCanvas = await html2canvas(prescriptionElement, {
      backgroundColor: '#ffffff',
      scale: 2,
      useCORS: false,
      windowWidth: 794,
    });

    const margin = 10;
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const printableWidth = pageWidth - margin * 2;
    const printableHeight = pageHeight - margin * 2;
    const articleTop = prescriptionElement.getBoundingClientRect().top;
    const renderScale = renderedCanvas.width / prescriptionElement.getBoundingClientRect().width;
    const verificationSection = prescriptionElement.querySelector('.verification');
    if (!(verificationSection instanceof HTMLElement)) {
      throw new Error('Prescription verification section could not be prepared.');
    }

    const contentHeight = Math.min(
      renderedCanvas.height,
      Math.ceil((verificationSection.getBoundingClientRect().bottom - articleTop) * renderScale)
    );
    const renderedPage = document.createElement('canvas');
    renderedPage.width = renderedCanvas.width;
    renderedPage.height = contentHeight;
    const pageContext = renderedPage.getContext('2d');
    if (!pageContext) {
      throw new Error('Prescription PDF page could not be rendered.');
    }
    pageContext.drawImage(
      renderedCanvas,
      0,
      0,
      renderedCanvas.width,
      contentHeight,
      0,
      0,
      renderedCanvas.width,
      contentHeight
    );

    const pixelsPerUnit = renderedPage.width / printableWidth;
    const pageSliceHeight = Math.floor(printableHeight * pixelsPerUnit);
    const elementBreakpoints = Array.from(prescriptionElement.querySelectorAll(
      'header, .meta, .diagnosis, .section-title, tbody tr, .advice, .verification'
    ))
      .map((element) => (element.getBoundingClientRect().bottom - articleTop) * renderScale);
    const adviceLineBreakpoints = Array.from(prescriptionElement.querySelectorAll('.advice p'))
      .flatMap((paragraph) => {
        const range = document.createRange();
        range.selectNodeContents(paragraph);
        return Array.from(range.getClientRects())
          .map((rect) => (rect.bottom - articleTop) * renderScale);
      });
    const breakpoints = [...elementBreakpoints, ...adviceLineBreakpoints]
      .map(Math.round)
      .filter((point) => point > 0 && point < renderedPage.height)
      .sort((left, right) => left - right);

    if (renderedPage.height <= pageSliceHeight * 1.05) {
      const fitScale = Math.min(1, pageSliceHeight / renderedPage.height);
      const imageWidth = printableWidth * fitScale;
      const imageHeight = renderedPage.height / pixelsPerUnit * fitScale;
      doc.addImage(
        renderedPage.toDataURL('image/jpeg', 0.92),
        'JPEG',
        margin + (printableWidth - imageWidth) / 2,
        margin,
        imageWidth,
        imageHeight
      );
    } else {
      let verticalOffset = 0;
      while (verticalOffset < renderedPage.height) {
        const maxPageEnd = Math.min(verticalOffset + pageSliceHeight, renderedPage.height);
        const safePageEnd = breakpoints
          .filter((point) =>
            point > verticalOffset + pageSliceHeight * 0.8
            && point <= maxPageEnd
            && renderedPage.height - point > 100
          )
          .pop();
        const sliceEnd = safePageEnd || maxPageEnd;
        const sliceHeight = sliceEnd - verticalOffset;
        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = renderedPage.width;
        pageCanvas.height = sliceHeight;
        const context = pageCanvas.getContext('2d');
        if (!context) {
          throw new Error('Prescription PDF page could not be rendered.');
        }
        context.drawImage(
          renderedPage,
          0,
          verticalOffset,
          renderedPage.width,
          sliceHeight,
          0,
          0,
          renderedPage.width,
          sliceHeight
        );

        if (verticalOffset > 0) doc.addPage();
        const imageHeight = sliceHeight / pixelsPerUnit;
        doc.addImage(
          pageCanvas.toDataURL('image/jpeg', 0.92),
          'JPEG',
          margin,
          margin,
          printableWidth,
          imageHeight
        );
        verticalOffset = sliceEnd;
      }
    }

    doc.save(getSafeFileName(prescription.patientName, prescription.id));
  } finally {
    container.remove();
  }
}
