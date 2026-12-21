import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import app from '../app.js';
import db from '../config/db.js';
import {
  MEMBER_NUMERIC_ORDER_BY_SQL,
  MEMBER_FALLBACK_ORDER_BY_SQL,
  compareMembersByIdAsc,
  formatMemberResponse
} from '../services/member.service.js';

let passed = 0;
let total = 0;

function check(cond, msg) {
  total++;
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
  passed++;
  console.log(`  ✓ ${msg}`);
}

async function run() {
  console.log('\n======================================================');
  console.log('Backend Member Numeric Ascending Sort Verification');
  console.log('======================================================\n');

  // 1. Comparator unit tests (avoid lexicographical "1, 10, 100, 2" mistakes)
  const unsorted = [
    { id: '5050_2116', customMemberId: '2116' },
    { id: '5050_10', customMemberId: '10' },
    { id: '5050_2', customMemberId: '2' },
    { id: '5050_100', customMemberId: '100' },
    { id: '5050_1', customMemberId: '1' },
    { id: '5050_21', customMemberId: '21' }
  ];
  const sortedUnit = [...unsorted].sort(compareMembersByIdAsc).map((m) => m.customMemberId);
  assert.deepEqual(sortedUnit, ['1', '2', '10', '21', '100', '2116']);
  check(true, 'Comparator sorts 1, 2, 10, 21, 100, 2116 numerically (not lexicographically)');

  // 2. Fallback ID-only comparator with prefixed IDs & very large numeric IDs
  const prefixed = [
    { id: '5050_100' },
    { id: '5050_9' },
    { id: '5050_10' },
    { id: 'mem_9999999999999' }
  ];
  const sortedPrefixed = [...prefixed].sort(compareMembersByIdAsc).map((m) => m.id);
  assert.deepEqual(sortedPrefixed, ['5050_9', '5050_10', '5050_100', 'mem_9999999999999']);
  check(true, 'Comparator handles prefixed IDs and >32-bit numbers cleanly');

  // 3. Verify live database query using exact GET /api/members SQL ORDER BY for 5050 Fitness Club
  const gymId = 'gym_1795450054922_a8c7b9';
  const queryText = `
    SELECT
      m.id, m.custom_member_id AS "customMemberId", m.gym_id AS "gymId", m.full_name AS name,
      m.phone, m.email, m.slug, m.current_plan_name AS plan, m.current_plan_id AS "planId",
      TO_CHAR(m.payment_date, 'YYYY-MM-DD') AS "paymentDate",
      TO_CHAR(m.join_date, 'YYYY-MM-DD') AS "joinDate",
      TO_CHAR(m.first_join_date, 'YYYY-MM-DD') AS "firstJoinDate",
      TO_CHAR(m.expiry_date, 'YYYY-MM-DD') AS "expiryDate",
      m.duration_months AS "durationMonths", m.membership_type AS "membershipType",
      m.total_amount AS "totalAmount", m.paid_amount AS "paidAmount",
      m.balance_amount AS "balanceAmount", m.receipt_number AS "receiptNumber",
      m.status, m.total_visits AS visits, m.created_at AS "createdAt"
    FROM members m
    WHERE m.gym_id = $1
    ${MEMBER_NUMERIC_ORDER_BY_SQL}
  `;
  const res = await db.query(queryText, [gymId]);
  const members = res.rows.map(formatMemberResponse);

  const countRes = await db.query('SELECT COUNT(*)::int AS cnt FROM members WHERE gym_id = $1', [gymId]);
  assert.equal(members.length, countRes.rows[0].cnt);
  check(members.length === 1118, `Query returned all ${members.length} 5050 Fitness Club members with zero missing rows`);

  const uniqueIds = new Set(members.map((m) => m.id));
  assert.equal(uniqueIds.size, members.length);
  check(true, 'Zero duplicate member records across all pages');

  for (let i = 0; i < members.length - 1; i++) {
    const curr = Number(members[i].customMemberId);
    const next = Number(members[i + 1].customMemberId);
    assert.ok(!isNaN(curr) && !isNaN(next), `Valid numeric customMemberId at index ${i}`);
    assert.ok(curr <= next, `Out of order at index ${i}: ${curr} > ${next}`);
  }
  check(true, 'All 1,118 records are strictly ordered in ascending numeric Member ID order');

  // Verify Page 1, Page 2, and Last Page slices (PAGE_SIZE = 25)
  const PAGE_SIZE = 25;
  const page1 = members.slice(0, PAGE_SIZE);
  const page2 = members.slice(PAGE_SIZE, PAGE_SIZE * 2);
  const totalPages = Math.ceil(members.length / PAGE_SIZE);
  const lastPage = members.slice((totalPages - 1) * PAGE_SIZE);

  assert.equal(page1[0].customMemberId, '1');
  assert.ok(Number(page1[page1.length - 1].customMemberId) < Number(page2[0].customMemberId));
  assert.equal(lastPage[lastPage.length - 1].customMemberId, '2119');
  check(
    true,
    `Pagination verified: Page 1 starts at ID ${page1[0].customMemberId}..${page1[page1.length - 1].customMemberId}, Page 2 starts at ID ${page2[0].customMemberId}, Page ${totalPages} ends at ID ${lastPage[lastPage.length - 1].customMemberId}`
  );

  // 4. Verify search + status filter preserve ascending order
  const searchRes = await db.query(
    `SELECT m.id, m.custom_member_id AS "customMemberId", m.full_name AS name, m.status, m.expiry_date AS "expiryDate"
     FROM members m
     WHERE m.gym_id = $1 AND m.full_name ILIKE $2
     ${MEMBER_NUMERIC_ORDER_BY_SQL}`,
    [gymId, '%patil%']
  );
  for (let i = 0; i < searchRes.rows.length - 1; i++) {
    assert.ok(Number(searchRes.rows[i].customMemberId) <= Number(searchRes.rows[i + 1].customMemberId));
  }
  check(searchRes.rows.length > 0, `Filtered search ('patil': ${searchRes.rows.length} rows) maintains strict numeric ascending order`);

  // 5. Verify fallback query syntax runs cleanly against Postgres without errors
  const fbRes = await db.query(
    `SELECT id, full_name AS name, created_at AS "createdAt"
     FROM members
     WHERE gym_id = $1
     ${MEMBER_FALLBACK_ORDER_BY_SQL}
     LIMIT 10`,
    [gymId]
  );
  assert.equal(fbRes.rows[0].id, '5050_1');
  assert.equal(fbRes.rows[1].id, '5050_3');
  check(true, `Fallback SQL ORDER BY runs cleanly and returns ${fbRes.rows[0].id}, ${fbRes.rows[1].id}...`);

  // 6. End-to-end HTTP test via Express GET /api/members (all, search, status)
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address();
    const token = jwt.sign(
      { id: 'test_owner', role: 'GYM_OWNER', gymId },
      process.env.JWT_SECRET,
      { expiresIn: '5m' }
    );
    const headers = { Authorization: `Bearer ${token}`, 'x-gym-id': gymId };

    const allResp = await fetch(`http://127.0.0.1:${port}/api/members`, { headers });
    assert.equal(allResp.status, 200);
    const allJson = await allResp.json();
    const apiMembers = allJson.data;
    assert.equal(apiMembers.length, 1118);
    assert.equal(apiMembers[0].customMemberId, '1');
    assert.equal(apiMembers[apiMembers.length - 1].customMemberId, '2119');
    for (let i = 0; i < apiMembers.length - 1; i++) {
      assert.ok(Number(apiMembers[i].customMemberId) <= Number(apiMembers[i + 1].customMemberId));
    }
    check(true, `GET /api/members returns ${apiMembers.length} members strictly ascending (${apiMembers[0].customMemberId}..${apiMembers[apiMembers.length - 1].customMemberId})`);

    const activeResp = await fetch(`http://127.0.0.1:${port}/api/members?status=active`, { headers });
    assert.equal(activeResp.status, 200);
    const activeJson = await activeResp.json();
    const activeMembers = activeJson.data;
    for (let i = 0; i < activeMembers.length - 1; i++) {
      assert.ok(Number(activeMembers[i].customMemberId) <= Number(activeMembers[i + 1].customMemberId));
    }
    check(activeMembers.length > 0, `GET /api/members?status=active (${activeMembers.length} rows) preserves ascending order`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  console.log(`\nAll ${passed}/${total} backend sorting checks passed.\n`);
  process.exit(0);
}

run().catch((err) => {
  console.error('\n✗ TEST FAILED:', err);
  process.exit(1);
});
