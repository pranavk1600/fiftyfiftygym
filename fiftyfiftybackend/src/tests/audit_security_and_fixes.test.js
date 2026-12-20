import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '../../');
dotenv.config({ path: path.join(backendRoot, '.env') });

import app from '../app.js';
import db from '../config/db.js';
import { ROLES } from '../constants/roles.constant.js';

let server = null;
let serverPort = 0;
const JWT_SECRET = process.env.JWT_SECRET || 'fiftyfifty_jwt_super_secret_key_2026';

const startServer = () =>
  new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      serverPort = server.address().port;
      resolve();
    });
  });

const stopServer = () =>
  new Promise((resolve) => {
    if (server) server.close(() => resolve());
    else resolve();
  });

const request = (method, urlPath, body = null, headers = {}) =>
  new Promise((resolve, reject) => {
    let reqBody = body;
    const reqHeaders = { ...headers };
    if (body !== null && typeof body === 'object') {
      reqBody = JSON.stringify(body);
      reqHeaders['content-type'] = 'application/json';
      reqHeaders['content-length'] = Buffer.byteLength(reqBody);
    }

    const req = http.request(
      { hostname: '127.0.0.1', port: serverPort, path: urlPath, method, headers: reqHeaders },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try {
            parsed = JSON.parse(text);
          } catch (_e) {
            parsed = text;
          }
          resolve({ status: res.statusCode, body: parsed });
        });
      }
    );
    req.on('error', reject);
    if (reqBody) req.write(reqBody);
    req.end();
  });

