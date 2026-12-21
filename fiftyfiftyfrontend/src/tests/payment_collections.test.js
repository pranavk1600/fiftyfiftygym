import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COLLECTION_MONTH_OPTIONS,
  COLLECTION_YEAR_OPTIONS,
  calculateMonthlyCollections,
  calculateTodayCollections,
  calculateYearlyCollections,
  extractPaymentDateYMD,
  filterPaymentsByMonthYear,
  getDisplayMemberId,
  isSuccessfulPayment
} from '../shared/utils/paymentCollections.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const srcDir = path.resolve(__dirname, '..');

let passed = 0;
let total = 0;

function test(name, fn) {
  total++;
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log('\n======================================================');
console.log('Frontend Payment Collections Filter & Calculation Tests');
console.log('======================================================\n');

test('COLLECTION_MONTH_OPTIONS covers January to December and COLLECTION_YEAR_OPTIONS covers 2023 to 2050', () => {
  assert.equal(COLLECTION_MONTH_OPTIONS.length, 12);
  assert.deepEqual(COLLECTION_MONTH_OPTIONS[0], { value: '01', label: 'January' });
  assert.deepEqual(COLLECTION_MONTH_OPTIONS[11], { value: '12', label: 'December' });

  assert.equal(COLLECTION_YEAR_OPTIONS.length, 28);
  assert.deepEqual(COLLECTION_YEAR_OPTIONS[0], { value: '2023', label: '2023' });
  assert.deepEqual(COLLECTION_YEAR_OPTIONS[3], { value: '2026', label: '2026' });
  assert.deepEqual(COLLECTION_YEAR_OPTIONS[27], { value: '2050', label: '2050' });
});

test('extractPaymentDateYMD normalizes payment transaction dates accurately', () => {
  assert.equal(extractPaymentDateYMD({ date: '2026-12-21' }), '2026-12-21');
  assert.equal(extractPaymentDateYMD({ date: '2025-03-09T14:30:00.000Z' }), '2025-03-09');
  assert.equal(extractPaymentDateYMD({ paymentDate: '15-08-2024' }), '2024-08-15');
  assert.equal(extractPaymentDateYMD({}), null);
  assert.equal(extractPaymentDateYMD({ date: 'not-a-date' }), null);
});

test('isSuccessfulPayment includes only valid non-deleted successful payments', () => {
  assert.equal(isSuccessfulPayment({ id: '1', amount: 1500, status: 'paid' }), true);
  assert.equal(isSuccessfulPayment({ id: '2', amount: '2000', status: 'PAID' }), true);
  assert.equal(isSuccessfulPayment({ id: '3', amount: 500, status: 'completed' }), true);

  assert.equal(isSuccessfulPayment({ id: '4', amount: 1500, status: 'failed' }), false);
  assert.equal(isSuccessfulPayment({ id: '5', amount: 1500, status: 'cancelled' }), false);
  assert.equal(isSuccessfulPayment({ id: '6', amount: 1500, status: 'partial' }), false);
  assert.equal(isSuccessfulPayment({ id: '7', amount: 1500, status: 'pending' }), false);
  assert.equal(isSuccessfulPayment({ id: '8', amount: 1500, status: 'paid', isDeleted: true }), false);
  assert.equal(isSuccessfulPayment({ id: '9', amount: 1500, status: 'paid', deleted_at: '2026-12-01' }), false);
  assert.equal(isSuccessfulPayment({ id: '10', amount: 0, status: 'paid' }), false);
  assert.equal(isSuccessfulPayment({ id: '11', amount: -100, status: 'paid' }), false);
});

test('Today, Monthly, and Yearly collections filter accurately across multiple months and years', () => {
  const samplePayments = [
    // Today (2026-12-21)
    { id: 'RCP-1', amount: 3000, status: 'paid', date: '2026-12-21' },
    { id: 'RCP-2', amount: 1500, status: 'paid', date: '2026-12-21' },
    // Duplicate ID should not be double counted
    { id: 'RCP-2', amount: 1500, status: 'paid', date: '2026-12-21' },
    // Failed / cancelled / partial / deleted on today's date
    { id: 'RCP-3', amount: 900, status: 'failed', date: '2026-12-21' },
    { id: 'RCP-4', amount: 800, status: 'cancelled', date: '2026-12-21' },
    { id: 'RCP-5', amount: 1000, status: 'partial', date: '2026-12-21' },
    { id: 'RCP-6', amount: 5000, status: 'paid', date: '2026-12-21', isDeleted: true },

    // Earlier in December 2026
    { id: 'RCP-7', amount: 2500, status: 'paid', date: '2026-12-05' },
    // November 2026
    { id: 'RCP-8', amount: 4000, status: 'paid', date: '2026-11-18' },
    // July 2025
    { id: 'RCP-9', amount: 6000, status: 'paid', date: '2025-07-10' },
    // January 2024
    { id: 'RCP-10', amount: 3500, status: 'paid', date: '2024-01-20' },
    // March 2023
    { id: 'RCP-11', amount: 2000, status: 'paid', date: '2023-03-14' },
    // January 2027
    { id: 'RCP-12', amount: 5500, status: 'paid', date: '2027-01-04' }
  ];

  // Today's Collections (always current date)
  assert.equal(calculateTodayCollections(samplePayments, '2026-12-21'), 4500);

  // Monthly Collections & synchronized Payment History for Nov 2026, Dec 2026, Jan 2027, and empty month
  const nov2026Rows = filterPaymentsByMonthYear(samplePayments, '11', '2026');
  assert.deepEqual(nov2026Rows.map((r) => r.id), ['RCP-8']);
  assert.equal(calculateMonthlyCollections(samplePayments, '11', '2026'), 4000);

  const dec2026Rows = filterPaymentsByMonthYear(samplePayments, '12', '2026');
  assert.deepEqual(dec2026Rows.map((r) => r.id), ['RCP-1', 'RCP-2', 'RCP-3', 'RCP-4', 'RCP-5', 'RCP-7']);
  const dec2026SuccessfulSum = dec2026Rows.filter(isSuccessfulPayment).reduce((s, r) => s + Number(r.amount), 0);
  assert.equal(calculateMonthlyCollections(samplePayments, '12', '2026'), 7000);
  assert.equal(calculateMonthlyCollections(samplePayments, '12', '2026'), dec2026SuccessfulSum);

  const jan2027Rows = filterPaymentsByMonthYear(samplePayments, '01', '2027');
  assert.deepEqual(jan2027Rows.map((r) => r.id), ['RCP-12']);
  assert.equal(calculateMonthlyCollections(samplePayments, '01', '2027'), 5500);

  const emptyMonthRows = filterPaymentsByMonthYear(samplePayments, '02', '2027');
  assert.equal(emptyMonthRows.length, 0);
  assert.equal(calculateMonthlyCollections(samplePayments, '02', '2027'), 0);

  assert.equal(calculateMonthlyCollections(samplePayments, '07', '2025'), 6000);
  assert.equal(calculateMonthlyCollections(samplePayments, '01', '2024'), 3500);
  assert.equal(calculateMonthlyCollections(samplePayments, '03', '2023'), 2000);

  // Yearly Collections
  assert.equal(calculateYearlyCollections(samplePayments, '2026'), 11000);
  assert.equal(calculateYearlyCollections(samplePayments, '2025'), 6000);
  assert.equal(calculateYearlyCollections(samplePayments, '2024'), 3500);
  assert.equal(calculateYearlyCollections(samplePayments, '2023'), 2000);
  assert.equal(calculateYearlyCollections(samplePayments, '2027'), 5500);
  assert.equal(calculateYearlyCollections(samplePayments, '2028'), 0);
});

test('PaymentManagementScreen removes Pending Dues Balance and synchronizes Monthly Collections with Payment History', () => {
  const screenCode = fs.readFileSync(
    path.join(srcDir, 'screens', 'owner', 'payments', 'PaymentManagementScreen.jsx'),
    'utf8'
  );
  assert.ok(screenCode.includes("Today's Collections"), "Keeps Today's Collections card");
  assert.ok(screenCode.includes('Monthly Collections'), 'Renders Monthly Collections card');
  assert.ok(!screenCode.includes("This Month's Collections"), "Removes old This Month's Collections title");
  assert.ok(!screenCode.includes('Pending Dues Balance'), 'Removes Pending Dues Balance card');
  assert.ok(screenCode.includes('Yearly Collections'), 'Renders Yearly Collections card');
  assert.ok(screenCode.includes('COLLECTION_MONTH_OPTIONS'), 'Uses January-December month options');
  assert.ok(screenCode.includes('COLLECTION_YEAR_OPTIONS'), 'Uses 2023-2050 year options');
  assert.ok(screenCode.includes('filterPaymentsByMonthYear'), 'Synchronizes Payment History with selected month/year');
  assert.ok(screenCode.includes('setCurrentPage(1)'), 'Resets pagination to page 1 when filters change');
  assert.ok(screenCode.includes('No payment records found for ${selectedMonthLabel} ${selectedMonthYear}'), 'Shows empty state for selected period');
  assert.ok(screenCode.includes("header: 'Member ID'"), 'Replaces Receipt No. column with Member ID');
  assert.ok(!screenCode.includes("header: 'Receipt No.'"), 'Removes Receipt No. column heading');
  assert.ok(screenCode.includes('getDisplayMemberId'), 'Uses getDisplayMemberId to render Member ID');
  assert.ok(screenCode.includes('setSelectedReceipt(p)'), 'Keeps Receipt button functionality unchanged');
});

test('getDisplayMemberId displays numeric/custom Member IDs and never UUIDs or receipt numbers', () => {
  assert.equal(getDisplayMemberId({ id: 'RCP-2026-12345', customMemberId: '2117' }), '2117');
  assert.equal(getDisplayMemberId({ id: 'RCP-2026-12345', custom_member_id: '2118' }), '2118');
  assert.equal(getDisplayMemberId({ id: 'RCP-2026-12345', customMemberId: '123e4567-e89b-12d3-a456-426614174000' }), '—');
  assert.equal(getDisplayMemberId({ id: 'RCP-2026-12345', customMemberId: 'RCP-2026-12345' }), '—');
  assert.equal(getDisplayMemberId({ id: 'RCP-2026-12345', customMemberId: 'REC-2026-99999' }), '—');
  assert.equal(getDisplayMemberId({ id: 'RCP-2026-12345' }), '—');
});

console.log(`\nFrontend Payment Collections tests passed: ${passed}/${total}\n`);
