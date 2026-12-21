/**
 * Formats a stored receipt number for clean display across UI, PDFs, and emails.
 * Removes any leading '#' symbols, '5050-' gym prefixes, and import disambiguation
 * suffixes (e.g. '5050-3088-34' -> '3088') without changing stored DB values.
 */
export const formatDisplayReceiptNumber = (rawReceiptNumber) => {
  if (rawReceiptNumber === null || rawReceiptNumber === undefined) return '';
  let str = String(rawReceiptNumber).trim();
  if (!str) return '';

  str = str.replace(/^#+/, '').trim();
  str = str.replace(/^(?:5050-)+/i, '').trim();

  const disambigMatch = str.match(/^(\d+)-\d+$/);
  if (disambigMatch) {
    return disambigMatch[1];
  }

  return str;
};

export const receiptHelper = {
  generateReceiptNumber: (prefix = 'RCP') => {
    const year = new Date().getFullYear();
    const randomSuffix = Math.floor(100000 + Math.random() * 900000);
    return `${prefix}-${year}-${randomSuffix}`;
  },
  formatDisplayReceiptNumber
};
