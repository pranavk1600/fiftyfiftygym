import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_MEMBERS_PAGE_SIZE,
  MONTH_FILTER_OPTIONS,
  YEAR_FILTER_OPTIONS,
  compareMembersByIdAsc,
  getLastPageNumber,
  getMemberJoinMonth,
  getMemberJoinYear,
  sortMembersByIdAsc,
  validateAndParsePageNumber
} from '../shared/utils/memberSort.js';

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
console.log('Frontend Member Numeric Ascending Sort & Sr. No. Tests');
console.log('======================================================\n');

test('Sorts numeric customMemberIds ascending instead of lexicographical string order', () => {
  const input = [
    { id: '5050_2116', customMemberId: '2116', name: 'anant pawar' },
    { id: '5050_100', customMemberId: '100', name: 'Member 100' },
    { id: '5050_9', customMemberId: '9', name: 'Prashant raut' },
    { id: '5050_10', customMemberId: '10', name: 'Member 10' },
    { id: '5050_1', customMemberId: '1', name: 'Mahadevi shinde' }
  ];

  const sorted = sortMembersByIdAsc(input);
  assert.deepEqual(
    sorted.map((m) => m.customMemberId),
    ['1', '9', '10', '100', '2116']
  );
  assert.equal(compareMembersByIdAsc(sorted[0], sorted[4]) < 0, true);
});

test('Newly added member is inserted into its exact numerical position', () => {
  const existing = [
    { id: '5050_1', customMemberId: '1' },
    { id: '5050_3', customMemberId: '3' },
    { id: '5050_2116', customMemberId: '2116' }
  ];
  const addedHigher = { id: '2120', customMemberId: '2120' };
  const addedMiddle = { id: '2', customMemberId: '2' };

  const afterHigher = sortMembersByIdAsc([addedHigher, ...existing]);
  assert.deepEqual(afterHigher.map((m) => m.customMemberId), ['1', '3', '2116', '2120']);

  const afterMiddle = sortMembersByIdAsc([addedMiddle, ...afterHigher]);
  assert.deepEqual(afterMiddle.map((m) => m.customMemberId), ['1', '2', '3', '2116', '2120']);
});

test('Pagination slices across 3 pages keep strict ascending numerical sequence with no duplicates or gaps', () => {
  const PAGE_SIZE = 25;
  const raw = Array.from({ length: 60 }, (_, idx) => ({
    id: `5050_${60 - idx}`,
    customMemberId: String(60 - idx)
  }));
  const sorted = sortMembersByIdAsc(raw);

  const page1 = sorted.slice(0, PAGE_SIZE);
  const page2 = sorted.slice(PAGE_SIZE, PAGE_SIZE * 2);
  const page3 = sorted.slice(PAGE_SIZE * 2, PAGE_SIZE * 3);

  assert.equal(page1[0].customMemberId, '1');
  assert.equal(page1[24].customMemberId, '25');
  assert.equal(page2[0].customMemberId, '26');
  assert.equal(page2[24].customMemberId, '50');
  assert.equal(page3[0].customMemberId, '51');
  assert.equal(page3[9].customMemberId, '60');
});

test('Sr. No. continues consecutively across all 23 pages at 50/page (1..1118) while Member IDs stay unchanged', () => {
  const PAGE_SIZE = DEFAULT_MEMBERS_PAGE_SIZE;
  assert.equal(PAGE_SIZE, 50);

  const totalMembers = 1118;
  const simulatedMembers = Array.from({ length: totalMembers }, (_, i) => ({
    id: `5050_${i + 1}`,
    customMemberId: String((i + 1) * 2 - 1) // ascending numeric IDs: 1, 3, 5, ...
  }));

  const totalPages = getLastPageNumber(simulatedMembers.length, PAGE_SIZE);
  assert.equal(totalPages, 23);

  const seenSerials = [];
  const seenIds = new Set();
  for (let page = 1; page <= totalPages; page++) {
    const pageOffset = (page - 1) * PAGE_SIZE;
    const slice = simulatedMembers.slice(pageOffset, pageOffset + PAGE_SIZE);
    if (page < totalPages) {
      assert.equal(slice.length, 50, `Page ${page} has 50 records`);
    } else {
      assert.equal(slice.length, 18, 'Last page (Page 23) has remaining 18 records');
    }
    slice.forEach((m, rowIdx) => {
      const srNo = pageOffset + rowIdx + 1;
      seenSerials.push(srNo);
      seenIds.add(m.id);
      assert.equal(m.customMemberId, String(srNo * 2 - 1));
    });
  }

  assert.equal(seenSerials.length, totalMembers);
  assert.equal(seenIds.size, totalMembers, 'Zero duplicate records across all 23 pages');
  assert.equal(seenSerials[0], 1);
  assert.equal(seenSerials[49], 50);
  assert.equal(seenSerials[50], 51);
  assert.equal(seenSerials[totalMembers - 1], 1118);
});

