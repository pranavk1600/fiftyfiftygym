/**
 * Excel Row Parser & Validator for Add New Gym Member
 * Parses a single tab-separated (or pipe-separated) Excel row into form fields
 * without altering the system-generated Member ID.
 */

const VALID_DATE_PATTERN_ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const VALID_DATE_PATTERN_DMY = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})$/;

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

const parseAmount = (raw, fallback = 0) => {
  if (raw === null || raw === undefined) return { valid: true, value: fallback };
  const cleaned = String(raw).replace(/[₹,\s]/g, '').trim();
  if (!cleaned) return { valid: true, value: fallback };
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    return { valid: false, value: 0 };
  }
  return { valid: true, value: num };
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

const isHeaderLine = (cols) => {
  const first = String(cols[0] || '').trim().toLowerCase();
  const second = String(cols[1] || '').trim().toLowerCase();
  return (first === 'id' || first === 'member id') && (second === 'name' || second === 'full name');
};

/**
 * Parses a copied Excel row into structured AddMemberModal fields.
 * Expected column order:
 * 0: ID (reference only)
 * 1: NAME
 * 2: Payment Date
 * 3: Start Date
 * 4: End Date
 * 5: Duration (months)
 * 6: M Type
 * 7: Total Amount
 * 8: Received Amount
 * 9: Bal. Amount
 * 10: Rc No
 * 11: Email (optional / blank) OR Phone Number (if 12 columns)
 * 12: Phone Number (when 13+ columns)
 */
export const parseExcelMemberRow = (rawText) => {
  const text = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!text) {
    return { ok: false, error: 'Please paste a copied row from Excel first.' };
  }

  const lines = text.split('\n').filter((line) => line.trim().length > 0);
  if (lines.length === 0) {
    return { ok: false, error: 'Please paste a copied row from Excel first.' };
  }

  const splitLine = (line) => {
    if (line.includes('\t')) {
      return line.split('\t').map((cell) => cell.trim());
    }
    if (line.includes('|')) {
      return line.split('|').map((cell) => cell.trim());
    }
    return [line.trim()];
  };

  let cols = splitLine(lines[0]);
  if (isHeaderLine(cols)) {
    if (lines.length < 2) {
      return { ok: false, error: 'Header row detected, but no member data row was found below it.' };
    }
    cols = splitLine(lines[1]);
  } else if (lines.length > 1) {
    return {
      ok: false,
      error: 'Please paste a single member row from Excel (multiple data rows detected).'
    };
  }

  if (cols.length < 12) {
    return {
      ok: false,
      error: `Invalid Excel row format: found ${cols.length} column(s), expected at least 12 tab-separated columns (ID, Name, Payment Date, Start Date, End Date, Duration, M Type, Total, Received, Balance, Rc No, Phone).`
    };
  }

  const excelRefId = cols[0] || '';
  const name = cols[1] || '';
  const rawPaymentDate = cols[2] || '';
  const rawStartDate = cols[3] || '';
  const rawEndDate = cols[4] || '';
  const rawDuration = cols[5] || '';
  const membershipType = cols[6] || '';
  const rawTotal = cols[7] || '';
  const rawPaid = cols[8] || '';
  const rawBalance = cols[9] || '';
  const receiptNumber = cols[10] || '';

  let email = '';
  let rawPhone = '';

  if (cols.length === 12) {
    rawPhone = cols[11] || '';
  } else {
    const col11 = cols[11] || '';
    const col12 = cols[12] || '';
    const col11Phone = normalizePhone(col11);
    if (!col11 && col12) {
      rawPhone = col12;
    } else if (col11.includes('@')) {
      email = col11;
      rawPhone = col12;
    } else if (col11Phone.length === 10 && col12.includes('@')) {
      rawPhone = col11;
      email = col12;
    } else {
      email = col11;
      rawPhone = col12;
    }
  }

  if (!name || name.length < 2) {
    return { ok: false, error: 'Member Full Name is missing or too short in the pasted Excel row.' };
  }

  const paymentDate = parseExcelDateToYMD(rawPaymentDate);
  if (rawPaymentDate && !paymentDate) {
    return { ok: false, error: `Invalid Payment Date "${rawPaymentDate}". Expected DD-MM-YY or DD-MM-YYYY.` };
  }

  const joinDate = parseExcelDateToYMD(rawStartDate);
  if (rawStartDate && !joinDate) {
    return { ok: false, error: `Invalid Start Date "${rawStartDate}". Expected DD-MM-YY or DD-MM-YYYY.` };
  }

  const expiryDate = parseExcelDateToYMD(rawEndDate);
  if (rawEndDate && !expiryDate) {
    return { ok: false, error: `Invalid End Date "${rawEndDate}". Expected DD-MM-YY or DD-MM-YYYY.` };
  }

  if (!joinDate || !expiryDate) {
    return { ok: false, error: 'Membership Start Date and End Date are required in the pasted Excel row.' };
  }

  const durationMatch = String(rawDuration).match(/\d+/);
  const durationMonths = durationMatch ? parseInt(durationMatch[0], 10) : 1;
  if (!Number.isFinite(durationMonths) || durationMonths < 1) {
    return { ok: false, error: `Invalid Membership Duration "${rawDuration}".` };
  }

  const totalParsed = parseAmount(rawTotal, 0);
  if (!totalParsed.valid) {
    return { ok: false, error: `Invalid Total Fee "${rawTotal}".` };
  }

  const paidParsed = parseAmount(rawPaid, totalParsed.value);
  if (!paidParsed.valid) {
    return { ok: false, error: `Invalid Received Amount "${rawPaid}".` };
  }

  if (paidParsed.value > totalParsed.value) {
    return {
      ok: false,
      error: `Received Amount (₹${paidParsed.value}) cannot exceed Total Fee (₹${totalParsed.value}).`
    };
  }

  const defaultBalance = Math.max(0, totalParsed.value - paidParsed.value);
  const balanceParsed = parseAmount(rawBalance, defaultBalance);
  if (!balanceParsed.valid) {
    return { ok: false, error: `Invalid Balance Amount "${rawBalance}".` };
  }

  if (!receiptNumber) {
    return { ok: false, error: 'Receipt Number (Rc No) is missing in the pasted Excel row.' };
  }

  const phone = normalizePhone(rawPhone);
  if (phone.length !== 10) {
    return {
      ok: false,
      error: `Invalid Phone Number "${rawPhone || '(empty)'}". Expected a 10-digit mobile number.`
    };
  }

  if (email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return { ok: false, error: `Invalid Email Address "${email}".` };
    }
  }

  return {
    ok: true,
    data: {
      excelRefId,
      name,
      phone,
      email,
      paymentDate: paymentDate || joinDate,
      joinDate,
      expiryDate,
      durationMonths,
      membershipType: membershipType || 'Gym + cardio',
      totalAmount: totalParsed.value,
      paidAmount: paidParsed.value,
      balanceAmount: balanceParsed.value,
      receiptNumber
    }
  };
};
