import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '../../');
dotenv.config({ path: path.join(backendRoot, '.env') });

import app from '../app.js';
import { ROLES } from '../constants/roles.constant.js';

let server = null;
let serverPort = 0;
const JWT_SECRET = process.env.JWT_SECRET || 'fiftyfifty_jwt_super_secret_key_2026';

const startServer = () => {
  return new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      serverPort = server.address().port;
      resolve();
    });
  });
};

const stopServer = () => {
  return new Promise((resolve) => {
    if (server) server.close(() => resolve());
    else resolve();
  });
};

const request = (method, urlPath, body = null, headers = {}) => {
  return new Promise((resolve, reject) => {
    let reqBody = body;
    const reqHeaders = { ...headers };

    if (body !== null && typeof body === 'object') {
      reqBody = JSON.stringify(body);
      reqHeaders['content-type'] = 'application/json';
      reqHeaders['content-length'] = Buffer.byteLength(reqBody);
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: serverPort,
        path: urlPath,
        method,
        headers: reqHeaders
      },
      (res) => {
        let chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const rawText = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try {
            parsed = JSON.parse(rawText);
          } catch (_e) {
            parsed = rawText;
          }
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: parsed
          });
        });
      }
    );

    req.on('error', reject);
    if (reqBody) {
      req.write(reqBody);
    }
    req.end();
  });
};