test('getLastPageNumber calculates filtered last page accurately including edge cases', () => {
  assert.equal(getLastPageNumber(0, 50), 1);
  assert.equal(getLastPageNumber(1, 50), 1);
  assert.equal(getLastPageNumber(50, 50), 1);
  assert.equal(getLastPageNumber(51, 50), 2);
  assert.equal(getLastPageNumber(120, 50), 3);
  assert.equal(getLastPageNumber(1118, 50), 23);
});

test('Table.jsx passes rowIdx, memberTableColumns.jsx renders Sr. No. before ID, and MemberManagementScreen defaults to 50/page & last page', () => {
  const tableCode = fs.readFileSync(path.join(srcDir, 'shared', 'components', 'Table', 'Table.jsx'), 'utf8');
  assert.ok(tableCode.includes('col.render(row, rowIdx)'), 'Table.jsx passes (row, rowIdx) to col.render');

  const colsCode = fs.readFileSync(
    path.join(srcDir, 'screens', 'owner', 'members', 'components', 'memberTableColumns.jsx'),
    'utf8'
  );
  const srIndex = colsCode.indexOf("header: 'Sr. No.'");
  const idIndex = colsCode.indexOf("header: 'ID'");
  assert.ok(srIndex > -1 && idIndex > -1 && srIndex < idIndex, 'Sr. No. column precedes ID column');
  assert.ok(colsCode.includes('pageOffset + rowIdx + 1'), 'Serial number uses continuous pagination offset');

  const screenCode = fs.readFileSync(
    path.join(srcDir, 'screens', 'owner', 'members', 'MemberManagementScreen.jsx'),
    'utf8'
  );
  assert.ok(screenCode.includes('DEFAULT_MEMBERS_PAGE_SIZE'), 'Uses 50-per-page constant');
  assert.ok(screenCode.includes('getLastPageNumber(filteredMembers.length, PAGE_SIZE)'), 'Computes dynamic last page');
  assert.ok(screenCode.includes('setCurrentPage(totalPages)'), 'Navigates to last page on initial load & filter change');
  assert.ok(screenCode.includes('validateAndParsePageNumber(pageInput, totalPages)'), 'Validates direct Go to Page input');
  assert.ok(screenCode.includes('<form onSubmit={handleGoToPage}'), 'Supports Enter and Go button submission');
});

test('validateAndParsePageNumber accepts valid 1..totalPages and rejects 0, negatives, decimals, text, and out-of-range values', () => {
  // Valid pages across 23-page dataset
  assert.deepEqual(validateAndParsePageNumber('1', 23), { valid: true, page: 1, error: '' });
  assert.deepEqual(validateAndParsePageNumber('15', 23), { valid: true, page: 15, error: '' });
  assert.deepEqual(validateAndParsePageNumber(' 23 ', 23), { valid: true, page: 23, error: '' });
  assert.deepEqual(validateAndParsePageNumber('1', 1), { valid: true, page: 1, error: '' });

  // Invalid inputs
  const emptyRes = validateAndParsePageNumber('', 23);
  assert.equal(emptyRes.valid, false);
  assert.ok(emptyRes.error.includes('1 and 23'));

  const zeroRes = validateAndParsePageNumber('0', 23);
  assert.equal(zeroRes.valid, false);
  assert.ok(zeroRes.error.includes('1 and 23'));

  const negRes = validateAndParsePageNumber('-5', 23);
  assert.equal(negRes.valid, false);
  assert.ok(negRes.error.includes('1 and 23'));

  const decRes = validateAndParsePageNumber('2.5', 23);
  assert.equal(decRes.valid, false);
  assert.ok(decRes.error.includes('1 and 23'));

  const decZeroRes = validateAndParsePageNumber('1.0', 23);
  assert.equal(decZeroRes.valid, false);

  const textRes = validateAndParsePageNumber('abc', 23);
  assert.equal(textRes.valid, false);

  const sciRes = validateAndParsePageNumber('1e2', 23);
  assert.equal(sciRes.valid, false);

  const overRes = validateAndParsePageNumber('24', 23);
  assert.equal(overRes.valid, false);
  assert.ok(overRes.error.includes('1 and 23'));

  const overSingleRes = validateAndParsePageNumber('2', 1);
  assert.equal(overSingleRes.valid, false);
  assert.ok(overSingleRes.error.includes('1 and 1'));
});

