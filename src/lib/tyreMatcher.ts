import type { ParsedWoRow } from './woParser';

export interface TyreMasterDto {
  _id: string;
  pid: string;
  pid2: string;
  category: string;
  greenTyreWeight: number;
  curingTime: string;
  comType: string;
  tyreName: string;
  rowOrder: number;
}

export interface AliasDto {
  signature: string;
  tyreMasterId: string;
  tyreName: string;
}

export interface MatchCandidate {
  tyre: TyreMasterDto;
  score: number;
  reason: string;
}

export interface ParsedMasterComponents {
  size: string;
  rim: string;
  type: string;
  brand: string;
  sidewall: string;
  edc: string;
}

export interface RowMatchResult {
  row: ParsedWoRow;
  signature: string;
  sizeDimensionLabel: string;
  sameSizeTyres: TyreMasterDto[];
  sameSizeAndTypeTyres: TyreMasterDto[];
  sameSizeTypeBrandTyres: TyreMasterDto[];
  matchedTyre: TyreMasterDto | null;
  confidence: 'high' | 'none';
  matchType: 'exact' | 'fuzzy' | 'manual' | 'new_tyre';
  score: number;
  candidates: MatchCandidate[];
  reason: string;
}

function cleanToken(val: string): string {
  // Trim whitespace and leading/trailing dashes (e.g. "-P-" -> "P", "-" -> "")
  const s = String(val || '')
    .trim()
    .replace(/^-+|-+$/g, '')
    .trim()
    .toUpperCase();
  return !s || s === 'N/A' || s === 'NONE' ? '' : s;
}

