import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

// Deliberately not an assessment report: no score, participant or gateway input.
// Same PDF engine, fonts, subsetting, drawing and read-back as the real renderer.
export async function renderProbe(regularBytes, boldBytes, pageCount = 2) {
  if (![2, 8].includes(pageCount)) throw Error('FIXED_WORKLOAD_REQUIRED');
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const regular = await pdf.embedFont(regularBytes, { subset: true });
  const bold = await pdf.embedFont(boldBytes, { subset: true });
  pdf.setTitle('WellBeing Hub - NONCLINICAL runtime probe');
  pdf.setSubject('Synthetic typography benchmark; not an assessment or clinical result');
  pdf.setCreationDate(new Date('2026-01-01T00:00:00Z'));
  pdf.setModificationDate(new Date('2026-01-01T00:00:00Z'));
  for (let p = 0; p < pageCount; p++) {
    const page = pdf.addPage([595.28, 841.89]);
    page.drawText('UJI TEKNIS NONKLINIS', { x: 46, y: 790, size: 21, font: bold });
    for (let row = 0; row < 36; row++) {
      const y = 750 - row * 18;
      page.drawRectangle({ x: 46, y: y - 4, width: 503, height: 17, color: rgb(.95, .98, .96) });
      const text = `Baris ${row + 1}: pengujian font, ukuran, dan integritas berkas PDF.`;
      regular.widthOfTextAtSize(text, 10);
      page.drawText(text, { x: 50, y, font: regular, size: 10 });
    }
    page.drawText(`Halaman ${p + 1}/${pageCount} - Bukan laporan peserta`, { x: 46, y: 30, font: regular, size: 9 });
  }
  const bytes = await pdf.save();
  const loaded = await PDFDocument.load(bytes);
  if (loaded.getPageCount() !== pageCount || loaded.getTitle() !== pdf.getTitle()
    || new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') throw Error('PDF_INVALID');
  return bytes;
}