test('MONTH_FILTER_OPTIONS covers All Months plus January to December and getMemberJoinMonth extracts join month accurately', () => {
  assert.equal(MONTH_FILTER_OPTIONS.length, 13);
  assert.deepEqual(MONTH_FILTER_OPTIONS[0], { value: 'ALL', label: 'All Months' });
  assert.deepEqual(MONTH_FILTER_OPTIONS[1], { value: '01', label: 'January' });
  assert.deepEqual(MONTH_FILTER_OPTIONS[12], { value: '12', label: 'December' });

  assert.equal(getMemberJoinMonth({ joinDate: '2026-01-15' }), '01');
  assert.equal(getMemberJoinMonth({ joinDate: '2026-11-23' }), '11');
  assert.equal(getMemberJoinMonth({ joinDate: '2026-12-01' }), '12');
  assert.equal(getMemberJoinMonth({ joinDate: '2026-12-02T00:00:00.000Z' }), '12');
  assert.equal(getMemberJoinMonth({ firstJoinDate: '2025-07-07' }), '07');
  assert.equal(getMemberJoinMonth({ joinDate: '15-03-2026' }), '03');
  assert.equal(getMemberJoinMonth({}), null);
  assert.equal(getMemberJoinMonth({ joinDate: 'invalid' }), null);

  const screenCode = fs.readFileSync(
    path.join(srcDir, 'screens', 'owner', 'members', 'MemberManagementScreen.jsx'),
    'utf8'
  );
  assert.ok(screenCode.includes('MONTH_FILTER_OPTIONS'), 'MemberManagementScreen renders January-December month filter');
  assert.ok(screenCode.includes('getMemberJoinMonth'), 'MemberManagementScreen filters members by join month');
});

test('YEAR_FILTER_OPTIONS covers All Years plus 2024 to 2050 and getMemberJoinYear extracts join year accurately', () => {
  assert.equal(YEAR_FILTER_OPTIONS.length, 28);
  assert.deepEqual(YEAR_FILTER_OPTIONS[0], { value: 'ALL', label: 'All Years' });
  assert.deepEqual(YEAR_FILTER_OPTIONS[1], { value: '2024', label: '2024' });
  assert.deepEqual(YEAR_FILTER_OPTIONS[2], { value: '2025', label: '2025' });
  assert.deepEqual(YEAR_FILTER_OPTIONS[3], { value: '2026', label: '2026' });
  assert.deepEqual(YEAR_FILTER_OPTIONS[4], { value: '2027', label: '2027' });
  assert.deepEqual(YEAR_FILTER_OPTIONS[27], { value: '2050', label: '2050' });

  assert.equal(getMemberJoinYear({ joinDate: '2024-01-15' }), '2024');
  assert.equal(getMemberJoinYear({ joinDate: '2026-12-01' }), '2026');
  assert.equal(getMemberJoinYear({ joinDate: '2027-06-20T00:00:00.000Z' }), '2027');
  assert.equal(getMemberJoinYear({ firstJoinDate: '2025-07-07' }), '2025');
  assert.equal(getMemberJoinYear({ joinDate: '15-03-2026' }), '2026');
  assert.equal(getMemberJoinYear({ joinDate: '15/03/26' }), '2026');
  assert.equal(getMemberJoinYear({}), null);
  assert.equal(getMemberJoinYear({ joinDate: 'invalid' }), null);

  const screenCode = fs.readFileSync(
    path.join(srcDir, 'screens', 'owner', 'members', 'MemberManagementScreen.jsx'),
    'utf8'
  );
  assert.ok(screenCode.includes('YEAR_FILTER_OPTIONS'), 'MemberManagementScreen renders 2024-2050 year filter');
  assert.ok(screenCode.includes('getMemberJoinYear'), 'MemberManagementScreen filters members by join year');
});

console.log(`\nFrontend Member Sort & Sr. No. tests passed: ${passed}/${total}\n`);