function compact(val: string): string {
  return String(val || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function normalizeRimNum(rimRaw: string): string {
  const r = cleanToken(rimRaw);
  // Ignore non-numeric rim values like "SM" in POB Work Orders
  if (!r || !/\d/.test(r)) return '';
  const n = Number(r);
  if (!Number.isNaN(n) && n > 0) {
    return n.toFixed(2);
  }
  return r;
}

function formatRimVariants(rimRaw: string): string[] {
  const r = cleanToken(rimRaw);
  if (!r || !/\d/.test(r)) return [];
  const num = Number(r);
  if (!Number.isNaN(num) && num > 0) {
    return Array.from(new Set([num.toFixed(2), String(num), r]));
  }
  return [r];
}

function extractEdcNumber(edcRaw: string): string {
  const cleaned = cleanToken(edcRaw);
  if (!cleaned) return '';
  const m = cleaned.match(/(\d+)/);
  return m ? m[1] : cleaned;
}

/**
 * Normalize type string for 3 <-> 2 compound equivalence:
 * e.g. "P13X" -> "P12X", "P33" -> "P32"
 */
function normalizeTypeForCompare(t: string): string {
  const s = cleanToken(t);
  if (!s) return '';
  if (s.endsWith('3')) return `${s.slice(0, -1)}2`;
  if (/3[X4]$/.test(s)) return `${s.slice(0, -2)}2${s.slice(-1)}`;
  return s;
}

/**
 * Parse a Master Tyre Name into structured parts:
 * - SRT example: "10.00-20SM7.50-M12X-NUMA(FORTE)" ->
 *   size="100020SM", rim="7.50", type="M12X", brand="NUMA", sidewall="FORTE"
 * - POB example: "36X14X30SMP(NUMA)" ->
 *   size="36X14X30SM", rim="", type=comType("P5"), brand="NUMA", sidewall="P"
 */
export function parseMasterTyreName(
  tyreName: string,
  comType = ''
): ParsedMasterComponents {
  const raw = String(tyreName || '').trim().toUpperCase();
  const edcMatch = raw.match(/\bEDC\s*([0-9A-Z]+)/);
  const edc = edcMatch ? edcMatch[1] : '';

  // 1. SRT / TLH structured pattern: <Size>[ ]<Tread> <Rim>-<Type>-<Brand>(<Sidewall>)
  const srtMatch = raw.match(
    /^([0-9./X-]+?\s*(?:LUG|SM|RIB|R4|ND|SAT|DTT|DIRECTIONAL))\s*([0-9]+(?:\.[0-9]+)?)\s*-\s*([A-Z0-9]+)\s*-\s*(.+)\(([^()]*)\)(.*)$/
  );
  if (srtMatch) {
    const size = compact(srtMatch[1]);
    const rim = normalizeRimNum(srtMatch[2]);
    const type = srtMatch[3].trim();
    let brand = srtMatch[4].trim();
    let sidewall = srtMatch[5].trim();
    const tail = srtMatch[6].trim();
    if (brand === 'DTT' && tail) {
      brand = `${brand} ${tail}`;
    }
    if (sidewall === '-') sidewall = '';
    return { size, rim, type, brand, sidewall, edc };
  }

  // 2. POB / APW structured pattern: <Size>(SM|ML|SAT|APW)(XP|XD|P|D)?(<Brand>)[extras]
  const pobMatch = raw.match(
    /^([0-9/]+X[0-9/]+(?:X[0-9/]+)?)(SM|ML|SAT|APW)(XP|XD|P|D)?\(([^()]+)\)(.*)$/
  );
  if (pobMatch) {
    const size = compact(`${pobMatch[1]}${pobMatch[2]}`);
    const sidewall = (pobMatch[3] || '').trim();
    const brand = pobMatch[4].trim();
    const type = cleanToken(comType);
    return { size, rim: '', type, brand, sidewall, edc };
  }

  // 3. Fallback generic extraction (SKS / PBB / SS / special)
  const parenBrand = raw.match(/\(([^()]+)\)/);
  return {
    size: '',
    rim: '',
    type: '',
    brand: parenBrand ? parenBrand[1].trim() : '',
    sidewall: '',
    edc,
  };
}

export function buildRowSignature(row: ParsedWoRow): string {
  return [
    compact(row.size),
    normalizeRimNum(row.rim),
    compact(row.edc),
    compact(row.platform),
    compact(row.type),
    compact(row.brand),
    compact(row.sidewall),
  ].join('|');
}

function extractSizeCore(sizeRaw: string): {
  fullCompact: string;
  dimPart: string;
  dimVariants: string[];
  treadTokens: string[];
  hasAer: boolean;
} {
  // Strip parenthetical metric sizes like "(254/127-165)" in "10X5X61/2(254/127-165)SM"
  const upper = String(sizeRaw || '')
    .trim()
    .toUpperCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const hasAer = /\bAER\b|APERTURE|APPERTURE/.test(upper);
  const parts = upper.split(/\s+/).filter(Boolean);

  // Extract dimension prefix before tread words (SM, LUG, RIB, ND1, R4, etc.)
  const firstTok = parts[0] || '';
  const dimTreadSplit = firstTok.match(
    /^([0-9./X-]+?)(LUG|SM|ML|SAT|RIB|ND1|ND|R4|APW)$/
  );
  const dimPart = dimTreadSplit ? dimTreadSplit[1] : firstTok;
  const splitTread = dimTreadSplit ? [dimTreadSplit[2]] : [];
  const treadTokens = [...splitTread, ...parts.slice(1)].filter((t) => t !== 'AER');

  const dimCompact = compact(dimPart);
  const fullCompact = compact(`${dimPart}${treadTokens.join('')}`);

  // For 3-part POB sizes like 10X5X61/2, keep the full 3-part prefix; for 31X10-20 allow 31X10
  const parts3 = dimPart.match(/^([0-9/]+X[0-9/]+X[0-9/]+)$/);
  const basePairMatch = !parts3 ? dimPart.match(/^([0-9./]+X[0-9./]+)[X-]/) : null;

  const dimVariants = Array.from(
    new Set([
      fullCompact,
      dimCompact,
      dimCompact.replace(/^(\d+X\d+)(\d{2})$/, '$1X$2'),
      compact(dimPart.replace('-', 'X')),
      basePairMatch ? compact(basePairMatch[1]) : '',
    ])
  ).filter(Boolean);

  return {
    fullCompact,
    dimPart,
    dimVariants,
    treadTokens,
    hasAer,
  };
}

function matchesSizePrefix(tyreNameCompact: string, dimVariants: string[]): boolean {
  return dimVariants.some(
    (dv) => tyreNameCompact.startsWith(dv) || tyreNameCompact.includes(dv)
  );
}

function matchesWoType(
  tyre: TyreMasterDto,
  parsed: ParsedMasterComponents,
  woTypeRaw: string
): boolean {
  const woType = cleanToken(woTypeRaw);
  if (!woType) return true;
  const woTypeNorm = normalizeTypeForCompare(woType);
  const typeBase = woType.replace(/[X4]$/, '');
  const typeBaseNorm = normalizeTypeForCompare(typeBase);
  const comUpper = cleanToken(tyre.comType);
  const tNameUpper = tyre.tyreName.toUpperCase();

  // P5N (non-marking P5) matches Master Com type NM (e.g. 10X5X61/2SMP(TOTALSOURCE)NM)
  if (woType === 'P5N' && (comUpper === 'NM' || comUpper === 'P5N')) {
    return true;
  }

  if (parsed.type) {
    const pNorm = normalizeTypeForCompare(parsed.type);
    if (
      parsed.type === woType ||
      parsed.type === typeBase ||
      pNorm === woTypeNorm ||
      pNorm === typeBaseNorm
    ) {
      return true;
    }
  }

  if (
    comUpper === woType ||
    comUpper === typeBase ||
    comUpper === woTypeNorm ||
    comUpper === typeBaseNorm
  ) {
    return true;
  }

  const escWo = woType.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`(?<![A-Z0-9])${escWo}(?![A-Z0-9])`).test(tNameUpper)) {
    return true;
  }
  return false;
}

