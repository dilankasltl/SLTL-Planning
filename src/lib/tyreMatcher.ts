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

function normalizeRimNum(rimRaw: string): string {
  const r = cleanToken(rimRaw);
  if (!r) return '';
  const n = Number(r);
  if (!Number.isNaN(n) && n > 0) {
    return n.toFixed(2);
  }
  return r;
}

function formatRimVariants(rimRaw: string): string[] {
  const r = cleanToken(rimRaw);
  if (!r) return [];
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
 * Parse a Master Tyre Name into structured parts:
 * - SRT example: "10.00-20SM7.50-M12X-NUMA(FORTE)" ->
 *   size="10.00-20SM", rim="7.50", type="M12X", brand="NUMA", sidewall="FORTE"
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
    // Handle patterns like "DTT(NITRO)PROTIRE" where brand is DTT and PROTIRE is trailing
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
    type: cleanToken(comType),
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

function scoreMasterCandidate(
  row: ParsedWoRow,
  tyre: TyreMasterDto,
  parsedMaster: ParsedMasterComponents
): { score: number; reasons: string[] } {
  const tNameUpper = tyre.tyreName.toUpperCase();
  const tNameCompact = compact(tNameUpper);
  const comUpper = tyre.comType.toUpperCase();

  const { fullCompact, dimPart, treadTokens, hasAer } = extractSizeCore(row.size);
  const dimCompact = compact(dimPart);
  const dimVariants = Array.from(
    new Set([
      dimCompact,
      dimCompact.replace(/^(\d+X\d+)(\d{2})$/, '$1X$2'),
      compact(dimPart.replace('-', 'X')),
    ])
  ).filter(Boolean);

  // Fast filter: dimension prefix MUST match
  const dimMatched = dimVariants.some(
    (dv) => tNameCompact.startsWith(dv) || tNameCompact.includes(dv)
  );
  if (!dimMatched) {
    return { score: 0, reasons: [] };
  }

  let score = 25;
  const reasons: string[] = [];

  const woRimNorm = normalizeRimNum(row.rim);
  const rimVariants = formatRimVariants(row.rim);
  const edcNum = extractEdcNumber(row.edc);
  const platform = cleanToken(row.platform);
  const woType = cleanToken(row.type);
  const brand = cleanToken(row.brand);
  const sidewall = cleanToken(row.sidewall);

  // 1. Structured Size check (e.g. "10.00-20SM" vs "10.00-20LUG")
  if (parsedMaster.size) {
    if (parsedMaster.size === fullCompact) {
      score += 22;
      reasons.push(`Size=${row.size}`);
    } else if (parsedMaster.size.startsWith(dimCompact)) {
      // Same dimension, different tread (e.g. SM vs LUG) -> strong penalty
      score -= 22;
    }
  } else {
    score += 10;
    reasons.push('Size');
  }

  // 2. Rim check (exact parsed rim first, boundary-aware fallback)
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

  // 3. Type / Com Type check (e.g. M12X vs M124, P5 vs P9)
  if (woType) {
    const typeBase = woType.replace(/[X4]$/, '');
    if (parsedMaster.type && parsedMaster.type === woType) {
      score += 22;
      reasons.push(`Type=${woType}`);
    } else if (comUpper === woType) {
      score += 20;
      reasons.push(`ComType=${tyre.comType}`);
    } else if (
      new RegExp(`(?<![A-Z0-9])${woType.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Z0-9])`).test(
        tNameUpper
      )
    ) {
      score += 18;
      reasons.push(`Type=${woType}`);
    } else if (comUpper === typeBase) {
      // Master Com type is base (e.g. M12) and parsed type didn't match exact suffix (e.g. M124 vs M12X)
      if (parsedMaster.type && parsedMaster.type !== woType) {
        score -= 10;
      } else {
        score += 12;
      }
    } else {
      score -= 20;
    }
  }

  // 4. Brand check (exact word/paren match preferred over substring like NUMA vs NUMAPRIME)
  if (brand) {
    const brandEsc = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const exactBrandRe = new RegExp(`(?<![A-Z0-9])${brandEsc}(?![A-Z0-9])`);
    if (parsedMaster.brand === brand || exactBrandRe.test(parsedMaster.brand)) {
      score += 20;
      reasons.push(`Brand=${brand}`);
    } else if (tNameUpper.includes(`(${brand})`) || exactBrandRe.test(tNameUpper)) {
      score += 18;
      reasons.push(`Brand=${brand}`);
    } else if (tNameUpper.includes(brand)) {
      score += 8;
    } else {
      score -= 24;
    }
  }

  // 5. Sidewall check (e.g. FORTE, PREMIUM, P, D)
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

  // 6. Platform / Tread tokens (LUG, SM, RIB, ND1 -> ND, R4)
  if (platform) {
    const platAlt = platform === 'NU' ? 'LUG' : platform.replace(/\d+$/, '');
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
      score -= 32;
      reasons.push(`Missing EDC ${edcNum}`);
    }
  } else if (parsedMaster.edc || tNameUpper.includes('EDC ')) {
    score -= 15;
  }

  // 9. Slight tie-breakers
  if (tNameUpper.includes('NO GRADE MARK') && !row.remarks.toUpperCase().includes('GRADE')) {
    score -= 2;
  }
  if (/\bNM\b/.test(tNameUpper) && woType !== 'NM' && !woType.includes('N')) {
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
  const parsedCache = tyres.map((t) => ({
    tyre: t,
    parsed: parseMasterTyreName(t.tyreName, t.comType),
  }));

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
    for (const { tyre, parsed } of parsedCache) {
      const { score, reasons } = scoreMasterCandidate(row, tyre, parsed);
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

    const second = top[1];
    const closeTie = second && best.score - second.score <= 3 && best.score < 95;

    if (best.score >= 82 && edcMatchedInBest && !closeTie) {
      return {
        row,
        signature,
        matchedTyre: best.tyre,
        confidence: 'high',
        matchType: best.score >= 95 ? 'exact' : 'fuzzy',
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
