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

export interface RowMatchResult {
  row: ParsedWoRow;
  signature: string;
  matchedTyre: TyreMasterDto | null;
  confidence: 'high' | 'medium' | 'none';
  matchType: 'alias' | 'exact' | 'fuzzy' | 'manual' | 'new_tyre';
  score: number;
  candidates: MatchCandidate[];
  reason: string;
}

function cleanToken(val: string): string {
  const s = String(val || '').trim().toUpperCase();
  return s === '-' || s === 'N/A' || s === 'NONE' ? '' : s;
}

function compact(val: string): string {
  return String(val || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function buildRowSignature(row: ParsedWoRow): string {
  return [
    compact(row.size),
    formatRimVariants(row.rim)[0] || '',
    compact(row.edc),
    compact(row.platform),
    compact(row.type),
    compact(row.brand),
    compact(row.sidewall),
  ].join('|');
}

function formatRimVariants(rimRaw: string): string[] {
  const r = cleanToken(rimRaw);
  if (!r) return [];
  const num = Number(r);
  if (!Number.isNaN(num) && num > 0) {
    const fixed2 = num.toFixed(2);
    const trimmed = String(num);
    return Array.from(new Set([fixed2, trimmed, r]));
  }
  return [r];
}

function extractSizeCore(sizeRaw: string): {
  fullCompact: string;
  dimPart: string;
  treadTokens: string[];
  hasAer: boolean;
} {
  const upper = String(sizeRaw || '').trim().toUpperCase();
  const hasAer = /\bAER\b|APERTURE|APPERTURE/.test(upper);
  const parts = upper.split(/\s+/).filter(Boolean);
  const dimPart = parts[0] || '';
  const treadTokens = parts.slice(1).filter((t) => t !== 'AER');
  return {
    fullCompact: compact(upper),
    dimPart,
    treadTokens,
    hasAer,
  };
}

function extractEdcNumber(edcRaw: string): string {
  const cleaned = cleanToken(edcRaw);
  if (!cleaned) return '';
  const m = cleaned.match(/(\d+)/);
  return m ? m[1] : cleaned;
}

function scoreMasterCandidate(
  row: ParsedWoRow,
  tyre: TyreMasterDto
): { score: number; reasons: string[] } {
  const tNameUpper = tyre.tyreName.toUpperCase();
  const tNameCompact = compact(tNameUpper);
  const comUpper = tyre.comType.toUpperCase();

  const { dimPart, treadTokens, hasAer } = extractSizeCore(row.size);
  const dimCompact = compact(dimPart);
  const dimVariants = Array.from(
    new Set([
      dimCompact,
      // 31X10-20 in WO vs 31X10X20 in Master
      dimCompact.replace(/^(\d+X\d+)(\d{2})$/, '$1X$2'),
      compact(dimPart.replace('-', 'X')),
    ])
  ).filter(Boolean);

  // Fast filter: dimension prefix MUST match at least partially
  const dimMatched = dimVariants.some((dv) => tNameCompact.startsWith(dv) || tNameCompact.includes(dv));
  if (!dimMatched) {
    return { score: 0, reasons: [] };
  }

  let score = 35;
  const reasons: string[] = ['Size match'];

  const rimVariants = formatRimVariants(row.rim);
  const edcNum = extractEdcNumber(row.edc);
  const platform = cleanToken(row.platform);
  const woType = cleanToken(row.type);
  const brand = cleanToken(row.brand);
  const sidewall = cleanToken(row.sidewall);

  // 1. Check Type / Com Type
  if (woType) {
    const typeBase = woType.replace(/[X4]$/, '');
    if (comUpper === woType || comUpper === typeBase) {
      score += 20;
      reasons.push(`ComType=${tyre.comType}`);
    } else if (tNameUpper.includes(woType)) {
      score += 18;
      reasons.push(`Type=${woType}`);
    } else if (comUpper && (comUpper.includes(typeBase) || typeBase.includes(comUpper))) {
      score += 10;
    } else {
      score -= 18;
    }
  }

  // 2. Check Brand
  if (brand) {
    if (tNameUpper.includes(`(${brand})`) || tNameUpper.includes(brand)) {
      score += 18;
      reasons.push(`Brand=${brand}`);
    } else {
      score -= 22;
    }
  }

  // 3. Check Sidewall (POB uses P/D inside SMP/SMD; SRT uses (FORTE)/(PREMIUM))
  if (sidewall) {
    if (tNameUpper.includes(`(${sidewall})`)) {
      score += 12;
      reasons.push(`Sidewall=${sidewall}`);
    } else if (
      platform === 'SM' &&
      (sidewall === 'P' || sidewall === 'D') &&
      (tNameCompact.includes(`${dimCompact}${sidewall}`) ||
        tNameUpper.includes(`SM${sidewall}`))
    ) {
      score += 14;
      reasons.push(`SM${sidewall}`);
    } else if (tNameUpper.includes(sidewall)) {
      score += 8;
    } else {
      score -= 8;
    }
  }

  // 4. Check Rim (boundary-aware so "8" never matches "8.50")
  if (rimVariants.length > 0) {
    const rimMatched = rimVariants.some((rv) => {
      const escaped = rv.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?<![0-9.])${escaped}(?![0-9.])`);
      return re.test(tNameUpper);
    });
    if (rimMatched) {
      score += 14;
      reasons.push(`Rim=${rimVariants[0]}`);
    } else {
      score -= 16;
    }
  }

  // 5. Check Platform / Tread tokens (LUG, SM, RIB, ND1 -> ND, R4)
  if (platform) {
    const platAlt = platform === 'NU' ? 'LUG' : platform.replace(/\d+$/, '');
    if (tNameUpper.includes(platform) || (platAlt && tNameUpper.includes(platAlt))) {
      score += 8;
    }
  }
  for (const tok of treadTokens) {
    const tokAlt = tok.replace(/\d+$/, '');
    if (tNameUpper.includes(tok) || (tokAlt && tNameUpper.includes(tokAlt))) {
      score += 5;
    }
  }

  // 6. Aperture check
  if (hasAer) {
    if (/APERTURE|APPERTURE/.test(tNameUpper) && !/WITHOUT\s*AP/.test(tNameUpper)) {
      score += 6;
    }
  }

  // 7. EDC check (very important per user!)
  if (edcNum) {
    if (tNameUpper.includes(`EDC ${edcNum}`) || tNameUpper.includes(`EDC${edcNum}`)) {
      score += 20;
      reasons.push(`EDC ${edcNum}`);
    } else {
      // Penalize heavily so unmatched EDC doesn't auto-commit silently
      score -= 28;
      reasons.push(`Missing EDC ${edcNum}`);
    }
  } else if (tNameUpper.includes('EDC ')) {
    // Master tyre is EDC-specific, but WO has no EDC
    score -= 15;
  }

  // 8. Slight preference for clean exact POB/SRT names without extra notes unless needed
  if (tNameUpper.includes('NO GRADE MARK') && !row.remarks.toUpperCase().includes('GRADE')) {
    score -= 2;
  }
  if (tNameUpper.includes('NM') && woType !== 'NM' && !woType.includes('N')) {
    score -= 12;
  }

  return { score, reasons };
}

export function matchWorkOrderRows(
  rows: ParsedWoRow[],
  tyres: TyreMasterDto[],
  aliases: AliasDto[]
): RowMatchResult[] {
  const tyreById = new Map(tyres.map((t) => [t._id, t]));
  const aliasMap = new Map(aliases.map((a) => [a.signature, a]));

  return rows.map((row) => {
    const signature = buildRowSignature(row);
    const learned = aliasMap.get(signature);
    if (learned) {
      const target = tyreById.get(learned.tyreMasterId);
      if (target) {
        return {
          row,
          signature,
          matchedTyre: target,
          confidence: 'high',
          matchType: 'alias',
          score: 100,
          candidates: [{ tyre: target, score: 100, reason: 'Saved mapping' }],
          reason: 'Matched from saved mapping',
        };
      }
    }

    const scored: MatchCandidate[] = [];
    for (const tyre of tyres) {
      const { score, reasons } = scoreMasterCandidate(row, tyre);
      if (score >= 25) {
        scored.push({
          tyre,
          score,
          reason: reasons.join(', '),
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, 8);
    const best = top[0];

    if (!best) {
      return {
        row,
        signature,
        matchedTyre: null,
        confidence: 'none',
        matchType: 'manual',
        score: 0,
        candidates: [],
        reason: 'No close match found in Master',
      };
    }

    const hasEdc = Boolean(extractEdcNumber(row.edc));
    const edcMatchedInBest =
      !hasEdc ||
      best.tyre.tyreName.toUpperCase().includes(extractEdcNumber(row.edc));

    // Check if there's an ambiguous tie at the top
    const second = top[1];
    const closeTie = second && best.score - second.score <= 3 && best.score < 92;

    if (best.score >= 82 && edcMatchedInBest && !closeTie) {
      return {
        row,
        signature,
        matchedTyre: best.tyre,
        confidence: 'high',
        matchType: best.score >= 92 ? 'exact' : 'fuzzy',
        score: best.score,
        candidates: top,
        reason: best.reason,
      };
    }

    return {
      row,
      signature,
      matchedTyre: edcMatchedInBest && best.score >= 60 ? best.tyre : null,
      confidence: best.score >= 50 ? 'medium' : 'none',
      matchType: 'fuzzy',
      score: best.score,
      candidates: top,
      reason: !edcMatchedInBest
        ? `EDC ${extractEdcNumber(row.edc)} not found in Master — confirm or add tyre`
        : closeTie
          ? 'Multiple close matches — please confirm'
          : best.reason,
    };
  });
}