function matchesWoBrand(
  tyre: TyreMasterDto,
  parsed: ParsedMasterComponents,
  woBrandRaw: string
): boolean {
  const brand = cleanToken(woBrandRaw);
  if (!brand) return true;
  const brandCompact = compact(brand);
  const parsedBrandCompact = compact(parsed.brand);
  const tNameUpper = tyre.tyreName.toUpperCase();
  const tNameCompact = compact(tNameUpper);

  // Word-boundary match or compacted match (so "TOTAL SOURCE" matches "TOTALSOURCE")
  const esc = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactRe = new RegExp(`(?<![A-Z0-9])${esc}(?![A-Z0-9])`);
  const escCompact = brandCompact.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactCompactRe = new RegExp(`(?<![A-Z0-9])${escCompact}(?![A-Z0-9])`);

  if (
    parsedBrandCompact === brandCompact ||
    (parsed.brand && exactRe.test(parsed.brand)) ||
    exactCompactRe.test(parsedBrandCompact)
  ) {
    return true;
  }

  if (
    tNameUpper.includes(`(${brand})`) ||
    exactRe.test(tNameUpper) ||
    exactCompactRe.test(tNameCompact)
  ) {
    return true;
  }

  // Handle common TS <-> TOTALSOURCE alias in Master
  if (brandCompact === 'TOTALSOURCE') {
    return /\bTS\b|\(TS\)/.test(tNameUpper) || parsedBrandCompact === 'TS';
  }

  return false;
}

