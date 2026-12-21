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

test('1. Excel row with both Phone and Email', () => {
  const row = '2170\tTahial\t14-12-26\t15-12-26\t14-01-27\t1\tGym + cardio\t1200\t1200\t0\t4493\ttahial@example.com\t9022711058';
  const res = parseExcelMemberRow(row);
  assert.equal(res.ok, true);
  assert.equal(res.data.email, 'tahial@example.com');
  assert.equal(res.data.phone, '9022711058');
  assert.ok(res.populatedFields.includes('Mail ID'));
  assert.ok(res.populatedFields.includes('Phone Number'));
});

test('2. Excel row with only Phone (both 12-col and 13-col with blank email cell)', () => {
  const row13 = '2170\tTahial\t14-12-26\t15-12-26\t14-01-27\t1\tGym + cardio\t1200\t1200\t0\t4493\t\t9022711058';
  const res13 = parseExcelMemberRow(row13);
  assert.equal(res13.ok, true);
  assert.equal(res13.data.email, '');
  assert.equal(res13.data.phone, '9022711058');

  const row12 = '2171\tVijay Bhosale\t15-12-2026\t21-12-2026\t21-03-2027\t3 Months\tGym + cardio\t₹3,000\t₹2,800\t₹200\t1600\t+91 9876543210';
  const res12 = parseExcelMemberRow(row12);
  assert.equal(res12.ok, true);
  assert.equal(res12.data.email, '');
  assert.equal(res12.data.phone, '9876543210');
});

test('3. Excel row with only Email (no Phone)', () => {
  const row = '2172\tAarav Patil\t21-12-26\t21-12-26\t21-01-27\t1\tStrength\t1500\t1500\t0\t4494\taarav@example.com';
  const res = parseExcelMemberRow(row);
  assert.equal(res.ok, true);
  assert.equal(res.data.email, 'aarav@example.com');
  assert.equal(res.data.phone, '');
  assert.ok(res.populatedFields.includes('Mail ID'));
  assert.ok(!res.populatedFields.includes('Phone Number'));
});

test('4. Excel row with neither Phone nor Email (fewer than 12 columns)', () => {
  const row = '2173\tRohan Kulkarni\t21-12-26\t21-12-26\t21-01-27\t1\tGym\t1000\t1000\t0\t4495';
  const res = parseExcelMemberRow(row);
  assert.equal(res.ok, true);
  assert.equal(res.data.name, 'Rohan Kulkarni');
  assert.equal(res.data.receiptNumber, '4495');
  assert.equal(res.data.phone, '');
  assert.equal(res.data.email, '');
});

test('5. Excel row with blank cells between columns preserves alignment', () => {
  const row = '\tSneha Joshi\t\t21-12-26\t21-02-27\t2\t\t2000\t1500\t\t4496\t\t9876501234';
  const res = parseExcelMemberRow(row);
  assert.equal(res.ok, true);
  assert.equal(res.data.excelRefId, '');
  assert.equal(res.data.name, 'Sneha Joshi');
  assert.equal(res.data.paymentDate, '2026-12-21'); // falls back to joinDate
  assert.equal(res.data.joinDate, '2026-12-21');
  assert.equal(res.data.expiryDate, '2027-02-21');
  assert.equal(res.data.durationMonths, 2);
  assert.equal(res.data.balanceAmount, 500);
  assert.equal(res.data.receiptNumber, '4496');
  assert.equal(res.data.phone, '9876501234');
});

test('6. Excel row with extra empty trailing columns', () => {
  const row = '2174\tKiran More\t14-12-26\t15-12-26\t14-01-27\t1\tCardio\t1200\t1200\t0\t4497\t\t9022711058\t\t\t';
  const res = parseExcelMemberRow(row);
  assert.equal(res.ok, true);
  assert.equal(res.data.name, 'Kiran More');
  assert.equal(res.data.phone, '9022711058');
  assert.equal(res.data.receiptNumber, '4497');
});

test('7. Excel row with different supported column headers and reordered columns', () => {
  const withHeaders = [
    'Full Name\tMobile Number\tReceipt #\tMembership Type\tTotal Fee\tPaid Amount\tStart Date\tEnd Date\tEmail Address\tRemarks',
    'Shubham Chardane\t9988776655\t2968\tGym + cardio\t3000\t2800\t21-12-26\t21-03-27\tshubham@example.com\tVIP'
  ].join('\n');

  const res = parseExcelMemberRow(withHeaders);
  assert.equal(res.ok, true);
  assert.equal(res.data.name, 'Shubham Chardane');
  assert.equal(res.data.phone, '9988776655');
  assert.equal(res.data.receiptNumber, '2968');
  assert.equal(res.data.membershipType, 'Gym + cardio');
  assert.equal(res.data.totalAmount, 3000);
  assert.equal(res.data.paidAmount, 2800);
  assert.equal(res.data.balanceAmount, 200);
  assert.equal(res.data.email, 'shubham@example.com');
  assert.equal(res.warnings.length, 1);
  assert.match(res.warnings[0], /Remarks/);
});

test('Rejects genuinely invalid dates, invalid phone, invalid email, and received > total', () => {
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
  assert.equal(
    parseExcelMemberRow('2170\tTahial\t14-12-26\t15-12-26\t14-01-27\t1\tGym + cardio\t1200\t1200\t0\t4493\tnot-an-email\t9022711058').ok,
    false
  );
});

test('8. Maps mangesh@gmail.com after Phone Number with blank spacer column and header aliases', () => {
  const afterPhoneWithBlank = '1859\tmangesh\t21-12-26\t21-12-26\t21-01-27\t1\tGym + cardio\t2000\t2000\t0\t4194\t\t8989898989\tmangesh@gmail.com';
  const res1 = parseExcelMemberRow(afterPhoneWithBlank);
  assert.equal(res1.ok, true);
  assert.equal(res1.data.excelRefId, '1859');
  assert.equal(res1.data.name, 'mangesh');
  assert.equal(res1.data.receiptNumber, '4194');
  assert.equal(res1.data.phone, '8989898989');
  assert.equal(res1.data.email, 'mangesh@gmail.com');
  assert.ok(res1.populatedFields.includes('Mail ID'));
  assert.ok(res1.populatedFields.includes('Phone Number'));

  for (const headerName of ['EMAIL', 'Email Address', 'E-mail', 'Gmail', 'Mail ID', 'Email ID']) {
    const row = [
      `Name\tPhone\t${headerName}`,
      `mangesh\t8989898989\tmangesh@gmail.com`
    ].join('\n');
    const res = parseExcelMemberRow(row);
    assert.equal(res.ok, true, `Header "${headerName}" should parse`);
    assert.equal(res.data.email, 'mangesh@gmail.com');
    assert.equal(res.data.phone, '8989898989');
  }
});