async function runAuditTests() {
  console.log('\n======================================================');
  console.log('System Audit Security & Functional Regression Tests');
  console.log('======================================================\n');

  await startServer();

  const ts = Date.now();
  const gymA = `gym_audit_a_${ts}`;
  const gymB = `gym_audit_b_${ts}`;
  const memberA = `mem_audit_a_${ts}`;
  let planAId = null;
  let attBId = null;

  const ownerAToken = jwt.sign({ id: `own_a_${ts}`, email: 'ownera@audit.test', role: ROLES.GYM_OWNER, gymId: gymA, fullName: 'Owner A' }, JWT_SECRET, { expiresIn: '1h' });
  const ownerBToken = jwt.sign({ id: `own_b_${ts}`, email: 'ownerb@audit.test', role: ROLES.GYM_OWNER, gymId: gymB, fullName: 'Owner B' }, JWT_SECRET, { expiresIn: '1h' });
  const memberAToken = jwt.sign({ id: memberA, memberId: memberA, email: 'membera@audit.test', role: ROLES.MEMBER, gymId: gymA, fullName: 'Member Audit A' }, JWT_SECRET, { expiresIn: '1h' });

  let passed = 0;
  let failed = 0;

  const test = async (name, fn) => {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ✗ ${name}:`, err.message);
      failed++;
    }
  };

  try {
    const pwHash = await bcrypt.hash('OldPass123!', 10);
    await db.query(
      `INSERT INTO gyms (id, name, slug, status, email) VALUES ($1, 'Audit Gym A', $3, 'active', 'a@audit.test'), ($2, 'Audit Gym B', $4, 'active', 'b@audit.test') ON CONFLICT (id) DO NOTHING`,
      [gymA, gymB, `audit-a-${ts}`, `audit-b-${ts}`]
    );
    await db.query(
      `INSERT INTO members (id, gym_id, full_name, phone, email, password_hash, status) VALUES ($1, $2, 'Member Audit A', '9999988888', 'membera@audit.test', $3, 'active')`,
      [memberA, gymA, pwHash]
    );

    // 1. RBAC: Member role blocked from Owner/Admin endpoints
    await test('MEMBER token is rejected (403) on owner/admin routes (/members, /plans, /payments, /inquiries, /dashboard, /attendance)', async () => {
      const endpoints = [
        ['GET', '/api/members'],
        ['GET', '/api/plans'],
        ['POST', '/api/plans', { name: 'Hack', price: 1 }],
        ['GET', '/api/payments'],
        ['GET', '/api/inquiries'],
        ['GET', '/api/dashboard'],
        ['GET', '/api/attendance']
      ];
      for (const [m, p, b] of endpoints) {
        const res = await request(m, p, b || null, { Authorization: `Bearer ${memberAToken}` });
        assert.strictEqual(res.status, 403, `${m} ${p} expected 403 for MEMBER, got ${res.status}`);
      }
    });

    // 2. Plan price = 0 allowed and tenant isolation enforced on PUT/DELETE /plans/:id
    await test('Zero-price trial plan creation works & cross-gym plan edit/delete is blocked', async () => {
      const createRes = await request('POST', '/api/plans', { name: '7-Day Free Trial', durationDays: 7, price: 0 }, { Authorization: `Bearer ${ownerAToken}` });
      assert.strictEqual(createRes.status, 201);
      assert.strictEqual(parseFloat(createRes.body.data.price), 0);
      planAId = createRes.body.data.id;

      const crossEdit = await request('PUT', `/api/plans/${planAId}`, { name: 'Hacked Plan', price: 999 }, { Authorization: `Bearer ${ownerBToken}` });
      assert.strictEqual(crossEdit.status, 404, 'Gym B must not modify Gym A plan');

      const crossDel = await request('DELETE', `/api/plans/${planAId}`, null, { Authorization: `Bearer ${ownerBToken}` });
      assert.strictEqual(crossDel.status, 404, 'Gym B must not delete Gym A plan');
    });

    // 3. Attendance check-out tenant isolation + dateFilter support
    await test('Attendance dateFilter (TODAY/YESTERDAY/WEEK) works & cross-gym check-out is blocked', async () => {
      const ciB = await request('POST', '/api/attendance/check-in', { memberName: 'Gym B Athlete' }, { Authorization: `Bearer ${ownerBToken}` });
      assert.strictEqual(ciB.status, 201);
      attBId = ciB.body.data.id;

      // Cross-gym check-out blocked
      const crossCo = await request('POST', '/api/attendance/check-out', { id: attBId }, { Authorization: `Bearer ${ownerAToken}` });
      assert.strictEqual(crossCo.status, 404, 'Gym A must not check out Gym B attendance');

      // Date filter queries execute cleanly
      for (const f of ['TODAY', 'YESTERDAY', 'WEEK']) {
        const listRes = await request('GET', `/api/attendance?dateFilter=${f}`, null, { Authorization: `Bearer ${ownerBToken}` });
        assert.strictEqual(listRes.status, 200);
        assert.ok(Array.isArray(listRes.body.data));
      }
      const todayList = await request('GET', '/api/attendance?dateFilter=TODAY', null, { Authorization: `Bearer ${ownerBToken}` });
      assert.ok(todayList.body.data.some((r) => r.id === attBId));
    });

    // 4. Member self-service endpoints (/attendance/me, /members/me/profile, /members/me/change-password)
    await test('Authenticated MEMBER can view attendance (/attendance/me), update profile, and change password', async () => {
      const attRes = await request('GET', '/api/attendance/me', null, { Authorization: `Bearer ${memberAToken}` });
      assert.strictEqual(attRes.status, 200);
      assert.ok(Array.isArray(attRes.body.data));

      const updProf = await request('PUT', '/api/members/me/profile', { fullName: 'Member Audit Updated', phone: '9999988881', email: 'membera@audit.test' }, { Authorization: `Bearer ${memberAToken}` });
      assert.strictEqual(updProf.status, 200);
      assert.strictEqual(updProf.body.data.fullName, 'Member Audit Updated');

      const badPw = await request('POST', '/api/members/me/change-password', { currentPassword: 'WrongPassword', newPassword: 'NewPass456!' }, { Authorization: `Bearer ${memberAToken}` });
      assert.strictEqual(badPw.status, 401);

      const goodPw = await request('POST', '/api/members/me/change-password', { currentPassword: 'OldPass123!', newPassword: 'NewPass456!' }, { Authorization: `Bearer ${memberAToken}` });
      assert.strictEqual(goodPw.status, 200);
    });
  } finally {
    try {
      await db.query('DELETE FROM attendance WHERE gym_id IN ($1, $2)', [gymA, gymB]);
      await db.query('DELETE FROM membership_plans WHERE gym_id IN ($1, $2)', [gymA, gymB]);
      await db.query('DELETE FROM members WHERE id = $1', [memberA]);
      await db.query('DELETE FROM gyms WHERE id IN ($1, $2)', [gymA, gymB]);
    } catch (_e) {}
    await stopServer();
  }

  console.log('\n======================================================');
  console.log(`Audit Suite Results: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');
  process.exit(failed > 0 ? 1 : 0);
}

runAuditTests().catch((err) => {
  console.error('Fatal error running audit tests:', err);
  process.exit(1);
});
