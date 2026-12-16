import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import { toPng } from 'html-to-image';
import type { InventorySummaryRow, MovementRecord, PeriodReportRow } from '../types/models.ts';

function setStringCells(sheet: XLSX.WorkSheet, stringColIndices: number[], totalRows: number): void {
  for (let r = 1; r < totalRows; r++) {
    for (const c of stringColIndices) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[addr];
      if (cell) {
        cell.t = 's';
        cell.v = String(cell.v ?? '');
        cell.z = '@';
      }
    }
  }
}

export function exportSummaryToExcel(rows: InventorySummaryRow[], orgName: string): void {
  const header = ['الرمز', 'نوع المطبوعة', 'إجمالي المستلم', 'إجمالي المسلّم', 'الرصيد المتبقي'];
  const data = rows.map((r) => [
    r.formTypeCode || '-',
    r.formTypeName,
    r.totalReceived,
    r.totalDelivered,
    r.remaining,
  ]);
  const totals = [
    '',
    'الإجمالي',
    rows.reduce((s, r) => s + r.totalReceived, 0),
    rows.reduce((s, r) => s + r.totalDelivered, 0),
    rows.reduce((s, r) => s + r.remaining, 0),
  ];

  const aoa = [
    [orgName, 'ملخص مخزون المطبوعات المرقمة', `تاريخ التصدير: ${new Date().toISOString().slice(0, 10)}`],
    [],
    header,
    ...data,
    totals,
  ];

  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  sheet['!views'] = [{ rightToLeft: true }];
  sheet['!cols'] = [{ wch: 16 }, { wch: 32 }, { wch: 16 }, { wch: 16 }, { wch: 18 }];
  setStringCells(sheet, [0], aoa.length);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'ملخص المخزون');
  XLSX.writeFile(wb, `ملخص-المخزون-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportMovementsToExcel(movements: MovementRecord[], orgName: string): void {
  const header = [
    'التاريخ',
    'نوع الحركة',
    'رقم المستند',
    'الجهة / الدائرة',
    'نوع المطبوعة',
    'أول رقم تسلسلي',
    'آخر رقم تسلسلي',
    'الكمية',
    'تأكيد تنبيه',
    'الموظف',
    'ملاحظات',
  ];

  const data = movements.map((m) => [
    m.date,
    m.voucherType === 'receipt'
      ? m.receiptSourceType === 'return_from_department'
        ? 'استلام (راجع)'
        : 'استلام'
      : 'تسليم',
    m.documentNumber,
    m.entityName,
    m.formTypeName,
    m.firstSerial,
    m.lastSerial,
    m.quantity,
    m.warningConfirmed ? m.warningNote || 'نعم' : 'لا',
    m.createdByName,
    m.notes || '',
  ]);

  const aoa = [
    [orgName, 'سجل حركات المطبوعات المرقمة', `تاريخ التصدير: ${new Date().toISOString().slice(0, 10)}`],
    [],
    header,
    ...data,
  ];

  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  sheet['!views'] = [{ rightToLeft: true }];
  sheet['!cols'] = [
    { wch: 13 },
    { wch: 12 },
    { wch: 18 },
    { wch: 26 },
    { wch: 24 },
    { wch: 20 },
    { wch: 20 },
    { wch: 12 },
    { wch: 24 },
    { wch: 20 },
    { wch: 24 },
  ];
  // Preserve document number, firstSerial, lastSerial as explicit text cells
  setStringCells(sheet, [2, 5, 6], aoa.length);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'سجل الحركات');
  XLSX.writeFile(wb, `سجل-الحركات-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportPeriodReportToExcel(
  rows: PeriodReportRow[],
  orgName: string,
  startDate: string,
  endDate: string,
): void {
  const periodLabel = startDate === endDate ? `تقرير يوم: ${startDate}` : `تقرير الفترة من ${startDate} إلى ${endDate}`;
  const header = [
    'الرمز',
    'نوع المطبوعة',
    'الرصيد الافتتاحي',
    'المستلم خلال الفترة',
    'المسلّم خلال الفترة',
    'الرصيد الختامي',
  ];

  const data = rows.map((r) => [
    r.formTypeCode || '-',
    r.formTypeName,
    r.openingBalance,
    r.receivedInPeriod,
    r.deliveredInPeriod,
    r.closingBalance,
  ]);

  const totals = [
    '',
    'الإجمالي',
    rows.reduce((s, r) => s + r.openingBalance, 0),
    rows.reduce((s, r) => s + r.receivedInPeriod, 0),
    rows.reduce((s, r) => s + r.deliveredInPeriod, 0),
    rows.reduce((s, r) => s + r.closingBalance, 0),
  ];

  const aoa = [[orgName, periodLabel], [], header, ...data, totals];
  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  sheet['!views'] = [{ rightToLeft: true }];
  sheet['!cols'] = [{ wch: 14 }, { wch: 30 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 18 }];
  setStringCells(sheet, [0], aoa.length);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'تقرير الفترة');
  XLSX.writeFile(wb, `تقرير-المخزون-${startDate}-الى-${endDate}.xlsx`);
}

export async function exportElementToPdf(element: HTMLElement, fileName: string): Promise<void> {
  const dataUrl = await toPng(element, {
    backgroundColor: '#ffffff',
    pixelRatio: 2,
    cacheBust: true,
  });

  const img = new Image();
  img.src = dataUrl;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = (e) => reject(e);
  });

  const pdf = new jsPDF({
    orientation: img.width > img.height ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 24;
  const usableWidth = pageWidth - margin * 2;
  const scaledHeight = (img.height * usableWidth) / img.width;

  let heightLeft = scaledHeight;
  let position = margin;

  pdf.addImage(dataUrl, 'PNG', margin, position, usableWidth, scaledHeight);
  heightLeft -= pageHeight - margin * 2;

  while (heightLeft > 0) {
    position = heightLeft - scaledHeight + margin;
    pdf.addPage();
    pdf.addImage(dataUrl, 'PNG', margin, position, usableWidth, scaledHeight);
    heightLeft -= pageHeight - margin * 2;
  }

  pdf.save(fileName);
}
