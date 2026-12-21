/**
 * Parses a member's display/custom ID into a deterministic numeric sort key
 * matching the backend SQL `MEMBER_NUMERIC_ORDER_BY_SQL` ordering.
 */
const parseMemberSortKey = (member) => {
  const customTrim = String(member?.customMemberId ?? member?.custom_member_id ?? '').trim();
  const idTrim = String(member?.id ?? '').trim();
  const primary = customTrim || idTrim;

  if (/^\d+$/.test(customTrim)) {
    return { bucket: 0, num: BigInt(customTrim), raw: primary };
  }
  const trailingMatch = primary.match(/(\d+)$/);
  if (trailingMatch) {
    return { bucket: 1, num: BigInt(trailingMatch[1]), raw: primary };
  }
  return { bucket: 2, num: null, raw: primary };
};

/**
 * Comparator sorting members strictly in ascending numerical Member ID order
 * (1, 2, 3, ..., 100, ..., 2116).
 */
export const compareMembersByIdAsc = (a, b) => {
  const ka = parseMemberSortKey(a);
  const kb = parseMemberSortKey(b);
  if (ka.bucket !== kb.bucket) return ka.bucket - kb.bucket;
  if (ka.num !== null && kb.num !== null && ka.num !== kb.num) {
    return ka.num < kb.num ? -1 : 1;
  }
  const rawCmp = ka.raw.toLowerCase().localeCompare(kb.raw.toLowerCase());
  if (rawCmp !== 0) return rawCmp;
  return String(a?.id ?? '').localeCompare(String(b?.id ?? ''));
};

/**
 * Default number of member records displayed per page in Member Management.
 */
export const DEFAULT_MEMBERS_PAGE_SIZE = 50;

/**
 * Computes the last (1-indexed) page number for a given record count and page size.
 */
export const getLastPageNumber = (totalCount, pageSize = DEFAULT_MEMBERS_PAGE_SIZE) => {
  const safeSize = Math.max(1, Number(pageSize) || DEFAULT_MEMBERS_PAGE_SIZE);
  const safeTotal = Math.max(0, Number(totalCount) || 0);
  return Math.max(1, Math.ceil(safeTotal / safeSize));
};

/**
 * Validates and parses a direct "Go to Page" user input against [1, totalPages].
 * Rejects empty input, zero, negative values, decimals, scientific notation, and non-numeric text.
 */
export const validateAndParsePageNumber = (rawInput, totalPages = 1) => {
  const maxPage = Math.max(1, Number(totalPages) || 1);
  const trimmed = String(rawInput ?? '').trim();

  if (!trimmed) {
    return {
      valid: false,
      page: null,
      error: `Enter a page number between 1 and ${maxPage}.`
    };
  }

  if (!/^\d+$/.test(trimmed)) {
    return {
      valid: false,
      page: null,
      error: `Enter a valid whole number between 1 and ${maxPage}.`
    };
  }

  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maxPage) {
    return {
      valid: false,
      page: null,
      error: `Page must be between 1 and ${maxPage}.`
    };
  }

  return { valid: true, page: parsed, error: '' };
};

/**
 * Returns a shallow copy sorted in ascending numerical Member ID order.
 */
export const sortMembersByIdAsc = (members = []) => [...members].sort(compareMembersByIdAsc);

/**
 * Month options (January to December) for filtering members by join month.
 */
export const MONTH_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All Months' },
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' }
];

/**
 * Year options (2024 to 2050) for filtering members by join year.
 */
export const YEAR_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All Years' },
  ...Array.from({ length: 2050 - 2024 + 1 }, (_, idx) => {
    const year = String(2024 + idx);
    return { value: year, label: year };
  })
];

/**
 * Extracts the 2-digit month ('01'..'12') from a member's join date (`Start D`),
 * avoiding timezone-shift bugs on YYYY-MM-DD strings. Returns null if missing/invalid.
 */
export const getMemberJoinMonth = (member) => {
  const raw = member?.joinDate || member?.join_date || member?.firstJoinDate || member?.first_join_date;
  if (!raw) return null;

  const str = String(raw).trim();
  const isoMatch = str.match(/^\d{4}-(\d{2})-\d{2}/);
  if (isoMatch) {
    const mm = Number.parseInt(isoMatch[1], 10);
    return mm >= 1 && mm <= 12 ? isoMatch[1] : null;
  }

  const dmyMatch = str.match(/^\d{1,2}[-/](\d{1,2})[-/]\d{2,4}$/);
  if (dmyMatch) {
    const mm = Number.parseInt(dmyMatch[1], 10);
    return mm >= 1 && mm <= 12 ? String(mm).padStart(2, '0') : null;
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return String(parsed.getMonth() + 1).padStart(2, '0');
  }
  return null;
};

/**
 * Extracts the 4-digit year (e.g. '2026') from a member's join date (`Start D`),
 * avoiding timezone-shift bugs on YYYY-MM-DD strings. Returns null if missing/invalid.
 */
export const getMemberJoinYear = (member) => {
  const raw = member?.joinDate || member?.join_date || member?.firstJoinDate || member?.first_join_date;
  if (!raw) return null;

  const str = String(raw).trim();
  const isoMatch = str.match(/^(\d{4})-\d{2}-\d{2}/);
  if (isoMatch) {
    return isoMatch[1];
  }

  const dmyMatch = str.match(/^\d{1,2}[-/]\d{1,2}[-/](\d{2,4})$/);
  if (dmyMatch) {
    const yr = dmyMatch[1];
    return yr.length === 2 ? `20${yr}` : yr;
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return String(parsed.getFullYear());
  }
  return null;
};
