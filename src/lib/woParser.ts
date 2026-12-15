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

/**
 * Parse LOCATION cell for SLTL:
 * - "SLTL" -> full rowQty
 * - "SLTL LEFT -10 & RIGHT 10" -> full rowQty (keeps LEFT/RIGHT note)
 * - "SLTL(10)+SITL(12)" -> 10 (extracts number inside SLTL(...))
 * - "SITL", "MMN", "PDK" -> not SLTL (skipped)
 */
export function parseSltlFromLocation(
  locRaw: string,
  rowQty: number
): { isSltl: boolean; qty: number; locationNote: string } {
  const loc = String(locRaw || '').trim();
  const upper = loc.toUpperCase();
  if (!/\bSLTL\b/.test(upper)) {
    return { isSltl: false, qty: 0, locationNote: '' };
  }

  // 1. Check explicit SLTL(qty) e.g. "SLTL(10)+SITL(12)" or "SLTL (10)"
  const parenMatches = [...upper.matchAll(/SLTL\s*\(\s*(\d+(?:\.\d+)?)\s*\)/g)];
  if (parenMatches.length > 0) {
    const sum = parenMatches.reduce((acc, m) => acc + (Number(m[1]) || 0), 0);
    return {
      isSltl: sum > 0,
      qty: sum,
      locationNote: `${loc} (WO Total: ${rowQty})`,
    };
  }

  // 2. Check combined location string without parens, e.g. "SLTL 10 + SITL 12" (excluding LEFT/RIGHT)
  const hasOtherLocation = /\b(SITL|MMN|PDK)\b/.test(upper);
  const hasLeftRight = /\b(LEFT|RIGHT)\b/.test(upper);
  if (hasOtherLocation && !hasLeftRight) {
    const inlineMatch = upper.match(/\bSLTL\b\s*[-:=]?\s*(\d+(?:\.\d+)?)\b/);
    if (inlineMatch) {
      const q = Number(inlineMatch[1]) || 0;
      return {
        isSltl: q > 0,
        qty: q,
        locationNote: `${loc} (WO Total: ${rowQty})`,
      };
    }
  }

  // 3. Standard "SLTL" or "SLTL LEFT -10 & RIGHT 10" -> full rowQty
  const extraNote = upper === 'SLTL' ? '' : loc;
  return {
    isSltl: true,
    qty: rowQty,
    locationNote: extraNote,
  };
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
      rowUpper.some((v) => v === 'QTY')
    ) {
      headerRowIdx = r;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      'Could not find the Work Order table header row (Size, Qty).'
    );
  }

  const headerRow = rows[headerRowIdx].map((v) => cellStr(v).toUpperCase());
  const colIdx = {
    slNo: headerRow.findIndex((h) => h.includes('SL') || h.includes('SR')),
    size: headerRow.findIndex((h) => h === 'SIZE'),
    rim: headerRow.findIndex((h) => h === 'RIM'),
    edc: headerRow.findIndex((h) => h === 'EDC'),
    platform: headerRow.findIndex((h) => h === 'PLATFORM'),
    type: headerRow.findIndex((h) => h === 'TYPE'),
    brand: headerRow.findIndex((h) => h === 'BRAND'),
    sidewall: headerRow.findIndex((h) => h.includes('SIDEWALL') || h === 'MESSAGE'),
    qty: headerRow.findIndex((h) => h === 'QTY'),
    wtInKgs: headerRow.findIndex(
      (h) => h.includes('WT. IN KGS') || h.includes('TYRE WT') || h === 'WT'
    ),
    totalWt: headerRow.findIndex((h) => h.includes('TOTAL WT') || h.includes('TOTAL WEIGHT')),
    location: headerRow.findIndex((h) => h === 'LOCATION'),
    sunPartNo: headerRow.findIndex((h) => h.includes('SUN PART') || h.includes('ITN PART')),
  };

  // Fallback: if LOCATION header cell is blank (like in some ITNL WOs), detect column from data
  if (colIdx.location === -1) {
    const counts: Record<number, number> = {};
    for (let r = headerRowIdx + 1; r < Math.min(rows.length, headerRowIdx + 40); r++) {
      const row = rows[r] || [];
      for (let c = 0; c < row.length; c++) {
        if (/\b(SLTL|SITL|MMN|PDK)\b/i.test(cellStr(row[c]))) {
          counts[c] = (counts[c] || 0) + 1;
        }
      }
    }
    let bestCol = -1;
    let bestCnt = 0;
    for (const [cStr, cnt] of Object.entries(counts)) {
      if (cnt > bestCnt) {
        bestCnt = cnt;
        bestCol = Number(cStr);
      }
    }
    if (bestCol !== -1) {
      colIdx.location = bestCol;
    }
  }

  if (colIdx.location === -1) {
    throw new Error('Could not find the LOCATION column in this Work Order.');
  }

  const sltlRows: ParsedWoRow[] = [];
  let totalRowsCount = 0;
  let skippedRowsCount = 0;

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const rowUpper = row.map((v) => cellStr(v).toUpperCase());
    const sizeVal = colIdx.size >= 0 ? cellStr(row[colIdx.size]) : '';
    const locVal = colIdx.location >= 0 ? cellStr(row[colIdx.location]) : '';
    const slVal = colIdx.slNo >= 0 ? cellStr(row[colIdx.slNo]) : '';
    const qtyVal = colIdx.qty >= 0 ? cellNum(row[colIdx.qty]) : 0;

    if (
      sizeVal.toUpperCase() === 'TOTAL' ||
      rowUpper.slice(0, 8).some((v) => v === 'TOTAL' || v === 'GRAND TOTAL') ||
      slVal.toUpperCase().startsWith('DELIVERY') ||
      slVal.toUpperCase().startsWith('NOTE:')
    ) {
      break;
    }

    // Skip section titles / unit subheader rows (e.g. "MARK", "kg")
    if (!locVal && qtyVal <= 0) {
      continue;
    }

    if (sizeVal && qtyVal > 0) {
      totalRowsCount++;
      const parsedLoc = parseSltlFromLocation(locVal, qtyVal);
      if (!parsedLoc.isSltl) {
        skippedRowsCount++;
        continue;
      }

      const remarksParts: string[] = [];
      if (parsedLoc.locationNote) {
        remarksParts.push(parsedLoc.locationNote);
      }
      if (colIdx.sunPartNo >= 0) {
        const sp = cellStr(row[colIdx.sunPartNo]);
        if (sp) remarksParts.push(sp);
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
        qty: parsedLoc.qty,
        wtInKgs: colIdx.wtInKgs >= 0 ? cellNum(row[colIdx.wtInKgs]) : 0,
        totalWt: colIdx.totalWt >= 0 ? cellNum(row[colIdx.totalWt]) : 0,
        location: 'SLTL',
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