function scoreMasterCandidate(
  row: ParsedWoRow,
  tyre: TyreMasterDto,
  parsedMaster: ParsedMasterComponents
): { score: number; reasons: string[] } {
  const tNameUpper = tyre.tyreName.toUpperCase();
  const tNameCompact = compact(tNameUpper);
  const comUpper = cleanToken(tyre.comType);

  const { fullCompact, dimPart, dimVariants, treadTokens, hasAer } = extractSizeCore(
    row.size
  );
  const dimCompact = compact(dimPart);

  if (!matchesSizePrefix(tNameCompact, dimVariants)) {
    return { score: 0, reasons: [] };
  }

  let score = 25;
  const reasons: string[] = [];

  const woRimNorm = normalizeRimNum(row.rim);
  const rimVariants = formatRimVariants(row.rim);
  const edcNum = extractEdcNumber(row.edc);
  const platform = cleanToken(row.platform);
  const woType = cleanToken(row.type);
  const woTypeNorm = normalizeTypeForCompare(woType);
  const brand = cleanToken(row.brand);
  const brandCompact = compact(brand);
  const sidewall = cleanToken(row.sidewall);

  // 1. Structured Size check (e.g. "10.00-20SM" vs "10.00-20LUG")
  if (parsedMaster.size) {
    if (parsedMaster.size === fullCompact) {
      score += 22;
      reasons.push(`Size=${dimPart}`);
    } else if (parsedMaster.size.startsWith(dimCompact)) {
      score -= 22;
    }
  } else {
    if (tNameCompact.startsWith(fullCompact) || tNameCompact.startsWith(dimCompact)) {
      score += 14;
      reasons.push(`Size=${dimPart}`);
    } else {
      score += 4;
    }
  }

  // 2. Rim check
  if (woRimNorm) {
    if (parsedMaster.rim) {
      if (parsedMaster.rim === woRimNorm) {
        score += 18;
        reasons.push(`Rim=${woRimNorm}`);
      } else {
        score -= 25;
      }
    } else if (rimVariants.length > 0) {
      const rimMatched = rimVariants.some((rv) => {
        const escaped = rv.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(?<![0-9.])${escaped}(?![0-9.])`).test(tNameUpper);
      });
      if (rimMatched) {
        score += 14;
        reasons.push(`Rim=${woRimNorm}`);
      } else {
        score -= 16;
      }
    }
  }

  // 3. Type / Com Type check (including P12X <-> P13X/P12 and P5N <-> NM)
  if (woType) {
    const typeBase = woType.replace(/[X4]$/, '');
    const typeBaseNorm = normalizeTypeForCompare(typeBase);
    const parsedTypeNorm = normalizeTypeForCompare(parsedMaster.type);

    if (parsedMaster.type && (parsedMaster.type === woType || parsedTypeNorm === woTypeNorm)) {
      score += 22;
      reasons.push(`Type=${woType}`);
    } else if (woType === 'P5N' && (comUpper === 'NM' || comUpper === 'P5N')) {
      score += 20;
      reasons.push(`ComType=${tyre.comType}`);
    } else if (
      comUpper === woType ||
      comUpper === woTypeNorm ||
      comUpper === typeBase ||
      comUpper === typeBaseNorm
    ) {
      score += 20;
      reasons.push(`ComType=${tyre.comType}`);
    } else if (
      new RegExp(
        `(?<![A-Z0-9])${woType.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Z0-9])`
      ).test(tNameUpper)
    ) {
      score += 18;
      reasons.push(`Type=${woType}`);
    } else {
      score -= 20;
    }
  }

  // 4. Brand check (compacted exact match preferred: "TOTAL SOURCE" == "TOTALSOURCE")
  if (brand) {
    const parsedBrandCompact = compact(parsedMaster.brand);
    const esc = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const exactBrandRe = new RegExp(`(?<![A-Z0-9])${esc}(?![A-Z0-9])`);
    const escCompact = brandCompact.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const exactCompactRe = new RegExp(`(?<![A-Z0-9])${escCompact}(?![A-Z0-9])`);

    if (parsedBrandCompact === brandCompact || exactBrandRe.test(parsedMaster.brand)) {
      score += 20;
      reasons.push(`Brand=${brand}`);
    } else if (
      exactCompactRe.test(tNameCompact) ||
      tNameUpper.includes(`(${brand})`) ||
      exactBrandRe.test(tNameUpper)
    ) {
      score += 18;
      reasons.push(`Brand=${brand}`);
    } else if (
      brandCompact === 'TOTALSOURCE' &&
      (parsedBrandCompact === 'TS' || /\bTS\b|\(TS\)/.test(tNameUpper))
    ) {
      score += 12;
      reasons.push('Brand=TS');
    } else if (tNameCompact.includes(brandCompact)) {
      score += 8;
    } else {
      score -= 24;
    }
  }

  // 5. Sidewall check ("-P-" already cleaned to "P")
  if (sidewall) {
    if (parsedMaster.sidewall && parsedMaster.sidewall === sidewall) {
      score += 18;
      reasons.push(`Sidewall=${sidewall}`);
    } else if (tNameUpper.includes(`(${sidewall})`)) {
      score += 14;
      reasons.push(`Sidewall=${sidewall}`);
    } else if (
      platform === 'SM' &&
      (sidewall === 'P' || sidewall === 'D') &&
      tNameUpper.includes(`SM${sidewall}`)
    ) {
      score += 14;
      reasons.push(`SM${sidewall}`);
    } else if (parsedMaster.sidewall && parsedMaster.sidewall !== sidewall) {
      score -= 18;
    } else {
      score -= 8;
    }
  } else if (parsedMaster.sidewall && parsedMaster.sidewall !== '-') {
    score -= 6;
  }

  // 6. Platform / Tread tokens
  if (platform) {
    const platAlt =
      platform === 'NU'
        ? 'LUG'
        : platform === 'SMOOTH'
          ? 'SM'
          : platform.replace(/\d+$/, '');
    if (tNameUpper.includes(platform) || (platAlt && tNameUpper.includes(platAlt))) {
      score += 6;
    }
  }
  for (const tok of treadTokens) {
    const tokAlt = tok.replace(/\d+$/, '');
    if (tNameUpper.includes(tok) || (tokAlt && tNameUpper.includes(tokAlt))) {
      score += 5;
    }
  }

  // 7. Aperture check
  if (hasAer) {
    if (/APERTURE|APPERTURE/.test(tNameUpper) && !/WITHOUT\s*AP/.test(tNameUpper)) {
      score += 6;
    }
  }

  // 8. EDC check
  if (edcNum) {
    if (
      parsedMaster.edc === edcNum ||
      tNameUpper.includes(`EDC ${edcNum}`) ||
      tNameUpper.includes(`EDC${edcNum}`)
    ) {
      score += 22;
      reasons.push(`EDC ${edcNum}`);
    } else {
      score -= 35;
      reasons.push(`Missing EDC ${edcNum}`);
    }
  } else if (parsedMaster.edc || tNameUpper.includes('EDC ')) {
    score -= 15;
  }

  // 9. Slight tie-breakers (don't penalize NM if WO type itself is NM or ends in N like P5N)
  const isWoNm = woType === 'NM' || woType === 'P5N' || woType.includes('N');
  if (tNameUpper.includes('NO GRADE MARK') && !row.remarks.toUpperCase().includes('GRADE')) {
    score -= 2;
  }
  if (/\bNM\b/.test(tNameUpper) && !isWoNm) {
    score -= 12;
  }
  if (/\bEUDR\b/.test(tNameUpper) && !row.remarks.toUpperCase().includes('EUDR')) {
    score -= 6;
  }

  return { score, reasons };
}

export function matchWorkOrderRows(
  rows: ParsedWoRow[],
  tyres: TyreMasterDto[],
  _aliases: AliasDto[] = []
): RowMatchResult[] {
  const parsedCache = tyres.map((t) => ({
    tyre: t,
    compactName: compact(t.tyreName),
    parsed: parseMasterTyreName(t.tyreName, t.comType),
  }));

  return rows.map((row) => {
    const signature = buildRowSignature(row);
    const { dimPart, dimVariants } = extractSizeCore(row.size);

    const sameSizeScored: {
      tyre: TyreMasterDto;
      score: number;
      reason: string;
      typeMatched: boolean;
      brandMatched: boolean;
    }[] = [];

    for (const { tyre, compactName, parsed } of parsedCache) {
      if (!matchesSizePrefix(compactName, dimVariants)) continue;
      const { score, reasons } = scoreMasterCandidate(row, tyre, parsed);
      sameSizeScored.push({
        tyre,
        score,
        reason: reasons.join(', ') || `Size ${dimPart}`,
        typeMatched: matchesWoType(tyre, parsed, row.type),
        brandMatched: matchesWoBrand(tyre, parsed, row.brand),
      });
    }

    sameSizeScored.sort((a, b) => b.score - a.score);
    const sameSizeTyres = sameSizeScored.map((s) => s.tyre);
    const sameSizeAndTypeTyres = sameSizeScored
      .filter((s) => s.typeMatched)
      .map((s) => s.tyre);
    const sameSizeTypeBrandTyres = sameSizeScored
      .filter((s) => s.typeMatched && s.brandMatched)
      .map((s) => s.tyre);
    const top = sameSizeScored.slice(0, 12);
    const best = top[0];

    if (!best) {
      return {
        row,
        signature,
        sizeDimensionLabel: dimPart || row.size,
        sameSizeTyres: [],
        sameSizeAndTypeTyres: [],
        sameSizeTypeBrandTyres: [],
        matchedTyre: null,
        confidence: 'none',
        matchType: 'manual',
        score: 0,
        candidates: [],
        reason: 'Size not found in Master — pick manually or add new tyre',
      };
    }

    const edcNum = extractEdcNumber(row.edc);
    const edcMatchedInBest =
      !edcNum ||
      best.tyre.tyreName.toUpperCase().includes(`EDC ${edcNum}`) ||
      best.tyre.tyreName.toUpperCase().includes(`EDC${edcNum}`);
    const brandMatchedInBest = !cleanToken(row.brand) || best.brandMatched;
    const typeMatchedInBest = !cleanToken(row.type) || best.typeMatched;

    const second = top[1];
    const closeTie = second && best.score - second.score <= 3 && best.score < 95;

    if (
      best.score >= 82 &&
      edcMatchedInBest &&
      brandMatchedInBest &&
      typeMatchedInBest &&
      !closeTie
    ) {
      return {
        row,
        signature,
        sizeDimensionLabel: dimPart || row.size,
        sameSizeTyres,
        sameSizeAndTypeTyres,
        sameSizeTypeBrandTyres,
        matchedTyre: best.tyre,
        confidence: 'high',
        matchType: best.score >= 95 ? 'exact' : 'fuzzy',
        score: best.score,
        candidates: top,
        reason: best.reason,
      };
    }

    const missingParts: string[] = [];
    if (!edcMatchedInBest) missingParts.push(`EDC ${edcNum}`);
    if (!brandMatchedInBest) missingParts.push(`Brand ${cleanToken(row.brand)}`);
    if (!typeMatchedInBest) missingParts.push(`Type ${cleanToken(row.type)}`);
    if (closeTie) missingParts.push('multiple close variants');

    const preferredCount =
      sameSizeTypeBrandTyres.length > 0
        ? sameSizeTypeBrandTyres.length
        : sameSizeAndTypeTyres.length > 0
          ? sameSizeAndTypeTyres.length
          : sameSizeTyres.length;

    return {
      row,
      signature,
      sizeDimensionLabel: dimPart || row.size,
      sameSizeTyres,
      sameSizeAndTypeTyres,
      sameSizeTypeBrandTyres,
      matchedTyre: null,
      confidence: 'none',
      matchType: 'manual',
      score: best.score,
      candidates: top,
      reason:
        missingParts.length > 0
          ? `Not Matched (${missingParts.join(', ')}) — ${preferredCount} option(s)`
          : `Not Matched — ${preferredCount} matching option(s)`,
    };
  });
}
