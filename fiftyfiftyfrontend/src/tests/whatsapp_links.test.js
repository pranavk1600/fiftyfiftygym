import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildWhatsAppUrl,
  buildWhatsAppWebUrl,
  isMobileDevice,
  normalizeWhatsAppPhone,
  openWhatsAppChat,
  openWhatsAppReminder
} from '../shared/utils/whatsappReminder.js';
import { openInquiryWhatsAppChat } from '../shared/utils/whatsappInquiry.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const srcDir = path.resolve(__dirname, '..');

let totalTests = 0;
let passedTests = 0;

function test(name, fn) {
  totalTests++;
  fn();
  passedTests++;
  console.log(`  ✓ ${name}`);
}

console.log('\n======================================================');
console.log('Frontend WhatsApp Deep-Link & Desktop/Mobile Tests');
console.log('======================================================\n');

const origNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const origWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');

function setMockGlobals({ navigatorMock, windowMock }) {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: navigatorMock
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: windowMock
  });
}

function restoreGlobals() {
  if (origNavigatorDescriptor) {
    Object.defineProperty(globalThis, 'navigator', origNavigatorDescriptor);
  } else {
    delete globalThis.navigator;
  }
  if (origWindowDescriptor) {
    Object.defineProperty(globalThis, 'window', origWindowDescriptor);
  } else {
    delete globalThis.window;
  }
}

try {
  test('normalizeWhatsAppPhone rejects missing/short phones and prefixes 91 for 10 digits', () => {
    assert.equal(normalizeWhatsAppPhone(''), null);
    assert.equal(normalizeWhatsAppPhone('12345'), null);
    assert.equal(normalizeWhatsAppPhone('98765-43210'), '919876543210');
    assert.equal(normalizeWhatsAppPhone('+91 98765 43210'), '919876543210');
  });

  test('isMobileDevice detects Android, iPhone, userAgentData.mobile, and iPadOS touch Safari', () => {
    setMockGlobals({
      navigatorMock: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36' },
      windowMock: undefined
    });
    assert.equal(isMobileDevice(), true);

    setMockGlobals({
      navigatorMock: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' },
      windowMock: undefined
    });
    assert.equal(isMobileDevice(), true);

    setMockGlobals({
      navigatorMock: { userAgent: 'Mozilla/5.0', userAgentData: { mobile: true } },
      windowMock: undefined
    });
    assert.equal(isMobileDevice(), true);

    setMockGlobals({
      navigatorMock: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', platform: 'MacIntel', maxTouchPoints: 5 },
      windowMock: undefined
    });
    assert.equal(isMobileDevice(), true);

    setMockGlobals({
      navigatorMock: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0', platform: 'Win32', maxTouchPoints: 0 },
      windowMock: undefined
    });
    assert.equal(isMobileDevice(), false);
  });

  test('buildWhatsAppUrl returns wa.me on mobile and web.whatsapp.com on desktop', () => {
    const mobileUrl = buildWhatsAppUrl('9876543210', 'Hello Gym!', true);
    assert.equal(mobileUrl, 'https://wa.me/919876543210?text=Hello%20Gym!');

    const desktopUrl = buildWhatsAppUrl('9876543210', 'Hello Gym!', false);
    assert.equal(desktopUrl, 'https://web.whatsapp.com/send?phone=919876543210&text=Hello%20Gym!');

    assert.equal(buildWhatsAppWebUrl('9876543210', 'Test', true), 'https://wa.me/919876543210?text=Test');
    assert.equal(buildWhatsAppUrl('999', 'Invalid', true), null);
  });

  test('openWhatsAppChat opens web.whatsapp.com in new _blank tab and severs opener on desktop', () => {
    const openCalls = [];
    const assignCalls = [];
    const mockTab = { opener: 'parent' };
    setMockGlobals({
      navigatorMock: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32', maxTouchPoints: 0 },
      windowMock: {
        open: (...args) => {
          openCalls.push(args);
          return mockTab;
        },
        location: {
          assign: (url) => assignCalls.push(url)
        }
      }
    });

    const result = openWhatsAppChat('9876543210', 'Due reminder');
    assert.equal(result.ok, true);
    assert.equal(result.blocked, false);
    assert.equal(result.url, 'https://web.whatsapp.com/send?phone=919876543210&text=Due%20reminder');
    assert.equal(openCalls.length, 1);
    assert.deepEqual(openCalls[0], [result.url, '_blank']);
    assert.equal(mockTab.opener, null);
    assert.equal(assignCalls.length, 0);
  });

  test('openWhatsAppChat & openWhatsAppReminder & openInquiryWhatsAppChat launch wa.me in new _blank tab on mobile without replacing current tab', () => {
    const openCalls = [];
    const assignCalls = [];
    setMockGlobals({
      navigatorMock: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile' },
      windowMock: {
        open: (...args) => {
          openCalls.push(args);
          return { opener: 'parent' };
        },
        location: {
          assign: (url) => assignCalls.push(url)
        }
      }
    });

    const chatRes = openWhatsAppChat('9876543210', 'Hello member');
    assert.equal(chatRes.ok, true);
    assert.ok(chatRes.url.startsWith('https://wa.me/919876543210?text='));

    const remRes = openWhatsAppReminder({ name: 'Pranav', phone: '9876543210', balanceAmount: 500 }, 'Pranav GYM');
    assert.equal(remRes.ok, true);
    assert.ok(remRes.url.startsWith('https://wa.me/919876543210?text='));

    const inqRes = openInquiryWhatsAppChat('9876543210', 'Inquiry follow-up');
    assert.equal(inqRes.ok, true);
    assert.ok(inqRes.url.startsWith('https://wa.me/919876543210?text='));

    assert.equal(openCalls.length, 3, 'Mobile opens WhatsApp in new _blank tab');
    assert.equal(assignCalls.length, 0, 'Mobile should never replace the current tab via location.assign');
  });

  test('openWhatsAppChat rejects invalid phones without navigating', () => {
    const assignCalls = [];
    setMockGlobals({
      navigatorMock: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' },
      windowMock: {
        open: () => { throw new Error('Should not open'); },
        location: { assign: (url) => assignCalls.push(url) }
      }
    });

    const res = openWhatsAppChat('invalid', 'Hi');
    assert.equal(res.ok, false);
    assert.equal(assignCalls.length, 0);
  });

  test('No caller outside whatsappReminder.js hardcodes web.whatsapp.com/send', () => {
    const filesToCheck = [
      path.join(srcDir, 'shared', 'utils', 'whatsappInquiry.js'),
      path.join(srcDir, 'screens', 'owner', 'members', 'MemberManagementScreen.jsx'),
      path.join(srcDir, 'screens', 'owner', 'members', 'components', 'WhatsAppReminderModal.jsx')
    ];
    for (const filePath of filesToCheck) {
      const code = fs.readFileSync(filePath, 'utf8');
      assert.equal(
        code.includes('web.whatsapp.com'),
        false,
        `${path.basename(filePath)} must delegate WhatsApp URL construction to whatsappReminder.js`
      );
    }
  });
} finally {
  restoreGlobals();
}

console.log(`\nWhatsApp tests passed: ${passedTests}/${totalTests}\n`);
