const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;

/**
 * Normalize Arabic text so that matching does not depend on diacritics,
 * tatweel, alef/yaa/haa variants or Arabic-Indic digits.
 */
export function normalizeArabic(input) {
  if (!input) return '';
  return String(input)
    .normalize('NFKC')
    .replace(DIACRITICS, '')
    .replace(/\u0640/g, '')
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
    .replace(/\u0649/g, '\u064A')
    .replace(/\u0626/g, '\u064A')
    .replace(/\u0624/g, '\u0648')
    .replace(/\u0629/g, '\u0647')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u200B-\u200F\u202A-\u202E]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** ~3 characters per token is a good working estimate for Arabic + Latin text. */
export function estimateTokens(text, charsPerToken = 3) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 0;
  return Math.max(1, Math.round(clean.length / charsPerToken));
}

export function containsNormalized(haystack, needle) {
  const hay = normalizeArabic(haystack);
  const pin = normalizeArabic(needle);
  if (!pin) return false;
  return hay.includes(pin);
}

export function keywordScore(answer, keywords = []) {
  const found = [];
  const missing = [];
  for (const keyword of keywords) {
    if (containsNormalized(answer, keyword)) found.push(keyword);
    else missing.push(keyword);
  }
  return { found, missing, ratio: keywords.length ? found.length / keywords.length : 0 };
}

export const REFUSAL_MARKERS = ['مش موجود في المستندات', 'غير موجود في المستندات', 'لا يوجد في المستندات', 'not found in the documents'];

export function looksLikeRefusal(answer) {
  const normalized = normalizeArabic(answer);
  return REFUSAL_MARKERS.some((marker) => normalized.includes(normalizeArabic(marker)));
}

const AR_PREFIXES = ['وال', 'بال', 'كال', 'لل', 'ال', 'و'];
const AR_SUFFIXES = ['يين', 'ين', 'ون', 'ات', 'ها', 'هم', 'ية', 'ة', 'ي', 'ه', 'ا'];

/** Very light Arabic stemmer: enough to match "للعامل" with "للعاملين". */
export function stemToken(token) {
  let value = String(token || '').toLowerCase();
  if (!/[\u0600-\u06FF]/.test(value)) return value.replace(/s$/, '');
  for (const prefix of AR_PREFIXES) {
    if (value.startsWith(prefix) && value.length - prefix.length >= 3) {
      value = value.slice(prefix.length);
      break;
    }
  }
  for (const suffix of AR_SUFFIXES) {
    if (value.endsWith(suffix) && value.length - suffix.length >= 3) {
      value = value.slice(0, -suffix.length);
      break;
    }
  }
  return value;
}

export function stemTokens(text) {
  return normalizeArabic(text)
    .split(/[^\p{L}\p{N}%]+/u)
    .filter(Boolean)
    .map(stemToken);
}
