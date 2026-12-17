import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '../../');
dotenv.config({ path: path.join(backendRoot, '.env') });

import app from '../app.js';
import db from '../config/db.js';
import { ROLES } from '../constants/roles.constant.js';
import { setCloudinaryUploaderForTest } from '../services/cloudinary.service.js';
import { runSocialMediaTablesMigration } from '../database/create_social_media_tables.js';

let server = null;
let serverPort = 0;
const JWT_SECRET = process.env.JWT_SECRET || 'dev_jwt_secret_key_12345';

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

    if (body !== null && typeof body === 'object' && !Buffer.isBuffer(body) && !reqHeaders['content-type']?.includes('multipart/form-data')) {
      reqBody = JSON.stringify(body);
      reqHeaders['content-type'] = 'application/json';
      reqHeaders['content-length'] = Buffer.byteLength(reqBody);
    } else if (Buffer.isBuffer(body)) {
      reqHeaders['content-length'] = body.length;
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
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const buffer = Buffer.concat(chunks);
          let parsed = null;
          try {
            parsed = JSON.parse(buffer.toString('utf-8'));
          } catch (_e) {
            parsed = buffer.toString('utf-8');
          }
          resolve({ status: res.statusCode, headers: res.headers, body: parsed, rawBuffer: buffer });
        });
      }
    );

    req.on('error', (err) => reject(err));
    if (reqBody !== null) {
      req.write(reqBody);
    }
    req.end();
  });
};

// Helper to construct multipart/form-data payloads
const buildMultipartPayload = (fields = {}, fileField = null) => {
  const boundary = `----WebKitFormBoundary${crypto.randomBytes(16).toString('hex')}`;
  const parts = [];

  for (const [key, val] of Object.entries(fields)) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${val}\r\n`
      )
    );
  }

  if (fileField) {
    const { name, filename, mimetype, buffer } = fileField;
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"; filename="${filename}"\r\nContent-Type: ${mimetype}\r\n\r\n`
      )
    );
    parts.push(buffer);
    parts.push(Buffer.from('\r\n'));
  }

  parts.push(Buffer.from(`--${boundary}--\r\n`));
  const payloadBuffer = Buffer.concat(parts);

  return {
    headers: {
      'content-type': `multipart/form-data; boundary=${boundary}`
    },
    buffer: payloadBuffer
  };
};

let passed = 0;
let failed = 0;

