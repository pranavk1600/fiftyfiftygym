/**
 * Flexible Excel Row Parser & Validator for Add New Gym Member
 * Supports both headered and headerless tab-separated (or pipe-separated) Excel rows
 * without relying on fixed column counts or rejecting missing optional fields.
 */

const VALID_DATE_PATTERN_ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const VALID_DATE_PATTERN_DMY = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})$/;

export const DEFAULT_EXCEL_COLUMN_ORDER = [
  'excelRefId',
  'name',
  'paymentDate',
  'joinDate',
  'expiryDate',
  'durationMonths',
  'membershipType',
  'totalAmount',
  'paidAmount',
  'balanceAmount',
  'receiptNumber',
  'email',
  'phone'
];

const HEADER_ALIASES = {
  excelRefId: ['id', 'member id', 'memberid', 'sr no', 's no', 'ref id', 'reference id'],
  name: ['name', 'full name', 'fullname', 'member name', 'membername'],
  paymentDate: ['payment date', 'paymentdate', 'pay date', 'paid date', 'date of payment'],
  joinDate: ['start date', 'startdate', 'join date', 'joindate', 'joining date', 'from date', 'valid from'],
  expiryDate: ['end date', 'enddate', 'expiry date', 'expirydate', 'expiration date', 'to date', 'valid till', 'valid upto'],
  durationMonths: ['duration', 'months', 'duration months', 'tenure', 'validity'],
  membershipType: ['m type', 'mtype', 'm. type', 'membership type', 'membershiptype', 'plan', 'plan name', 'package', 'category'],
  totalAmount: ['total amount', 'totalamount', 'total fee', 'total', 'fee', 'package amount', 'amount'],
  paidAmount: ['received amount', 'receivedamount', 'received', 'paid amount', 'paidamount', 'paid', 'amount paid'],
  balanceAmount: ['bal amount', 'balamount', 'bal. amount', 'balance amount', 'balanceamount', 'balance due', 'balance', 'bal', 'due'],
  receiptNumber: ['rc no', 'rcno', 'rc. no', 'receipt no', 'receipt number', 'receiptnumber', 'receipt #', 'receipt'],
  phone: ['phone', 'phone number', 'phonenumber', 'mobile', 'mobile number', 'mob', 'whatsapp', 'whatsapp number', 'contact', 'contact number'],
  email: ['email', 'email address', 'emailaddress', 'e-mail', 'mail', 'email id', 'emailid', 'mail id', 'mailid', 'gmail']
};

const FIELD_LABELS = {
  name: 'Full Name',
  paymentDate: 'Payment Date',
  joinDate: 'Start Date',
  expiryDate: 'End Date',
  durationMonths: 'Duration',
  membershipType: 'Membership Type',
  totalAmount: 'Total Fee',
  paidAmount: 'Received Amount',
  balanceAmount: 'Balance Due',
  receiptNumber: 'Receipt Number',
  phone: 'Phone Number',
  email: 'Mail ID'
};

/**
 * Parses DD-MM-YY, DD-MM-YYYY, DD/MM/YY, DD/MM/YYYY, or YYYY-MM-DD into YYYY-MM-DD.
 * Returns null if empty or invalid.
 */
export const parseExcelDateToYMD = (raw) => {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (!str) return null;

  let year;
  let month;
  let day;

  const isoMatch = str.match(VALID_DATE_PATTERN_ISO);
  if (isoMatch) {
    year = parseInt(isoMatch[1], 10);
    month = parseInt(isoMatch[2], 10);
    day = parseInt(isoMatch[3], 10);
  } else {
    const dmyMatch = str.match(VALID_DATE_PATTERN_DMY);
    if (!dmyMatch) return null;
    day = parseInt(dmyMatch[1], 10);
    month = parseInt(dmyMatch[2], 10);
    const rawYear = dmyMatch[3];
    if (rawYear.length === 2) {
      const yy = parseInt(rawYear, 10);
      year = yy >= 80 ? 1900 + yy : 2000 + yy;
    } else {
      year = parseInt(rawYear, 10);
    }
  }

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

const parseAmount = (raw) => {
  if (raw === null || raw === undefined) return { present: false, valid: true, value: undefined };
  const cleaned = String(raw).replace(/[₹,\s]/g, '').trim();
  if (!cleaned) return { present: false, valid: true, value: undefined };
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    return { present: true, valid: false, value: 0 };
  }
  return { present: true, valid: true, value: num };
};