async function runTests() {
  console.log('\n======================================================');
  console.log('🧪 Starting Tab-Based Authentication Isolation Test Suite');
  console.log('======================================================\n');

  await startServer();

  try {
    const tab1Id = 'tab_alpha_' + Date.now();
    const tab2Id = 'tab_beta_' + Date.now();

    // -------------------------------------------------------------------------
    // TEST 1: Super Admin Login binds tabId into JWT payload
    // -------------------------------------------------------------------------
    console.log('Test 1: Super Admin login binds client x-tab-id into JWT...');
    const saLoginRes = await request(
      'POST',
      '/api/auth/superadmin/login',
      {
        email: process.env.SUPERADMIN_EMAIL || 'leopardxtechnology@gmail.com',
        password: process.env.SUPERADMIN_INITIAL_PASSWORD || 'SuperAdmin#2026!FiftyFifty'
      },
      {
        'x-tab-id': tab1Id
      }
    );

    assert.equal(saLoginRes.statusCode, 200, `Expected 200, got ${saLoginRes.statusCode}: ${JSON.stringify(saLoginRes.body)}`);
    const saTokenTab1 = saLoginRes.body?.data?.token;
    assert.ok(saTokenTab1, 'Expected JWT token in login response');

    const decodedSaTab1 = jwt.verify(saTokenTab1, JWT_SECRET);
    assert.equal(decodedSaTab1.tabId, tab1Id, 'Decoded JWT must contain bound tabId');
    assert.equal(decodedSaTab1.role, ROLES.SUPER_ADMIN);
    console.log('   ✅ Tab 1 Super Admin JWT correctly bound to tabId:', decodedSaTab1.tabId);

    // -------------------------------------------------------------------------
    // TEST 2: Tab 1 request to protected route succeeds with matching x-tab-id
    // -------------------------------------------------------------------------
    console.log('\nTest 2: Tab 1 access to protected route succeeds with matching x-tab-id...');
    const meResTab1 = await request(
      'GET',
      '/api/auth/me',
      null,
      {
        'authorization': `Bearer ${saTokenTab1}`,
        'x-tab-id': tab1Id
      }
    );

    assert.equal(meResTab1.statusCode, 200, `Expected 200, got ${meResTab1.statusCode}`);
    assert.equal(meResTab1.body?.data?.user?.tabId, tab1Id);
    console.log('   ✅ Tab 1 authorized successfully with originating tabId');

    // -------------------------------------------------------------------------
    // TEST 3: Tab 2 cross-tab infiltration attempt is rejected with 401
    // -------------------------------------------------------------------------
    console.log('\nTest 3: Cross-tab access rejected when Tab 2 sends Tab 1\'s token with Tab 2\'s x-tab-id...');
    const meResTab2Infiltrate = await request(
      'GET',
      '/api/auth/me',
      null,
      {
        'authorization': `Bearer ${saTokenTab1}`,
        'x-tab-id': tab2Id
      }
    );

    assert.equal(meResTab2Infiltrate.statusCode, 401, `Expected 401 Unauthorized, got ${meResTab2Infiltrate.statusCode}`);
    const errMsg1 = meResTab2Infiltrate.body?.message || '';
    assert.ok(
      errMsg1.includes('belongs to another browser tab') || errMsg1.includes('Access denied'),
      `Expected tab isolation error message, got: "${errMsg1}"`
    );
    console.log('   ✅ Cross-tab access rejected with 401 Unauthorized:', errMsg1);

    // -------------------------------------------------------------------------
    // TEST 4: Missing x-tab-id header on tab-bound token is rejected with 401
    // -------------------------------------------------------------------------
    console.log('\nTest 4: Tab-bound token request without x-tab-id header is rejected...');
    const meResNoTab = await request(
      'GET',
      '/api/auth/me',
      null,
      {
        'authorization': `Bearer ${saTokenTab1}`
      }
    );

    assert.equal(meResNoTab.statusCode, 401, `Expected 401 Unauthorized, got ${meResNoTab.statusCode}`);
    const errMsg2 = meResNoTab.body?.message || '';
    assert.ok(
      errMsg2.includes('Tab session identifier missing') || errMsg2.includes('restricted'),
      `Expected missing tab header error message, got: "${errMsg2}"`
    );
    console.log('   ✅ Missing x-tab-id rejected with 401 Unauthorized:', errMsg2);

    // -------------------------------------------------------------------------
    // TEST 5: Tab 2 independent login and verification
    // -------------------------------------------------------------------------
    console.log('\nTest 5: Tab 2 performs independent login and establishes independent session...');
    const saLoginTab2Res = await request(
      'POST',
      '/api/auth/superadmin/login',
      {
        email: process.env.SUPERADMIN_EMAIL || 'leopardxtechnology@gmail.com',
        password: process.env.SUPERADMIN_INITIAL_PASSWORD || 'SuperAdmin#2026!FiftyFifty'
      },
      {
        'x-tab-id': tab2Id
      }
    );

    assert.equal(saLoginTab2Res.statusCode, 200);
    const saTokenTab2 = saLoginTab2Res.body?.data?.token;
    assert.ok(saTokenTab2);

    const decodedSaTab2 = jwt.verify(saTokenTab2, JWT_SECRET);
    assert.equal(decodedSaTab2.tabId, tab2Id);

    // Verify Tab 2 works with its own token & tabId
    const meResTab2 = await request(
      'GET',
      '/api/auth/me',
      null,
      {
        'authorization': `Bearer ${saTokenTab2}`,
        'x-tab-id': tab2Id
      }
    );
    assert.equal(meResTab2.statusCode, 200);
    assert.equal(meResTab2.body?.data?.user?.tabId, tab2Id);
    console.log('   ✅ Tab 2 independent session validated successfully');

    // -------------------------------------------------------------------------
    // TEST 6: Parallel Concurrent Execution across isolated tabs
    // -------------------------------------------------------------------------
    console.log('\nTest 6: Parallel concurrent requests from Tab 1 and Tab 2 execute without collision...');
    const [p1, p2, p3, p4] = await Promise.all([
      request('GET', '/api/auth/me', null, { authorization: `Bearer ${saTokenTab1}`, 'x-tab-id': tab1Id }),
      request('GET', '/api/auth/me', null, { authorization: `Bearer ${saTokenTab2}`, 'x-tab-id': tab2Id }),
      request('GET', '/api/auth/me', null, { authorization: `Bearer ${saTokenTab1}`, 'x-tab-id': tab1Id }),
      request('GET', '/api/auth/me', null, { authorization: `Bearer ${saTokenTab2}`, 'x-tab-id': tab2Id })
    ]);

    assert.equal(p1.statusCode, 200);
    assert.equal(p2.statusCode, 200);
    assert.equal(p3.statusCode, 200);
    assert.equal(p4.statusCode, 200);
    assert.equal(p1.body.data.user.tabId, tab1Id);
    assert.equal(p2.body.data.user.tabId, tab2Id);
    assert.equal(p3.body.data.user.tabId, tab1Id);
    assert.equal(p4.body.data.user.tabId, tab2Id);
    console.log('   ✅ All 4 concurrent requests succeeded with strict tab isolation');

    // -------------------------------------------------------------------------
    // TEST 7: Gym Owner Tab Session Isolation
    // -------------------------------------------------------------------------
    console.log('\nTest 7: Gym Owner login with x-tab-id generates tab-bound token...');
    const ownerTabId = 'tab_owner_' + Date.now();
    const ownerToken = jwt.sign(
      {
        id: 'usr_owner_test_1',
        email: 'owner@testgym.com',
        role: ROLES.GYM_OWNER,
        gymId: 'gym_001',
        fullName: 'Test Owner',
        tabId: ownerTabId
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    const ownerMeRes = await request(
      'GET',
      '/api/auth/me',
      null,
      {
        authorization: `Bearer ${ownerToken}`,
        'x-tab-id': ownerTabId
      }
    );
    assert.equal(ownerMeRes.statusCode, 200);
    assert.equal(ownerMeRes.body?.data?.user?.role, ROLES.GYM_OWNER);
    assert.equal(ownerMeRes.body?.data?.user?.tabId, ownerTabId);

    // Mismatched tab on Owner token
    const ownerMismatchRes = await request(
      'GET',
      '/api/auth/me',
      null,
      {
        authorization: `Bearer ${ownerToken}`,
        'x-tab-id': 'tab_alien_999'
      }
    );
    assert.equal(ownerMismatchRes.statusCode, 401);
    console.log('   ✅ Gym Owner session isolation verified');

    // -------------------------------------------------------------------------
    // TEST 8: Member Tab Session Isolation
    // -------------------------------------------------------------------------
    console.log('\nTest 8: Member token session isolation...');
    const memberTabId = 'tab_member_' + Date.now();
    const memberToken = jwt.sign(
      {
        id: 'usr_member_test_1',
        email: 'member@testgym.com',
        role: ROLES.MEMBER,
        gymId: 'gym_001',
        fullName: 'Test Member',
        tabId: memberTabId
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    const memberMeRes = await request(
      'GET',
      '/api/auth/me',
      null,
      {
        authorization: `Bearer ${memberToken}`,
        'x-tab-id': memberTabId
      }
    );
    assert.equal(memberMeRes.statusCode, 200);
    assert.equal(memberMeRes.body?.data?.user?.role, ROLES.MEMBER);
    assert.equal(memberMeRes.body?.data?.user?.tabId, memberTabId);

    const memberMismatchRes = await request(
      'GET',
      '/api/auth/me',
      null,
      {
        authorization: `Bearer ${memberToken}`,
        'x-tab-id': 'wrong_tab'
      }
    );
    assert.equal(memberMismatchRes.statusCode, 401);
    console.log('   ✅ Member session isolation verified');

    // -------------------------------------------------------------------------
    // TEST 9: Backward Compatibility for non-tab tokens (e.g. system/cron)
    // -------------------------------------------------------------------------
    console.log('\nTest 9: Backward compatibility for legacy tokens without tabId...');
    const legacyToken = jwt.sign(
      {
        id: 'usr_legacy_service',
        email: 'service@fiftyfiftygym.com',
        role: ROLES.SUPER_ADMIN,
        fullName: 'Legacy System'
      },
      JWT_SECRET,
      { expiresIn: '1h' }
    );

    const legacyRes = await request(
      'GET',
      '/api/auth/me',
      null,
      {
        authorization: `Bearer ${legacyToken}`
      }
    );
    assert.equal(legacyRes.statusCode, 200, `Legacy token should be accepted without tabId`);
    assert.equal(legacyRes.body?.data?.user?.email, 'service@fiftyfiftygym.com');
    console.log('   ✅ Legacy non-tab tokens continue to work gracefully');

    // -------------------------------------------------------------------------
    // TEST 10: Query parameter tabId fallback
    // -------------------------------------------------------------------------
    console.log('\nTest 10: Query param tabId fallback (?tabId=...) support...');
    const queryTabRes = await request(
      'GET',
      `/api/auth/me?tabId=${tab1Id}`,
      null,
      {
        authorization: `Bearer ${saTokenTab1}`
      }
    );
    assert.equal(queryTabRes.statusCode, 200);
    console.log('   ✅ Query parameter fallback verified');

    console.log('\n======================================================');
    console.log('🎉 ALL 10 TAB AUTHENTICATION ISOLATION TESTS PASSED!');
    console.log('======================================================\n');
  } finally {
    await stopServer();
  }
}

runTests().catch((err) => {
  console.error('\n❌ Test execution failed:', err);
  process.exit(1);
});
