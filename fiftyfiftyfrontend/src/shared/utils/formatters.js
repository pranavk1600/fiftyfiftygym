export const formatCurrency = (amount, currency = 'INR') => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0
  }).format(amount || 0);
};

export const formatDate = (dateString) => {
  if (!dateString) return '-';
  const date = new Date(dateString);
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

export const formatExcelDate = (dateString) => {
  if (!dateString) return '—';
  // If string is already in DD-MM-YY or DD-MM-YYYY format, return as is
  if (typeof dateString === 'string' && /^\d{2}-\d{2}-\d{2,4}$/.test(dateString.trim())) {
    return dateString.trim();
  }
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return String(dateString);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = String(date.getFullYear()).slice(-2);
  return `${day}-${month}-${year}`;
};

export const formatDateTime = (dateString) => {
  if (!dateString) return '-';
  const date = new Date(dateString);
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

/**
 * Formats a stored receipt number for consistent display across the UI, PDFs, emails, and WhatsApp.
 * Strips leading '#' symbols, '5050-' gym prefixes, and import row disambiguation suffixes
 * (e.g. '#5050-4391' -> '4391', '5050-3088-34' -> '3088') without altering stored DB records.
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