const normalizePhone = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
};

const normalizeHeaderCell = (cell) =>
  String(cell || '')
    .trim()
    .toLowerCase()
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ');

const matchHeaderField = (cell) => {
  const norm = normalizeHeaderCell(cell);
  if (!norm) return null;
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    if (aliases.includes(norm)) {
      return field;
    }
  }
  return null;
};

const splitRowPreservingEmptyCells = (line) => {
  const cleanLine = String(line || '').replace(/\r/g, '');
  if (cleanLine.includes('\t')) {
    return cleanLine.split('\t').map((cell) => cell.trim());
  }
  if (cleanLine.includes('|')) {
    return cleanLine.split('|').map((cell) => cell.trim());
  }
  return [cleanLine.trim()];
};

/**
 * Parses a copied Excel row (with or without headers) into structured form fields.
 * Preserves empty cells and trailing blank columns; never rejects missing optional fields.
 */
export const parseExcelMemberRow = (rawText, columnOrder = DEFAULT_EXCEL_COLUMN_ORDER) => {
  const normalizedNewlines = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!normalizedNewlines.trim()) {
    return { ok: false, error: 'Please paste a copied row from Excel first.' };
  }

  const lines = normalizedNewlines
    .split('\n')
    .filter((line) => line.replace(/\t/g, '').trim().length > 0);

  if (lines.length === 0) {
    return { ok: false, error: 'Please paste a copied row from Excel first.' };
  }

  const firstCols = splitRowPreservingEmptyCells(lines[0]);
  const headerMatches = firstCols.map(matchHeaderField);
  const matchedHeaderCount = headerMatches.filter(Boolean).length;
  const hasHeaderRow = matchedHeaderCount >= 2;

  let dataCols;
  const rawByField = {};
  const unmappedHeaders = [];

  if (hasHeaderRow) {
    if (lines.length < 2) {
      return { ok: false, error: 'Header row detected, but no member data row was found below it.' };
    }
    if (lines.length > 2) {
      return { ok: false, error: 'Please paste a single member row from Excel (multiple data rows detected).' };
    }
    dataCols = splitRowPreservingEmptyCells(lines[1]);

    firstCols.forEach((headerText, idx) => {
      const field = headerMatches[idx];
      const cellVal = dataCols[idx] !== undefined ? dataCols[idx] : '';
      if (field) {
        if (rawByField[field] === undefined || rawByField[field] === '') {
          rawByField[field] = cellVal;
        }
      } else if (headerText.trim() && cellVal) {
        unmappedHeaders.push(headerText.trim());
      }
    });
  } else {
    if (lines.length > 1) {
      return { ok: false, error: 'Please paste a single member row from Excel (multiple data rows detected).' };
    }
    dataCols = firstCols;

    if (dataCols.length < 2) {
      return {
        ok: false,
        error: 'Could not detect tab-separated Excel columns. Copy a row directly from Excel and paste it here.'
      };
    }

    // Positional mapping up to column 10 (index 0..10)
    const fixedLimit = Math.min(dataCols.length, 11);
    for (let i = 0; i < fixedLimit; i++) {
      const field = columnOrder[i];
      if (field) {
        rawByField[field] = dataCols[i] ?? '';
      }
    }

    // Flexible mapping for optional tail columns (index 11+):
    // Scan all remaining cells so Mail ID and Phone Number are detected regardless of order or blank spacers
    for (let i = 11; i < dataCols.length; i++) {
      const cell = String(dataCols[i] || '').trim();
      if (!cell) continue;

      if (cell.includes('@')) {
        if (!rawByField.email) {
          rawByField.email = cell;
        }
      } else if (!rawByField.phone) {
        rawByField.phone = cell;
      }
    }
  }

  // Validate required & present fields
  const name = String(rawByField.name || '').trim();
  if (!name || name.length < 2) {
    return { ok: false, error: 'Member Full Name is required in the pasted Excel row.' };
  }

  let paymentDate;
  if (rawByField.paymentDate) {
    paymentDate = parseExcelDateToYMD(rawByField.paymentDate);
    if (!paymentDate) {
      return { ok: false, error: `Invalid Payment Date "${rawByField.paymentDate}". Expected DD-MM-YY or DD-MM-YYYY.` };
    }
  }

  let joinDate;
  if (rawByField.joinDate) {
    joinDate = parseExcelDateToYMD(rawByField.joinDate);
    if (!joinDate) {
      return { ok: false, error: `Invalid Start Date "${rawByField.joinDate}". Expected DD-MM-YY or DD-MM-YYYY.` };
    }
  }

  let expiryDate;
  if (rawByField.expiryDate) {
    expiryDate = parseExcelDateToYMD(rawByField.expiryDate);
    if (!expiryDate) {
      return { ok: false, error: `Invalid End Date "${rawByField.expiryDate}". Expected DD-MM-YY or DD-MM-YYYY.` };
    }
  }

  let durationMonths;
  if (rawByField.durationMonths) {
    const durationMatch = String(rawByField.durationMonths).match(/\d+/);
    durationMonths = durationMatch ? parseInt(durationMatch[0], 10) : NaN;
    if (!Number.isFinite(durationMonths) || durationMonths < 1) {
      return { ok: false, error: `Invalid Membership Duration "${rawByField.durationMonths}".` };
    }
  }

  const totalParsed = parseAmount(rawByField.totalAmount);
  if (!totalParsed.valid) {
    return { ok: false, error: `Invalid Total Fee "${rawByField.totalAmount}".` };
  }

  const paidParsed = parseAmount(rawByField.paidAmount);
  if (!paidParsed.valid) {
    return { ok: false, error: `Invalid Received Amount "${rawByField.paidAmount}".` };
  }

  if (totalParsed.present && paidParsed.present && paidParsed.value > totalParsed.value) {
    return {
      ok: false,
      error: `Received Amount (₹${paidParsed.value}) cannot exceed Total Fee (₹${totalParsed.value}).`
    };
  }

  const balanceParsed = parseAmount(rawByField.balanceAmount);
  if (!balanceParsed.valid) {
    return { ok: false, error: `Invalid Balance Amount "${rawByField.balanceAmount}".` };
  }

  let phone = '';
  if (rawByField.phone) {
    const normPhone = normalizePhone(rawByField.phone);
    if (normPhone.length !== 10) {
      return {
        ok: false,
        error: `Invalid Phone Number "${rawByField.phone}". Expected a 10-digit mobile number.`
      };
    }
    phone = normPhone;
  }

  let email = '';
  if (rawByField.email) {
    const trimmedEmail = String(rawByField.email).trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      return { ok: false, error: `Invalid Email Address "${trimmedEmail}".` };
    }
    email = trimmedEmail;
  }

  const membershipType = rawByField.membershipType ? String(rawByField.membershipType).trim() : undefined;
  const receiptNumber = rawByField.receiptNumber ? String(rawByField.receiptNumber).trim() : undefined;
  const excelRefId = rawByField.excelRefId ? String(rawByField.excelRefId).trim() : '';

  const computedBalance = balanceParsed.present
    ? balanceParsed.value
    : (totalParsed.present && paidParsed.present
      ? Math.max(0, totalParsed.value - paidParsed.value)
      : undefined);

  const data = {
    excelRefId,
    name,
    phone,
    email,
    paymentDate: paymentDate || joinDate,
    joinDate,
    expiryDate,
    durationMonths,
    membershipType,
    totalAmount: totalParsed.present ? totalParsed.value : undefined,
    paidAmount: paidParsed.present ? paidParsed.value : (totalParsed.present ? totalParsed.value : undefined),
    balanceAmount: computedBalance,
    receiptNumber
  };

  const populatedFields = Object.keys(FIELD_LABELS)
    .filter((key) => {
      const val = data[key];
      return val !== undefined && val !== null && val !== '';
    })
    .map((key) => FIELD_LABELS[key]);

  const warnings = [];
  if (unmappedHeaders.length > 0) {
    warnings.push(`Ignored unmapped column(s): ${unmappedHeaders.join(', ')}`);
  }

  return {
    ok: true,
    data,
    populatedFields,
    warnings
  };
};
