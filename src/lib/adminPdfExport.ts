import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import type { PageOrientation } from './adminDocxExport';

/**
 * Exports the rendered A4 administrative preview element (using Times New Roman / Tinos
 * and SVG vector line shapes — no CSS underline) into a crisp multi-page A4 PDF file.
 */
export async function exportAdminReportToPdf(
  element: HTMLElement,
  orientation: PageOrientation,
  fileNameBase: string
): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const canvas = await html2canvas(element, {
    scale: 2.2,
    useCORS: true,
    backgroundColor: '#ffffff',
    logging: false,
  });

  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidthMm = orientation === 'landscape' ? 297 : 210;
  const pageHeightMm = orientation === 'landscape' ? 210 : 297;

  const imgWidthMm = pageWidthMm;
  const imgHeightMm = (canvas.height * imgWidthMm) / canvas.width;

  const imgData = canvas.toDataURL('image/png', 1.0);

  let remainingHeight = imgHeightMm;
  let positionY = 0;

  pdf.addImage(imgData, 'PNG', 0, positionY, imgWidthMm, imgHeightMm, undefined, 'FAST');
  remainingHeight -= pageHeightMm;

  while (remainingHeight > 1) {
    positionY -= pageHeightMm;
    pdf.addPage('a4', orientation);
    pdf.addImage(imgData, 'PNG', 0, positionY, imgWidthMm, imgHeightMm, undefined, 'FAST');
    remainingHeight -= pageHeightMm;
  }

  pdf.save(`${fileNameBase}.pdf`);
}