const test = async (name, fn) => {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${err.message}`);
    failed++;
  }
};

async function runSocialMediaTests() {
  console.log('\n======================================================');
  console.log('Social Media Banner Management & Distribution Tests');
  console.log('======================================================\n');

  await startServer();

  // Mock Cloudinary uploader for test environment
  setCloudinaryUploaderForTest(async (buf, opts) => {
    return {
      secure_url: `https://res.cloudinary.com/demo/image/upload/v12345/mock_banners/${Date.now()}.jpg`,
      public_id: `mock_banner_${Date.now()}`,
      format: 'jpg',
      width: 1080,
      height: 1080,
      bytes: buf.length
    };
  });

  const superAdminToken = jwt.sign(
    { id: 'sa_test_101', email: 'admin@leopardxgyms.com', role: ROLES.SUPER_ADMIN, fullName: 'Super Admin' },
    JWT_SECRET,
    { expiresIn: '2h' }
  );

  const gymIdA = `gym_sm_test_a_${Date.now()}`;
  const gymIdB = `gym_sm_test_b_${Date.now()}`;
  const gymIdC = `gym_sm_test_c_${Date.now()}`;

  const gymAOwnerToken = jwt.sign(
    { id: 'owner_a_101', email: 'ownera@gym.com', role: ROLES.GYM_OWNER, gymId: gymIdA, fullName: 'Gym A Owner' },
    JWT_SECRET,
    { expiresIn: '2h' }
  );

  const gymBOwnerToken = jwt.sign(
    { id: 'owner_b_101', email: 'ownerb@gym.com', role: ROLES.GYM_OWNER, gymId: gymIdB, fullName: 'Gym B Owner' },
    JWT_SECRET,
    { expiresIn: '2h' }
  );

  let banner1Id = null;
  let bannerMultiId = null;
  let bannerAllId = null;
  let bannerExpiredId = null;

  try {
    // Setup test database schema and test gyms
    await runSocialMediaTablesMigration().catch(() => {});

    await db.query(`
      INSERT INTO gyms (id, name, slug, status, email)
      VALUES 
        ($1, 'Pranav Gym Alpha', 'pranav-gym-alpha', 'active', 'pranav@alpha.com'),
        ($2, 'Thunder Fitness Beta', 'thunder-fitness-beta', 'active', 'thunder@beta.com'),
        ($3, 'Olympia Club Gamma', 'olympia-club-gamma', 'active', 'olympia@gamma.com')
      ON CONFLICT (id) DO NOTHING;
    `, [gymIdA, gymIdB, gymIdC]);

    // Test 1: Super Admin retrieves gym selection list
    await test('Super Admin can list active gyms for assignment dropdown', async () => {
      const res = await request('GET', '/api/admin/social-media/gyms', null, {
        Authorization: `Bearer ${superAdminToken}`
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.ok(Array.isArray(res.body.data));
      const gymIds = res.body.data.map((g) => g.id);
      assert.ok(gymIds.includes(gymIdA));
      assert.ok(gymIds.includes(gymIdB));
    });

    // Test 2: Super Admin uploads banner for single gym (Gym A)
    await test('Super Admin uploads a banner assigned only to Gym A', async () => {
      const fakeImage = Buffer.from('FAKE_PNG_BINARY_CONTENT_FOR_BANNER_TEST');
      const mp = buildMultipartPayload(
        {
          title: 'New Year 50% Off Special',
          description: 'Promotional discount banner for active gym members',
          gymIds: gymIdA,
          durationDays: 7
        },
        {
          name: 'banner',
          filename: 'new_year_promo.png',
          mimetype: 'image/png',
          buffer: fakeImage
        }
      );

      const res = await request('POST', '/api/admin/social-media/banners', mp.buffer, {
        Authorization: `Bearer ${superAdminToken}`,
        ...mp.headers
      });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.ok(res.body.data.id);
      assert.strictEqual(res.body.data.title, 'New Year 50% Off Special');
      assert.strictEqual(res.body.data.assignedGymsCount, 1);
      banner1Id = res.body.data.id;
    });

    // Test 3: Gym Isolation - Gym A receives the banner, Gym B does not
    await test('Selected Gym A receives banner; unselected Gym B cannot access it', async () => {
      // Gym A query
      const resA = await request('GET', '/api/owner/social-media/banners', null, {
        Authorization: `Bearer ${gymAOwnerToken}`
      });
      assert.strictEqual(resA.status, 200);
      assert.strictEqual(resA.body.success, true);
      const gymABanners = resA.body.data;
      const foundA = gymABanners.find((b) => b.id === banner1Id);
      assert.ok(foundA, 'Gym A must see assigned banner');
      assert.strictEqual(foundA.title, 'New Year 50% Off Special');
      assert.strictEqual(foundA.status, 'active');

      // Gym B query
      const resB = await request('GET', '/api/owner/social-media/banners', null, {
        Authorization: `Bearer ${gymBOwnerToken}`
      });
      assert.strictEqual(resB.status, 200);
      const gymBBanners = resB.body.data;
      const foundB = gymBBanners.find((b) => b.id === banner1Id);
      assert.strictEqual(foundB, undefined, 'Gym B must NOT see banner assigned only to Gym A');

      // Gym B direct detail attempt returns 404
      const directDetail = await request('GET', `/api/owner/social-media/banners/${banner1Id}`, null, {
        Authorization: `Bearer ${gymBOwnerToken}`
      });
      assert.strictEqual(directDetail.status, 404);
    });

    // Test 4: Super Admin uploads banner for multiple gyms (Gym A and Gym B)
    await test('Super Admin uploads banner distributed to multiple gyms simultaneously', async () => {
      const fakeImage = Buffer.from('FAKE_JPG_IMAGE_DATA');
      const mp = buildMultipartPayload(
        {
          title: 'CrossFit Summer Workshop',
          description: 'Special weekend bootcamp training',
          gymIds: JSON.stringify([gymIdA, gymIdB]),
          durationDays: 7
        },
        {
          name: 'image',
          filename: 'summer_bootcamp.jpg',
          mimetype: 'image/jpeg',
          buffer: fakeImage
        }
      );

      const res = await request('POST', '/api/admin/social-media/banners', mp.buffer, {
        Authorization: `Bearer ${superAdminToken}`,
        ...mp.headers
      });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.assignedGymsCount, 2);
      bannerMultiId = res.body.data.id;

      // Both Gym A and Gym B should see it
      const checkA = await request('GET', `/api/owner/social-media/banners/${bannerMultiId}`, null, {
        Authorization: `Bearer ${gymAOwnerToken}`
      });
      assert.strictEqual(checkA.status, 200);

      const checkB = await request('GET', `/api/owner/social-media/banners/${bannerMultiId}`, null, {
        Authorization: `Bearer ${gymBOwnerToken}`
      });
      assert.strictEqual(checkB.status, 200);
    });

    // Test 5: "All Gyms" option assigns banner to every existing gym
    await test('"All Gyms" distributes banner to every registered gym', async () => {
      const fakeImage = Buffer.from('FAKE_ALL_GYMS_BANNER');
      const mp = buildMultipartPayload(
        {
          title: 'National Fitness Month',
          gymIds: 'ALL',
          isAllGyms: 'true',
          durationDays: 7
        },
        {
          name: 'banner',
          filename: 'national_fitness.png',
          mimetype: 'image/png',
          buffer: fakeImage
        }
      );

      const res = await request('POST', '/api/admin/social-media/banners', mp.buffer, {
        Authorization: `Bearer ${superAdminToken}`,
        ...mp.headers
      });

      assert.strictEqual(res.status, 201);
      assert.ok(res.body.data.assignedGymsCount >= 3);
      assert.strictEqual(res.body.data.isAllGyms, true);
      bannerAllId = res.body.data.id;
    });

    // Test 6: Gym Admin can download active banner
    await test('Gym Admin successfully downloads an active banner', async () => {
      // In test mode, banner has a mock Cloudinary URL or data URI
      // Let's ensure banner has a data URI to test the download response stream
      await db.query(`
        UPDATE social_media_banners
        SET image_url = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
        WHERE id = $1;
      `, [banner1Id]);

      const downloadRes = await request('GET', `/api/owner/social-media/banners/${banner1Id}/download`, null, {
        Authorization: `Bearer ${gymAOwnerToken}`
      });

      assert.strictEqual(downloadRes.status, 200);
      assert.ok(downloadRes.headers['content-disposition']?.includes('attachment; filename='));
      assert.ok(downloadRes.rawBuffer.length > 0);
    });

    // Test 7: Automatic Expiration System blocks downloads
    await test('Expired banners cannot be downloaded and return 403 Forbidden', async () => {
      // Insert an already expired banner assigned to Gym A
      bannerExpiredId = `smb_expired_${Date.now()}`;
      const pastExpiry = new Date(Date.now() - 24 * 60 * 60 * 1000); // 1 day ago

      await db.query(`
        INSERT INTO social_media_banners (id, title, image_url, expires_at, status)
        VALUES ($1, 'Expired Flash Sale', 'data:image/png;base64,QUJD', $2, 'active');
      `, [bannerExpiredId, pastExpiry]);

      await db.query(`
        INSERT INTO social_media_banner_assignments (banner_id, gym_id)
        VALUES ($1, $2);
      `, [bannerExpiredId, gymIdA]);

      // 1. In list endpoint, status is computed as expired and remainingDays is 0
      const listRes = await request('GET', '/api/owner/social-media/banners', null, {
        Authorization: `Bearer ${gymAOwnerToken}`
      });
      const expiredBanner = listRes.body.data.find((b) => b.id === bannerExpiredId);
      assert.ok(expiredBanner);
      assert.strictEqual(expiredBanner.status, 'expired');
      assert.strictEqual(expiredBanner.remainingDays, 0);

      // 2. Download endpoint must REJECT download with 403
      const downloadRes = await request('GET', `/api/owner/social-media/banners/${bannerExpiredId}/download`, null, {
        Authorization: `Bearer ${gymAOwnerToken}`
      });
      assert.strictEqual(downloadRes.status, 403);
      assert.strictEqual(downloadRes.body.success, false);
      assert.ok(downloadRes.body.message?.includes('expired'));
    });

    // Test 7b: Renew Campaign Flow (Single & Multiple Renewals, Expiry Reset, No Duplicates, Gym Download)
    await test('Super Admin can renew expired campaign for 7 days, preserving asset & assignments without duplicates', async () => {
      // Ensure expired banner uses a valid data URI PNG so Gym Admin download works after renewal
      await db.query(`
        UPDATE social_media_banners
        SET image_url = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
            cloudinary_public_id = 'test_cloud_id_renew_1'
        WHERE id = $1;
      `, [bannerExpiredId]);

      const beforeCountRes = await db.query('SELECT COUNT(*)::INTEGER AS cnt FROM social_media_banners;');
      const countBefore = beforeCountRes.rows[0].cnt;

      // 1. Renew the expired campaign
      const renewRes = await request('POST', `/api/admin/social-media/banners/${bannerExpiredId}/renew`, null, {
        Authorization: `Bearer ${superAdminToken}`
      });
      assert.strictEqual(renewRes.status, 200, `Expected 200 on renew, got ${renewRes.status}: ${JSON.stringify(renewRes.body)}`);
      assert.strictEqual(renewRes.body.success, true);

      const renewed = renewRes.body.data;
      assert.strictEqual(renewed.id, bannerExpiredId, 'Must update existing campaign ID without duplication');
      assert.strictEqual(renewed.status, 'active');
      assert.strictEqual(renewed.remainingDays, 7);
      assert.strictEqual(renewed.renewalCount, 1);
      assert.ok(renewed.startedAt);
      assert.ok(renewed.lastRenewedAt);
      assert.strictEqual(renewed.cloudinaryPublicId, 'test_cloud_id_renew_1');
      assert.strictEqual(renewed.assignedGymsCount, 1);

      // Verify exact 7-day duration from startedAt to expiresAt
      const diffMs = new Date(renewed.expiresAt).getTime() - new Date(renewed.startedAt).getTime();
      const diffDays = diffMs / (24 * 60 * 60 * 1000);
      assert.ok(Math.abs(diffDays - 7) < 0.001, `Expected 7 day span, got ${diffDays}`);

      // Verify NO duplicate campaign record was created
      const afterCountRes = await db.query('SELECT COUNT(*)::INTEGER AS cnt FROM social_media_banners;');
      assert.strictEqual(afterCountRes.rows[0].cnt, countBefore, 'No duplicate campaign row should be created');

      // 2. Duplicate renewal guard: trying to renew an already-active campaign returns 409 Conflict
      const dupRenewRes = await request('POST', `/api/admin/social-media/banners/${bannerExpiredId}/renew`, null, {
        Authorization: `Bearer ${superAdminToken}`
      });
      assert.strictEqual(dupRenewRes.status, 409);

      // 3. Assigned Gym A can now download the renewed campaign again
      const dlActiveRes = await request('GET', `/api/owner/social-media/banners/${bannerExpiredId}/download`, null, {
        Authorization: `Bearer ${gymAOwnerToken}`
      });
      assert.strictEqual(dlActiveRes.status, 200);
      assert.ok(dlActiveRes.rawBuffer.length > 0);

      // Unassigned Gym B still cannot access or download it
      const dlGymB = await request('GET', `/api/owner/social-media/banners/${bannerExpiredId}/download`, null, {
        Authorization: `Bearer ${gymBOwnerToken}`
      });
      assert.strictEqual(dlGymB.status, 404);

      // 4. Gym Admin CANNOT call the Super Admin renew endpoint (403 Forbidden)
      const ownerRenewAttempt = await request('POST', `/api/admin/social-media/banners/${bannerExpiredId}/renew`, null, {
        Authorization: `Bearer ${gymAOwnerToken}`
      });
      assert.strictEqual(ownerRenewAttempt.status, 403);

      // 5. Simulate expiry again after the renewed 7-day cycle
      const secondPastExpiry = new Date(Date.now() - 2 * 60 * 60 * 1000);
      await db.query(`UPDATE social_media_banners SET expires_at = $1 WHERE id = $2;`, [secondPastExpiry, bannerExpiredId]);

      const checkAutoExpire = await request('GET', `/api/owner/social-media/banners/${bannerExpiredId}/download`, null, {
        Authorization: `Bearer ${gymAOwnerToken}`
      });
      assert.strictEqual(checkAutoExpire.status, 403, 'Renewed campaign must automatically expire again when expiresAt passes');

      // 6. Second renewal works cleanly and increments renewalCount & renewalHistory
      const secondRenewRes = await request('POST', `/api/admin/social-media/banners/${bannerExpiredId}/renew`, null, {
        Authorization: `Bearer ${superAdminToken}`
      });
      assert.strictEqual(secondRenewRes.status, 200);
      assert.strictEqual(secondRenewRes.body.data.status, 'active');
      assert.strictEqual(secondRenewRes.body.data.remainingDays, 7);
      assert.strictEqual(secondRenewRes.body.data.renewalCount, 2);
      assert.strictEqual(secondRenewRes.body.data.renewalHistory.length, 2);

      // Concurrent duplicate renewal request check on a newly expired banner:
      await db.query(`UPDATE social_media_banners SET expires_at = $1, status = 'expired' WHERE id = $2;`, [secondPastExpiry, bannerExpiredId]);
      const [c1, c2] = await Promise.all([
        request('POST', `/api/admin/social-media/banners/${bannerExpiredId}/renew`, null, { Authorization: `Bearer ${superAdminToken}` }),
        request('POST', `/api/admin/social-media/banners/${bannerExpiredId}/renew`, null, { Authorization: `Bearer ${superAdminToken}` })
      ]);
      const statuses = [c1.status, c2.status].sort();
      assert.deepStrictEqual(statuses, [200, 409], 'Concurrent duplicate renewal requests must allow exactly one 200 and reject duplicate with 409');
    });

    // Test 8: Security - Gym Admin CANNOT upload or delete banners
    await test('Gym Admin is forbidden from uploading or deleting banners', async () => {
      // Gym Admin attempts to upload banner
      const mp = buildMultipartPayload(
        { title: 'Unauthorized Banner', gymIds: gymIdA },
        { name: 'banner', filename: 'hack.png', mimetype: 'image/png', buffer: Buffer.from('x') }
      );

      const uploadRes = await request('POST', '/api/admin/social-media/banners', mp.buffer, {
        Authorization: `Bearer ${gymAOwnerToken}`,
        ...mp.headers
      });
      assert.strictEqual(uploadRes.status, 403, 'Gym Admin must be blocked from admin upload');

      // Gym Admin attempts to delete banner
      const deleteRes = await request('DELETE', `/api/admin/social-media/banners/${banner1Id}`, null, {
        Authorization: `Bearer ${gymAOwnerToken}`
      });
      assert.strictEqual(deleteRes.status, 403, 'Gym Admin must be blocked from deleting banners');
    });

    // Test 9: Super Admin can delete banner
    await test('Super Admin can delete banner and cascades assignments cleanly', async () => {
      const delRes = await request('DELETE', `/api/admin/social-media/banners/${banner1Id}`, null, {
        Authorization: `Bearer ${superAdminToken}`
      });
      assert.strictEqual(delRes.status, 200);

      // Verify banner and assignments are removed
      const checkRes = await request('GET', `/api/admin/social-media/banners/${banner1Id}`, null, {
        Authorization: `Bearer ${superAdminToken}`
      });
      assert.strictEqual(checkRes.status, 404);
    });

  } finally {
    // Clean up test data
    try {
      await db.query('DELETE FROM social_media_banners WHERE id IN ($1, $2, $3, $4)', [
        banner1Id || '',
        bannerMultiId || '',
        bannerAllId || '',
        bannerExpiredId || ''
      ]);
      await db.query('DELETE FROM gyms WHERE id IN ($1, $2, $3)', [gymIdA, gymIdB, gymIdC]);
    } catch (_cleanupErr) {}

    setCloudinaryUploaderForTest(null);
    await stopServer();
  }

  console.log('\n======================================================');
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
  process.exit(0);
}

runSocialMediaTests().catch((err) => {
  console.error('Test runner fatal error:', err);
  process.exit(1);
});
