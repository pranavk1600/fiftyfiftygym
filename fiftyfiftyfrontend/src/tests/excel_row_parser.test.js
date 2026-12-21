import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExcelDateToYMD, parseExcelMemberRow } from '../shared/utils/excelRowParser.js';

test('parseExcelDateToYMD handles DD-MM-YY, DD-MM-YYYY, DD/MM/YYYY, YYYY-MM-DD, and rejects invalid dates', () => {
  assert.equal(parseExcelDateToYMD('14-12-26'), '2026-12-14');
  assert.equal(parseExcelDateToYMD('15-12-2026'), '2026-12-15');
  assert.equal(parseExcelDateToYMD('14/01/27'), '2027-01-14');
  assert.equal(parseExcelDateToYMD('2026-12-15'), '2026-12-15');
  assert.equal(parseExcelDateToYMD('31-02-26'), null);
  assert.equal(parseExcelDateToYMD(''), null);
});

test('parseExcelMemberRow parses the exact Excel row with blank email column between Rc No and Phone', () => {
  const row = '2170\tTahial\t14-12-26\t15-12-26\t14-01-27\t1\tGym + cardio\t1200\t1200\t0\t4493\t\t9022711058';
  const res = parseExcelMemberRow(row);

  assert.equal(res.ok, true);
  assert.deepEqual(res.data, {
    excelRefId: '2170',
    name: 'Tahial',
    phone: '9022711058',
    email: '',
    paymentDate: '2026-12-14',
    joinDate: '2026-12-15',
    expiryDate: '2027-01-14',
    durationMonths: 1,
    membershipType: 'Gym + cardio',
    totalAmount: 1200,
    paidAmount: 1200,
    balanceAmount: 0,
    receiptNumber: '4493'
  });
});

test('parseExcelMemberRow supports 12-column row, optional email, +91 phone, and header + data row', () => {
  const row12 = '2171\tVijay Bhosale\t15-12-2026\t21-12-2026\t21-03-2027\t3 Months\tGym + cardio\t₹3,000\t₹2,800\t₹200\t1600\t+91 9876543210';
  const res12 = parseExcelMemberRow(row12);
  assert.equal(res12.ok, true);
  assert.equal(res12.data.durationMonths, 3);
  assert.equal(res12.data.totalAmount, 3000);
  assert.equal(res12.data.paidAmount, 2800);
  assert.equal(res12.data.balanceAmount, 200);
  assert.equal(res12.data.phone, '9876543210');

  const withHeaderAndEmail = [
    'ID\tNAME\tPayment Date\tStart Date\tEnd Date\tDuration\tM Type\tTotal Amount\tReceived Amount\tBal. Amount\tRc No\tEmail\tPhone Number',
    '2172\tAarav Patil\t21-12-26\t21-12-26\t21-01-27\t1\tStrength\t1500\t1500\t0\t4494\taarav@example.com\t9123456789'
  ].join('\n');
  const resHeader = parseExcelMemberRow(withHeaderAndEmail);
  assert.equal(resHeader.ok, true);
  assert.equal(resHeader.data.email, 'aarav@example.com');
  assert.equal(resHeader.data.phone, '9123456789');
  assert.equal(resHeader.data.receiptNumber, '4494');
});

test('parseExcelMemberRow rejects invalid column counts, bad dates, bad phone, and received > total', () => {
  assert.equal(parseExcelMemberRow('2170\tTahial\t14-12-26').ok, false);
  assert.equal(
    parseExcelMemberRow('2170\tTahial\t31-02-26\t15-12-26\t14-01-27\t1\tGym + cardio\t1200\t1200\t0\t4493\t\t9022711058').ok,
    false
  );
  assert.equal(
    parseExcelMemberRow('2170\tTahial\t14-12-26\t15-12-26\t14-01-27\t1\tGym + cardio\t1200\t1500\t0\t4493\t\t9022711058').ok,
    false
  );
  assert.equal(
    parseExcelMemberRow('2170\tTahial\t14-12-26\t15-12-26\t14-01-27\t1\tGym + cardio\t1200\t1200\t0\t4493\t\t12345').ok,
    false
  );
});
