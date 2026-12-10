import * as XLSX from 'xlsx';

export interface ParsedWoRow {
  slNo: string;
  size: string;
  rim: string;
  edc: string;
  platform: string;
  type: string;
  brand: string;
  sidewall: string;
  qty: number;
  wtInKgs: number;
  totalWt: number;
  location: string;
  remarks: string;
}

export interface ParsedWorkOrder {
  woNo: string;
  customerName: string;
  revNo: string;
  preparedDate: string;
  totalRowsCount: number;
  skippedRowsCount: number;
  sltlRows: ParsedWoRow[];
}

function cellStr(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(val).trim();
}

function cellNum(val: unknown): number {
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  const parsed = Number(String(val ?? '').replace(/,/g, '').trim());
  return Number.isNaN(parsed) ? 0 : parsed;
}

function firstNonEmptyAfter(row: unknown[], startIdx: number): string {
  for (let i = startIdx + 1; i < row.length; i++) {
    const s = cellStr(row[i]);
    if (s) return s;
  }
  return '';
}

export async function parseWorkOrderExcel(file: File): Promise<ParsedWorkOrder> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheetName =
    wb.SheetNames.find((n) => n.toUpperCase().includes('WORK ORDER')) || wb.SheetNames[0];
  if (!sheetName) {
    throw new Error('No sheets found in the uploaded Excel file.');
  }

  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });

  let woNo = '';
  let revNo = '00';
  let preparedDate = '';
  let customerName = '';
  let headerRowIdx = -1;

  for (let r = 0; r < Math.min(rows.length, 30); r++) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length; c++) {
      const text = cellStr(row[c]);
      const upper = text.toUpperCase();

      if (!woNo && /^WO\s*NO\s*:?/i.test(text)) {
        woNo = firstNonEmptyAfter(row, c);
      }
      if (/^REV\s*NO/i.test(text)) {
        const val = firstNonEmptyAfter(row, c);
        if (val) revNo = val;
      }
      if (!preparedDate && /^PREPARED\s*DATE/i.test(text)) {
        preparedDate = firstNonEmptyAfter(row, c);
      }
      if (!customerName && upper.includes('PLEASE ARRANGE TO PROCESS')) {
        // Customer name is on the next non-empty row
        for (let nr = r + 1; nr < Math.min(rows.length, r + 5); nr++) {
          const nextRow = rows[nr] || [];
          const firstVal = nextRow.map(cellStr).find((v) => v.length > 0);
          if (firstVal) {
            customerName = firstVal;
            break;
          }
        }
      }
    }

    const rowUpper = row.map((v) => cellStr(v).toUpperCase());
    if (
      headerRowIdx === -1 &&
      rowUpper.some((v) => v === 'SIZE') &&
      rowUpper.some((v) => v === 'LOCATION') &&
      rowUpper.some((v) => v === 'QTY')
    ) {
      headerRowIdx = r;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      'Could not find the Work Order table header row (Size, Qty, LOCATION).'
    );
  }

  const headerRow = rows[headerRowIdx].map((v) => cellStr(v).toUpperCase());
  const colIdx = {
    slNo: headerRow.findIndex((h) => h.includes('SL')),
    size: headerRow.findIndex((h) => h === 'SIZE'),
    rim: headerRow.findIndex((h) => h === 'RIM'),
    edc: headerRow.findIndex((h) => h === 'EDC'),
    platform: headerRow.findIndex((h) => h === 'PLATFORM'),
    type: headerRow.findIndex((h) => h === 'TYPE'),
    brand: headerRow.findIndex((h) => h === 'BRAND'),
    sidewall: headerRow.findIndex((h) => h === 'SIDEWALL'),
    qty: headerRow.findIndex((h) => h === 'QTY'),
    wtInKgs: headerRow.findIndex((h) => h.includes('WT. IN KGS') || h === 'WT'),
    totalWt: headerRow.findIndex((h) => h.includes('TOTAL WT')),
    location: headerRow.findIndex((h) => h === 'LOCATION'),
    sunPartNo: headerRow.findIndex((h) => h.includes('SUN PART')),
  };

  const sltlRows: ParsedWoRow[] = [];
  let totalRowsCount = 0;
  let skippedRowsCount = 0;

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const sizeVal = colIdx.size >= 0 ? cellStr(row[colIdx.size]) : '';
    const locVal = colIdx.location >= 0 ? cellStr(row[colIdx.location]) : '';
    const slVal = colIdx.slNo >= 0 ? cellStr(row[colIdx.slNo]) : '';
    const qtyVal = colIdx.qty >= 0 ? cellNum(row[colIdx.qty]) : 0;

    if (sizeVal.toUpperCase() === 'TOTAL' || slVal.toUpperCase().startsWith('DELIVERY')) {
      break;
    }

    // Skip section titles (no location and qty == 0)
    if (!locVal && qtyVal <= 0) {
      continue;
    }

    // Valid item row
    if (sizeVal && qtyVal > 0) {
      totalRowsCount++;
      if (locVal.toUpperCase() !== 'SLTL') {
        skippedRowsCount++;
        continue;
      }

      const remarksParts: string[] = [];
      if (colIdx.sunPartNo >= 0) {
        const sp = cellStr(row[colIdx.sunPartNo]);
        if (sp) remarksParts.push(sp);
        // Check trailing columns after SUN PART NO (e.g., "WITHOUT GRADE AMRKING")
        for (let extra = colIdx.sunPartNo + 1; extra < row.length; extra++) {
          const ex = cellStr(row[extra]);
          if (ex) remarksParts.push(ex);
        }
      }

      sltlRows.push({
        slNo: slVal,
        size: sizeVal,
        rim: colIdx.rim >= 0 ? cellStr(row[colIdx.rim]) : '',
        edc: colIdx.edc >= 0 ? cellStr(row[colIdx.edc]) : '',
        platform: colIdx.platform >= 0 ? cellStr(row[colIdx.platform]) : '',
        type: colIdx.type >= 0 ? cellStr(row[colIdx.type]) : '',
        brand: colIdx.brand >= 0 ? cellStr(row[colIdx.brand]) : '',
        sidewall: colIdx.sidewall >= 0 ? cellStr(row[colIdx.sidewall]) : '',
        qty: qtyVal,
        wtInKgs: colIdx.wtInKgs >= 0 ? cellNum(row[colIdx.wtInKgs]) : 0,
        totalWt: colIdx.totalWt >= 0 ? cellNum(row[colIdx.totalWt]) : 0,
        location: locVal.toUpperCase(),
        remarks: remarksParts.join(' | '),
      });
    }
  }

  return {
    woNo,
    customerName,
    revNo,
    preparedDate,
    totalRowsCount,
    skippedRowsCount,
    sltlRows,
  };
}
