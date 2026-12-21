import { BrevoClient } from '@getbrevo/brevo';
import { sanitizeEmailUrl } from '../config/frontend.config.js';
import { formatDisplayReceiptNumber } from '../utils/receiptHelper.js';

/**
 * Initializes the BrevoClient using BREVO_API_KEY from environment.
 * Returns null if the API key is not configured.
 */
export const getBrevoClient = () => {
  const apiKey = (process.env.BREVO_API_KEY || process.env.SIB_API_KEY || process.env.BREVO_KEY || '').trim();
  if (!apiKey) {
    return null;
  }
  return new BrevoClient({ apiKey });
};

let customEmailDispatcher = null;

/**
 * Allows automated test suites to mock Brevo transactional dispatches
 * without sending real emails over the network.
 */
export const setEmailDispatcherForTest = (fn) => {
  customEmailDispatcher = fn;
};

/**
 * Reusable function for sending transactional emails via Brevo.
 */
export const sendEmail = async ({
  to,
  subject,
  htmlContent,
  textContent,
  recipientName = '',
  attachments
}) => {
  if (!to || !to.trim()) {
    throw new Error('Recipient email is required.');
  }
  if (!subject || !subject.trim()) {
    throw new Error('Email subject is required.');
  }

  // Intercept if test mock is configured
  if (customEmailDispatcher) {
    return customEmailDispatcher({ to, subject, htmlContent, textContent, recipientName, attachments });
  }

  const client = getBrevoClient();
  const senderEmail = (process.env.BREVO_SENDER_EMAIL || process.env.SENDER_EMAIL || process.env.EMAIL_FROM || process.env.BREVO_EMAIL || '').trim();
  const senderName = (process.env.BREVO_SENDER_NAME || process.env.SENDER_NAME || 'LeopardxGyms').trim();

  // If credentials are unconfigured, log helpful server notice and return status
  if (!client || !senderEmail) {
    console.warn(`[Email Service Notice] Email "${subject}" to <${to}> was skipped: Brevo credentials not configured (BREVO_API_KEY / BREVO_SENDER_EMAIL).`);
    return {
      success: false,
      status: 'unconfigured',
      message: 'Brevo credentials are not configured in environment.'
    };
  }

  try {
    const payload = {
      subject: subject.trim(),
      sender: {
        name: senderName,
        email: senderEmail
      },
      to: [
        {
          email: to.trim().toLowerCase(),
          ...(recipientName ? { name: recipientName } : {})
        }
      ]
    };

    if (htmlContent) payload.htmlContent = htmlContent;
    if (textContent) payload.textContent = textContent;
    if (attachments && Array.isArray(attachments) && attachments.length > 0) {
      payload.attachment = attachments;
    }

    let response;
    try {
      response = await client.transactionalEmails.sendTransacEmail(payload);
    } catch (sendErr) {
      // If dispatch failed with attachment, retry without attachment as resilient fallback
      if (payload.attachment && payload.attachment.length > 0) {
        const attachErrMsg = sendErr?.body?.message || sendErr?.message || 'Attachment rejected';
        console.warn(`[Email Service Notice] Brevo rejected email with attachment for <${to}> (${attachErrMsg}). Retrying without attachment...`);
        const fallbackPayload = { ...payload };
        delete fallbackPayload.attachment;
        response = await client.transactionalEmails.sendTransacEmail(fallbackPayload);
      } else {
        throw sendErr;
      }
    }

    const messageId = response?.data?.messageId || response?.messageId || 'accepted';
    console.log(`[Email Service Success] Transactional email "${subject}" accepted by Brevo for <${to}> (messageId: ${messageId})`);

    return {
      success: true,
      messageId
    };
  } catch (error) {
    const errorDetails = error?.body?.message || error?.response?.body?.message || error?.message || 'Brevo transactional email dispatch failed.';
    console.error(`[Email Service Error] Brevo dispatch failed for <${to}> [${subject}]: ${errorDetails}`);
    return {
      success: false,
      error: errorDetails
    };
  }
};

/**
 * Generates branded FiftyFifty Gym HTML email for Super Admin password reset.
 */
export const renderPasswordResetHtml = ({ resetUrl, recipientName = 'Super Admin', expiryMinutes = 15 }) => {
  const safeResetUrl = sanitizeEmailUrl(resetUrl);
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Reset Your FiftyFifty Gym Admin Password</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #111827; line-height: 1.6;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #F8FAFC; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 540px; background-color: #FFFFFF; border: 1px solid #E5E7EB; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
          <!-- Header Bar -->
          <tr>
            <td style="padding: 28px 36px 20px; border-bottom: 1px solid #F1F5F9; text-align: left;">
              <span style="font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: #111827;">
                <span style="color: #FF6B00;">FIFTYFIFTY</span> GYM
              </span>
            </td>
          </tr>
          <!-- Body Content -->
          <tr>
            <td style="padding: 32px 36px;">
              <h1 style="font-size: 20px; font-weight: 700; color: #111827; margin: 0 0 16px;">
                Reset Your FiftyFifty Gym Admin Password
              </h1>
              <p style="font-size: 15px; color: #4B5563; margin: 0 0 16px;">
                Hello <strong>${recipientName}</strong>,
              </p>
              <p style="font-size: 15px; color: #4B5563; margin: 0 0 24px;">
                We received a request to reset the password for your FiftyFifty Gym Super Admin account. Click the button below to create a new password:
              </p>
              <!-- Call to Action Button -->
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin: 0 0 28px;">
                <tr>
                  <td align="center" style="border-radius: 10px; background-color: #FF6B00;">
                    <a href="${safeResetUrl}" target="_blank" style="display: inline-block; padding: 14px 28px; font-size: 15px; font-weight: 700; color: #FFFFFF; text-decoration: none; border-radius: 10px;">
                      Reset Admin Password
                    </a>
                  </td>
                </tr>
              </table>
              <div style="background-color: #FFF7ED; border-left: 4px solid #FF6B00; padding: 12px 16px; border-radius: 6px; margin: 0 0 24px;">
                <p style="font-size: 13px; color: #9A3412; margin: 0; font-weight: 600;">
                  ⚠️ This reset link will expire in ${expiryMinutes} minutes and can only be used once.
                </p>
              </div>
              <p style="font-size: 13px; color: #6B7280; margin: 0 0 12px; word-break: break-all;">
                If the button above does not work, copy and paste this link into your browser:<br>
                <a href="${safeResetUrl}" style="color: #FF6B00; text-decoration: underline;">${safeResetUrl}</a>
              </p>
              <hr style="border: 0; border-top: 1px solid #E5E7EB; margin: 28px 0 20px;">
              <p style="font-size: 13px; color: #9CA3AF; margin: 0;">
                If you did not request this password reset, please ignore this email. Your existing password will remain secure and unchanged.
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background-color: #F8FAFC; padding: 18px 36px; text-align: center; border-top: 1px solid #F1F5F9;">
              <p style="font-size: 12px; color: #9CA3AF; margin: 0;">
                © 2026 FiftyFifty Gym Management Software • Secure Admin Portal
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

/**
 * Generates plain-text fallback for password reset.
 */
export const renderPasswordResetText = ({ resetUrl, recipientName = 'Super Admin', expiryMinutes = 15 }) => {
  const safeResetUrl = sanitizeEmailUrl(resetUrl);
  return `FIFTYFIFTY GYM — RESET YOUR ADMIN PASSWORD

Hello ${recipientName},

We received a request to reset your FiftyFifty Gym Super Admin account password.

Please visit the link below to set a new password:
${safeResetUrl}

Notice: This password reset link will expire in ${expiryMinutes} minutes and can only be used once.

If you did not request this reset, please ignore this email. Your password remains unchanged.

© 2026 FiftyFifty Gym Management Software`;
};

/**
 * Convenience helper to send the password reset email.
 */
export const sendPasswordResetEmail = async ({ to, resetUrl, recipientName = 'Super Admin' }) => {
  const subject = 'Reset Your FiftyFifty Gym Admin Password';
  const htmlContent = renderPasswordResetHtml({ resetUrl, recipientName, expiryMinutes: 15 });
  const textContent = renderPasswordResetText({ resetUrl, recipientName, expiryMinutes: 15 });

  return sendEmail({
    to,
    subject,
    htmlContent,
    textContent,
    recipientName
  });
};

/**
 * Generates branded FiftyFifty Gym HTML email for Gym Owner password reset.
 * Prominently features the specific gym name alongside FiftyFifty Gym branding.
 */
export const renderGymOwnerPasswordResetHtml = ({
  resetUrl,
  recipientName = 'Gym Owner',
  gymName = 'FiftyFifty Gym',
  expiryMinutes = 15
}) => {
  const safeResetUrl = sanitizeEmailUrl(resetUrl);
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Reset Your Password — ${gymName} Owner Portal</title>
</head>
<body style="margin: 0; padding: 0; background-color: #0F172A; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #F8FAFC; line-height: 1.6;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #0B0F19; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 560px; background-color: #111827; border: 1px solid #1F2937; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.5);">
          <!-- Header Bar -->
          <tr>
            <td style="padding: 28px 36px 20px; border-bottom: 1px solid #1F2937; text-align: left; background: #161F30;">
              <span style="font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: #FFFFFF;">
                <span style="color: #FF6B00;">FIFTYFIFTY</span> GYM
              </span>
            </td>
          </tr>
          <!-- Body Content -->
          <tr>
            <td style="padding: 32px 36px;">
              <div style="display: inline-block; padding: 4px 10px; background-color: rgba(255, 107, 0, 0.15); border: 1px solid rgba(255, 107, 0, 0.3); border-radius: 6px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #FF6B00; margin-bottom: 12px;">
                ${gymName} • Owner Portal
              </div>
              <h1 style="font-size: 22px; font-weight: 700; color: #FFFFFF; margin: 0 0 16px;">
                Reset Your Gym Owner Password
              </h1>
              <p style="font-size: 15px; color: #94A3B8; margin: 0 0 16px;">
                Hello <strong style="color: #F8FAFC;">${recipientName}</strong>,
              </p>
              <p style="font-size: 15px; color: #94A3B8; margin: 0 0 24px;">
                We received a request to reset the password for your Gym Owner account for <strong style="color: #FF6B00;">${gymName}</strong>. Click the button below to choose a new password:
              </p>
              <!-- Call to Action Button -->
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin: 0 0 28px;">
                <tr>
                  <td align="center" style="border-radius: 10px; background-color: #FF6B00;">
                    <a href="${safeResetUrl}" target="_blank" style="display: inline-block; padding: 14px 28px; font-size: 15px; font-weight: 700; color: #FFFFFF; text-decoration: none; border-radius: 10px;">
                      Reset Gym Owner Password
                    </a>
                  </td>
                </tr>
              </table>
              <div style="background-color: rgba(255, 107, 0, 0.1); border-left: 4px solid #FF6B00; padding: 12px 16px; border-radius: 6px; margin: 0 0 24px;">
                <p style="font-size: 13px; color: #FED7AA; margin: 0; font-weight: 600;">
                  ⚠️ This reset link will expire in ${expiryMinutes} minutes and can only be used once.
                </p>
              </div>
              <p style="font-size: 13px; color: #64748B; margin: 0 0 12px; word-break: break-all;">
                If the button above does not work, copy and paste this link into your browser:<br>
                <a href="${safeResetUrl}" style="color: #FF6B00; text-decoration: underline;">${safeResetUrl}</a>
              </p>
              <hr style="border: 0; border-top: 1px solid #1F2937; margin: 28px 0 20px;">
              <p style="font-size: 13px; color: #64748B; margin: 0;">
                If you did not request this password reset, please ignore this email. Your existing password will remain secure and unchanged.
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background-color: #0F172A; padding: 18px 36px; text-align: center; border-top: 1px solid #1F2937;">
              <p style="font-size: 12px; color: #64748B; margin: 0;">
                © 2026 FiftyFifty Gym Management Software • ${gymName} Owner Portal
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

/**
 * Generates plain-text fallback for Gym Owner password reset.
 */
export const renderGymOwnerPasswordResetText = ({
  resetUrl,
  recipientName = 'Gym Owner',
  gymName = 'FiftyFifty Gym',
  expiryMinutes = 15
}) => {
  const safeResetUrl = sanitizeEmailUrl(resetUrl);
  return `FIFTYFIFTY GYM — RESET YOUR GYM OWNER PASSWORD (${gymName})

Hello ${recipientName},

We received a request to reset the password for your Gym Owner account for ${gymName}.

Please visit the link below to set a new password:
${safeResetUrl}

Notice: This password reset link will expire in ${expiryMinutes} minutes and can only be used once.

If you did not request this reset, please ignore this email. Your password remains unchanged.

© 2026 FiftyFifty Gym Management Software • ${gymName}`;
};

/**
 * Convenience helper to send the gym owner password reset email.
 */
export const sendGymOwnerPasswordResetEmail = async ({
  to,
  resetUrl,
  gymName = 'FiftyFifty Gym',
  recipientName = 'Gym Owner',
  expiryMinutes = 15
}) => {
  const subject = `Reset Your Password — ${gymName} Owner Portal`;
  const htmlContent = renderGymOwnerPasswordResetHtml({ resetUrl, recipientName, gymName, expiryMinutes });
  const textContent = renderGymOwnerPasswordResetText({ resetUrl, recipientName, gymName, expiryMinutes });

  return sendEmail({
    to,
    subject,
    htmlContent,
    textContent,
    recipientName
  });
};

/**
 * Generates branded FiftyFifty Gym HTML email for Gym Owner invitation.
 * Uses secure, single-use, expiring invitation link for password setup.
 * Never sends plaintext or temporary passwords through email.
 */
export const renderGymOwnerInvitationHtml = ({
  gymName,
  ownerName = 'Gym Owner',
  loginUrl,
  ownerEmail,
  activationUrl,
  expiryHours = 48
}) => {
  const safeLoginUrl = sanitizeEmailUrl(loginUrl);
  const safeActivationUrl = sanitizeEmailUrl(activationUrl);
  const ctaUrl = safeActivationUrl || safeLoginUrl;
  const ctaText = safeActivationUrl ? 'Set Password & Activate Portal' : 'Sign In to Gym Portal';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Welcome to FiftyFifty Gym — Your Owner Portal Access</title>
</head>
<body style="margin: 0; padding: 0; background-color: #0F172A; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #F8FAFC; line-height: 1.6;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #0B0F19; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 580px; background-color: #111827; border: 1px solid #1F2937; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.5);">
          <!-- Header Bar -->
          <tr>
            <td style="padding: 28px 36px 20px; border-bottom: 1px solid #1F2937; text-align: left; background: #161F30;">
              <span style="font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: #FFFFFF;">
                <span style="color: #FF6B00;">FIFTYFIFTY</span> GYM
              </span>
            </td>
          </tr>
          <!-- Body Content -->
          <tr>
            <td style="padding: 32px 36px;">
              <h1 style="font-size: 22px; font-weight: 700; color: #FFFFFF; margin: 0 0 16px;">
                Welcome to FiftyFifty Gym! 🏋️
              </h1>
              <p style="font-size: 15px; color: #94A3B8; margin: 0 0 16px;">
                Hello <strong style="color: #F8FAFC;">${ownerName}</strong>,
              </p>
              <p style="font-size: 15px; color: #94A3B8; margin: 0 0 24px;">
                Congratulations! Your gym <strong style="color: #FF6B00;">${gymName}</strong> has been successfully registered on the FiftyFifty Gym Management Platform. Your dedicated gym portal is ready.
              </p>

              <!-- Portal Details Box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #1E293B; border: 1px solid #334155; border-radius: 12px; margin: 0 0 24px; padding: 20px;">
                <tr>
                  <td>
                    <p style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #94A3B8; margin: 0 0 12px;">
                      Your Portal Access Details
                    </p>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="6" border="0" style="font-size: 14px;">
                      <tr>
                        <td style="color: #94A3B8; width: 140px; font-weight: 500;">Gym Name:</td>
                        <td style="color: #FFFFFF; font-weight: 600;">${gymName}</td>
                      </tr>
                      <tr>
                        <td style="color: #94A3B8; font-weight: 500;">Owner Email:</td>
                        <td style="color: #FFFFFF; font-weight: 600;">${ownerEmail}</td>
                      </tr>
                      <tr>
                        <td style="color: #94A3B8; font-weight: 500;">Gym Login URL:</td>
                        <td><a href="${safeLoginUrl}" style="color: #FF6B00; font-weight: 600; text-decoration: none;">${safeLoginUrl}</a></td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Call to Action Button -->
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin: 0 0 24px;">
                <tr>
                  <td align="center" style="border-radius: 10px; background-color: #FF6B00;">
                    <a href="${ctaUrl}" target="_blank" style="display: inline-block; padding: 14px 28px; font-size: 15px; font-weight: 700; color: #FFFFFF; text-decoration: none; border-radius: 10px;">
                      ${ctaText}
                    </a>
                  </td>
                </tr>
              </table>

              ${safeActivationUrl ? `
              <div style="background-color: rgba(255, 107, 0, 0.1); border-left: 4px solid #FF6B00; padding: 12px 16px; border-radius: 6px; margin: 0 0 24px;">
                <p style="font-size: 13px; color: #FED7AA; margin: 0; font-weight: 600;">
                  🔒 Security Notice: This single-use setup link will expire in ${expiryHours} hours. For security, please set your password immediately.
                </p>
              </div>
              <p style="font-size: 13px; color: #64748B; margin: 0 0 12px; word-break: break-all;">
                If the button above does not work, copy and paste this link into your browser:<br>
                <a href="${safeActivationUrl}" style="color: #FF6B00; text-decoration: underline;">${safeActivationUrl}</a>
              </p>
              ` : `
              <div style="background-color: rgba(255, 107, 0, 0.1); border-left: 4px solid #FF6B00; padding: 12px 16px; border-radius: 6px; margin: 0 0 24px;">
                <p style="font-size: 13px; color: #FED7AA; margin: 0; font-weight: 600;">
                  🔒 Sign in using your registered credentials at your Gym Login URL.
                </p>
              </div>
              `}

              <p style="font-size: 13px; color: #64748B; margin: 0 0 12px;">
                If you encounter any issues accessing your dashboard, please reply directly to this email or reach out to our platform support.
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background-color: #0F172A; padding: 18px 36px; text-align: center; border-top: 1px solid #1F2937;">
              <p style="font-size: 12px; color: #64748B; margin: 0;">
                © 2026 FiftyFifty Gym Management Software • Secure Multi-Gym Platform
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

/**
 * Generates plain-text fallback for Gym Owner invitation.
 */
export const renderGymOwnerInvitationText = ({
  gymName,
  ownerName = 'Gym Owner',
  loginUrl,
  ownerEmail,
  activationUrl,
  expiryHours = 48
}) => {
  const safeLoginUrl = sanitizeEmailUrl(loginUrl);
  const safeActivationUrl = sanitizeEmailUrl(activationUrl);
  return `FIFTYFIFTY GYM — WELCOME GYM OWNER

Hello ${ownerName},

Congratulations! Your gym "${gymName}" has been successfully registered on the FiftyFifty Gym Management Platform.

YOUR PORTAL ACCESS DETAILS:
- Gym Name: ${gymName}
- Gym Login URL: ${safeLoginUrl}
- Owner Email: ${ownerEmail}
${safeActivationUrl ? `- Secure Set Password Link (Expires in ${expiryHours}h): ${safeActivationUrl}` : ''}

SECURITY NOTICE:
Please use the secure activation link above to set your personal password. This single-use link expires in ${expiryHours} hours.

If you have any questions, please contact your platform administrator.

© 2026 FiftyFifty Gym Management Software`;
};

/**
 * Convenience helper to send the gym owner invitation email.
 */
export const sendGymOwnerInvitationEmail = async ({
  to,
  gymName,
  ownerName = 'Gym Owner',
  loginUrl,
  ownerEmail,
  activationUrl,
  expiryHours = 48
}) => {
  const subject = `Welcome to FiftyFifty Gym — Owner Portal Access for ${gymName}`;
  const htmlContent = renderGymOwnerInvitationHtml({
    gymName,
    ownerName,
    loginUrl,
    ownerEmail,
    activationUrl,
    expiryHours
  });
  const textContent = renderGymOwnerInvitationText({
    gymName,
    ownerName,
    loginUrl,
    ownerEmail,
    activationUrl,
    expiryHours
  });

  return sendEmail({
    to,
    subject,
    htmlContent,
    textContent,
    recipientName: ownerName
  });
};

/**
 * Generates responsive branded HTML email for Gym Member invitation and account activation.
 * Exactly matches the WhatsApp registration welcome message structure and details.
 */
export const renderMemberInvitationHtml = ({
  gymName = 'FiftyFifty Gym',
  gymLogoUrl,
  memberName = 'Member',
  idNo = 'N/A',
  planName = 'Standard Plan',
  durationMonths = 1,
  startDate,
  joinDate,
  expiryDate,
  totalAmount = 0,
  paidAmount = 0,
  balanceAmount = 0,
  loginUrl,
  activationUrl,
  expiryDays = 7
}) => {
  const safeLoginUrl = sanitizeEmailUrl(loginUrl);
  const safeActivationUrl = sanitizeEmailUrl(activationUrl);
  const brandOrange = '#FF6B00';
  const effectiveStartDate = startDate || joinDate || 'N/A';

  const logoHtml = gymLogoUrl
    ? `<img src="${gymLogoUrl}" alt="${gymName}" style="max-height: 48px; max-width: 180px; object-fit: contain; margin-bottom: 12px; display: block;" />`
    : `<div style="font-size: 22px; font-weight: 800; color: #FFFFFF; letter-spacing: -0.02em; margin-bottom: 12px;"><span style="color: #FF6B00;">${gymName.toUpperCase()}</span></div>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Welcome to ${gymName} – Your Member Portal Access</title>
</head>
<body style="margin: 0; padding: 0; background-color: #080B12; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #F8FAFC;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #080B12; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 580px; background-color: #111827; border-radius: 16px; border: 1px solid rgba(255, 255, 255, 0.08); overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.5);">
          <!-- Top Accent Bar -->
          <tr>
            <td height="4" style="background: linear-gradient(90deg, #FF6B00 0%, #FF8533 100%);"></td>
          </tr>

          <!-- Header -->
          <tr>
            <td style="padding: 36px 36px 20px; text-align: left;">
              ${logoHtml}
              <div style="display: inline-block; background: rgba(255, 107, 0, 0.12); color: ${brandOrange}; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; padding: 4px 10px; border-radius: 20px; margin-bottom: 14px;">
                MEMBER REGISTRATION &amp; PORTAL ACCESS
              </div>
              <h1 style="margin: 0 0 10px; font-size: 22px; font-weight: 700; color: #FFFFFF; line-height: 1.3;">
                🏋️‍♂️ Welcome to ${gymName}, ${memberName}!
              </h1>
              <p style="margin: 0; font-size: 14px; color: #94A3B8; line-height: 1.6;">
                Your gym membership has been successfully registered! Below are your membership and billing details:
              </p>
            </td>
          </tr>

          <!-- Membership Details Summary Box -->
          <tr>
            <td style="padding: 10px 36px 16px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #1A2234; border: 1px solid rgba(255, 255, 255, 0.06); border-radius: 12px; padding: 18px 20px;">
                <tr>
                  <td colspan="2" style="padding-bottom: 12px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: ${brandOrange}; border-bottom: 1px solid rgba(255, 255, 255, 0.06);">
                    📋 MEMBERSHIP SUMMARY
                  </td>
                </tr>
                <tr>
                  <td style="padding-top: 12px; padding-bottom: 8px; font-size: 13px; color: #94A3B8;">Member ID / Receipt #:</td>
                  <td align="right" style="padding-top: 12px; padding-bottom: 8px; font-size: 13px; font-weight: 700; color: #FFFFFF;">${idNo}</td>
                </tr>
                <tr>
                  <td style="padding-bottom: 8px; font-size: 13px; color: #94A3B8;">Plan:</td>
                  <td align="right" style="padding-bottom: 8px; font-size: 13px; font-weight: 600; color: ${brandOrange};">${planName}</td>
                </tr>
                <tr>
                  <td style="padding-bottom: 8px; font-size: 13px; color: #94A3B8;">Duration:</td>
                  <td align="right" style="padding-bottom: 8px; font-size: 13px; font-weight: 500; color: #E2E8F0;">${durationMonths} Month(s)</td>
                </tr>
                <tr>
                  <td style="padding-bottom: 8px; font-size: 13px; color: #94A3B8;">Start Date:</td>
                  <td align="right" style="padding-bottom: 8px; font-size: 13px; font-weight: 500; color: #E2E8F0;">${effectiveStartDate}</td>
                </tr>
                <tr>
                  <td style="font-size: 13px; color: #94A3B8;">Expiry Date:</td>
                  <td align="right" style="font-size: 13px; font-weight: 600; color: #F59E0B;">${expiryDate || 'N/A'}</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Payment Details Summary Box -->
          <tr>
            <td style="padding: 0 36px 24px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #1A2234; border: 1px solid rgba(255, 255, 255, 0.06); border-radius: 12px; padding: 18px 20px;">
                <tr>
                  <td colspan="2" style="padding-bottom: 12px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: ${brandOrange}; border-bottom: 1px solid rgba(255, 255, 255, 0.06);">
                    💰 PAYMENT DETAILS
                  </td>
                </tr>
                <tr>
                  <td style="padding-top: 12px; padding-bottom: 8px; font-size: 13px; color: #94A3B8;">Total Fee:</td>
                  <td align="right" style="padding-top: 12px; padding-bottom: 8px; font-size: 13px; font-weight: 600; color: #FFFFFF;">₹${totalAmount}</td>
                </tr>
                <tr>
                  <td style="padding-bottom: 8px; font-size: 13px; color: #94A3B8;">Amount Paid:</td>
                  <td align="right" style="padding-bottom: 8px; font-size: 13px; font-weight: 700; color: #10B981;">₹${paidAmount}</td>
                </tr>
                <tr>
                  <td style="font-size: 13px; color: #94A3B8;">Balance Due:</td>
                  <td align="right" style="font-size: 13px; font-weight: 700; color: ${Number(balanceAmount) > 0 ? '#EF4444' : '#10B981'};">₹${balanceAmount}</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Call to Action Button: Activate Account -->
          ${activationUrl ? `
          <tr>
            <td style="padding: 0 36px 28px; text-align: center;">
              <a href="${safeActivationUrl}" target="_blank" style="display: inline-block; background-color: #FF6B00; color: #FFFFFF; font-size: 15px; font-weight: 700; text-decoration: none; padding: 14px 32px; border-radius: 10px; box-shadow: 0 4px 14px rgba(255, 107, 0, 0.35);">
                Activate Account &amp; Set Password &rarr;
              </a>
              <div style="font-size: 12px; color: #64748B; margin-top: 10px;">
                This secure activation link will expire in ${expiryDays} days.
              </div>
            </td>
          </tr>
          ` : ''}

          <!-- Member Login Link -->
          ${loginUrl ? `
          <tr>
            <td style="padding: 0 36px 28px;">
              <div style="background-color: rgba(255, 255, 255, 0.02); border-left: 3px solid #FF6B00; padding: 14px 16px; border-radius: 0 8px 8px 0;">
                <div style="font-size: 13px; font-weight: 600; color: #E2E8F0; margin-bottom: 4px;">
                  📲 Member Login Portal:
                </div>
                <div style="font-size: 12px; font-family: monospace; color: #94A3B8; word-break: break-all;">
                  <a href="${safeLoginUrl}" style="color: #FF8533; text-decoration: underline;">${safeLoginUrl}</a>
                </div>
                <div style="font-size: 12px; color: #94A3B8; margin-top: 8px; line-height: 1.5;">
                  Once your password is set, bookmark this page for easy one-click sign in on your mobile or desktop browser.
                </div>
              </div>
            </td>
          </tr>
          ` : ''}

          <!-- Warm Closing -->
          <tr>
            <td style="padding: 0 36px 30px; text-align: center;">
              <p style="margin: 0; font-size: 14px; font-weight: 600; color: #E2E8F0;">
                Thank you for choosing <span style="color: #FF6B00;">${gymName}</span>! Stay fit and healthy! 💪🔥
              </p>
            </td>
          </tr>

          <!-- Security Notice & Footer -->
          <tr>
            <td style="background-color: #0D1322; padding: 20px 36px; border-top: 1px solid rgba(255, 255, 255, 0.04); font-size: 11px; color: #64748B; text-align: center; line-height: 1.6;">
              <p style="margin: 0 0 6px;">
                <strong>Security Protection:</strong> FiftyFifty Gym never sends plain-text passwords via email. You will create your own password via the secure single-use link above.
              </p>
              <p style="margin: 0;">
                &copy; 2026 FiftyFifty Gym &bull; Automated Member Invitation
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

/**
 * Generates plain-text fallback email for Gym Member invitation.
 * Exactly matches the WhatsApp registration welcome message text.
 */
export const renderMemberInvitationText = ({
  gymName = 'LeopardxGyms',
  memberName = 'Member',
  idNo = 'N/A',
  planName = 'Standard Plan',
  durationMonths = 1,
  startDate,
  joinDate,
  expiryDate,
  totalAmount = 0,
  paidAmount = 0,
  balanceAmount = 0,
  loginUrl,
  activationUrl,
  expiryDays = 7
}) => {
  const safeLoginUrl = sanitizeEmailUrl(loginUrl);
  const safeActivationUrl = sanitizeEmailUrl(activationUrl);
  const effectiveStartDate = startDate || joinDate || 'N/A';

  let text = `WELCOME TO ${gymName.toUpperCase()} — YOUR MEMBER PORTAL ACCESS

Hello ${memberName},
Your gym membership has been successfully registered! Below are your membership and billing details:

📋 MEMBERSHIP SUMMARY:
• Member ID / Receipt #: ${idNo}
• Plan: ${planName}
• Duration: ${durationMonths} Month(s)
• Start Date: ${effectiveStartDate}
• Expiry Date: ${expiryDate || 'N/A'}

💰 PAYMENT DETAILS:
• Total Fee: ₹${totalAmount}
• Amount Paid: ₹${paidAmount}
• Balance Due: ₹${balanceAmount}`;

  if (activationUrl) {
    text += `

🔑 ACTIVATE YOUR ACCOUNT & SET YOUR PASSWORD:
Click the link below to set your password and access your member portal (valid for ${expiryDays} days):
${safeActivationUrl}`;
  }

  if (loginUrl) {
    text += `

📲 Member Login Portal:
${safeLoginUrl}

Once your password is set, bookmark this page for easy sign-in on your device.`;
  }

  text += `

Thank you for choosing ${gymName}! Stay fit and healthy! 💪🔥

© ${new Date().getFullYear()} ${gymName} Management Software`;

  return text;
};

/**
 * Convenience helper to send the member invitation email.
 * Optionally attaches the generated PDF Membership Receipt.
 */
export const sendMemberInvitationEmail = async ({
  to,
  gymName = 'LeopardxGyms',
  gymLogoUrl,
  memberName = 'Member',
  idNo,
  planName,
  durationMonths = 1,
  startDate,
  joinDate,
  expiryDate,
  totalAmount = 0,
  paidAmount = 0,
  balanceAmount = 0,
  loginUrl,
  activationUrl,
  expiryDays = 7,
  receiptPdfBuffer,
  receiptNumber
}) => {
  if (!to || !String(to).trim()) {
    return {
      success: false,
      status: 'skipped',
      message: 'No recipient email address provided.'
    };
  }

  const displayReceiptNo = formatDisplayReceiptNumber(receiptNumber);
  const resolvedGymName = gymName || 'LeopardxGyms';
  const subject = `Welcome to ${resolvedGymName} – Your Member Portal Access`;
  const resolvedId = idNo || displayReceiptNo || 'N/A';
  const resolvedStartDate = startDate || joinDate;

  const htmlContent = renderMemberInvitationHtml({
    gymName: resolvedGymName,
    gymLogoUrl,
    memberName,
    idNo: resolvedId,
    planName,
    durationMonths,
    startDate: resolvedStartDate,
    expiryDate,
    totalAmount,
    paidAmount,
    balanceAmount,
    loginUrl,
    activationUrl,
    expiryDays
  });
  const textContent = renderMemberInvitationText({
    gymName: resolvedGymName,
    memberName,
    idNo: resolvedId,
    planName,
    durationMonths,
    startDate: resolvedStartDate,
    expiryDate,
    totalAmount,
    paidAmount,
    balanceAmount,
    loginUrl,
    activationUrl,
    expiryDays
  });

  const attachments = receiptPdfBuffer && Buffer.isBuffer(receiptPdfBuffer) && receiptPdfBuffer.length > 0 && displayReceiptNo ? [
    {
      name: `${String(displayReceiptNo).replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`,
      content: receiptPdfBuffer.toString('base64')
    }
  ] : undefined;

  return sendEmail({
    to: String(to).trim().toLowerCase(),
    subject,
    htmlContent,
    textContent,
    recipientName: memberName,
    attachments
  });
};

/**
 * Sends or resends a standalone membership receipt email with PDF attachment.
 */
export const sendMemberReceiptEmail = async ({
  to,
  gymName,
  gymLogoUrl,
  memberName,
  planName,
  receiptNumber,
  amount,
  paymentStatus,
  joinDate,
  expiryDate,
  pdfBuffer
}) => {
  const isPaid = (paymentStatus || '').toUpperCase() === 'PAID';
  const displayReceiptNo = formatDisplayReceiptNumber(receiptNumber) || 'RECEIPT';
  const subject = `${isPaid ? 'Payment Receipt' : 'Membership Acknowledgement'} ${displayReceiptNo} – ${gymName}`;

  const brandOrange = '#FF6B00';
  const logoHtml = gymLogoUrl
    ? `<img src="${gymLogoUrl}" alt="${gymName}" style="max-height: 48px; max-width: 180px; object-fit: contain; margin-bottom: 12px; display: block;" />`
    : `<div style="font-size: 22px; font-weight: 800; color: #FFFFFF; letter-spacing: -0.02em; margin-bottom: 12px;">${gymName}</div>`;

  const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${subject}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #080B12; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #F8FAFC;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #080B12; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 580px; background-color: #111827; border-radius: 16px; border: 1px solid rgba(255, 255, 255, 0.08); overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.5);">
          <tr>
            <td height="4" style="background: linear-gradient(90deg, #FF6B00 0%, #FF8533 100%);"></td>
          </tr>
          <tr>
            <td style="padding: 36px 36px 20px;">
              ${logoHtml}
              <div style="display: inline-block; background: rgba(255, 107, 0, 0.12); color: ${brandOrange}; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; padding: 4px 10px; border-radius: 20px; margin-bottom: 14px;">
                ${isPaid ? 'PAYMENT RECEIPT' : 'REGISTRATION ACKNOWLEDGEMENT'}
              </div>
              <h1 style="margin: 0 0 10px; font-size: 22px; font-weight: 700; color: #FFFFFF; line-height: 1.3;">
                Hello ${memberName},
              </h1>
              <p style="margin: 0; font-size: 14px; color: #94A3B8; line-height: 1.6;">
                Please find attached your official membership PDF document for <strong>${gymName}</strong>.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 0 36px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: rgba(255, 255, 255, 0.03); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 10px; padding: 18px;">
                <tr>
                  <td style="padding-bottom: 8px; font-size: 13px; color: #94A3B8;">Receipt Number:</td>
                  <td style="padding-bottom: 8px; font-size: 13px; font-weight: 600; color: #FF8533; text-align: right;">${displayReceiptNo}</td>
                </tr>
                <tr>
                  <td style="padding-bottom: 8px; font-size: 13px; color: #94A3B8;">Membership Plan:</td>
                  <td style="padding-bottom: 8px; font-size: 13px; font-weight: 600; color: #FFFFFF; text-align: right;">${planName}</td>
                </tr>
                <tr>
                  <td style="padding-bottom: 8px; font-size: 13px; color: #94A3B8;">Status:</td>
                  <td style="padding-bottom: 8px; font-size: 13px; font-weight: 600; color: ${isPaid ? '#10B981' : '#F59E0B'}; text-align: right;">${isPaid ? 'PAID' : 'PAYMENT PENDING'}</td>
                </tr>
                <tr>
                  <td style="font-size: 13px; color: #94A3B8;">Amount:</td>
                  <td style="font-size: 15px; font-weight: 700; color: #FFFFFF; text-align: right;">Rs. ${parseFloat(amount || 0).toFixed(2)}</td>
                </tr>
              </table>
              <div style="margin-top: 16px; padding: 12px 14px; background: rgba(255, 107, 0, 0.08); border-radius: 8px; font-size: 12px; color: #FF8533;">
                📎 <strong>Attachment Included:</strong> Your official PDF receipt (<code>${displayReceiptNo}.pdf</code>) is attached to this email.
              </div>
            </td>
          </tr>
          <tr>
            <td style="background-color: #0D1322; padding: 18px 36px; border-top: 1px solid rgba(255, 255, 255, 0.04); font-size: 11px; color: #64748B; text-align: center;">
              &copy; 2026 ${gymName} &bull; Powered by FiftyFifty Gym Software
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textContent = `MEMBERSHIP RECEIPT — ${gymName.toUpperCase()}
Hello ${memberName},

Please find your official membership document attached.

Receipt Number: ${displayReceiptNo}
Membership Plan: ${planName}
Amount: Rs. ${parseFloat(amount || 0).toFixed(2)}
Status: ${paymentStatus}
Joining Date: ${joinDate || 'N/A'}
Expiry Date: ${expiryDate || 'N/A'}

Attachment: ${displayReceiptNo}.pdf

© 2026 ${gymName} • FiftyFifty Gym Management Software`;

  const attachments = pdfBuffer && receiptNumber ? [
    {
      name: `${displayReceiptNo}.pdf`,
      content: pdfBuffer.toString('base64')
    }
  ] : undefined;

  return sendEmail({
    to,
    subject,
    htmlContent,
    textContent,
    recipientName: memberName,
    attachments
  });
};

/**
 * Renders HTML email for an existing member's plan renewal / new plan assignment.
 */
export const renderMemberRenewalHtml = ({
  gymName = 'LeopardxGyms',
  gymLogoUrl,
  memberName = 'Member',
  idNo,
  planName,
  durationMonths = 1,
  startDate,
  expiryDate,
  totalAmount = 0,
  paidAmount = 0,
  balanceAmount = 0,
  loginUrl,
  receiptNumber
}) => {
  const safeLoginUrl = sanitizeEmailUrl(loginUrl);
  const displayReceiptNo = formatDisplayReceiptNumber(receiptNumber);
  const brandOrange = '#FF6B00';
  const logoHtml = gymLogoUrl
    ? `<img src="${gymLogoUrl}" alt="${gymName}" style="max-height: 48px; max-width: 180px; object-fit: contain; margin-bottom: 12px; display: block;" />`
    : `<div style="font-size: 22px; font-weight: 800; color: #FFFFFF; letter-spacing: -0.02em; margin-bottom: 12px;">${gymName}</div>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Membership Renewed – ${gymName}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #080B12; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #F8FAFC;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #080B12; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 580px; background-color: #111827; border-radius: 16px; border: 1px solid rgba(255, 255, 255, 0.08); overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.5);">
          <tr><td height="4" style="background: linear-gradient(90deg, #FF6B00 0%, #FF8533 100%);"></td></tr>
          <tr>
            <td style="padding: 36px 36px 20px;">
              ${logoHtml}
              <div style="display: inline-block; background: rgba(16, 185, 129, 0.14); color: #10B981; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; padding: 4px 10px; border-radius: 20px; margin-bottom: 14px;">
                MEMBERSHIP RENEWED
              </div>
              <h1 style="margin: 0 0 10px; font-size: 22px; font-weight: 700; color: #FFFFFF; line-height: 1.3;">
                Welcome back, ${memberName}! 💪
              </h1>
              <p style="margin: 0; font-size: 14px; color: #94A3B8; line-height: 1.6;">
                Your new membership plan at <strong>${gymName}</strong> is now active. Below is your updated membership summary.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 0 36px 24px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: rgba(255, 255, 255, 0.03); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 10px; padding: 18px;">
                <tr>
                  <td style="padding-bottom: 8px; font-size: 13px; color: #94A3B8;">Member ID:</td>
                  <td style="padding-bottom: 8px; font-size: 13px; font-weight: 600; color: #FFFFFF; text-align: right;">#${idNo || 'N/A'}</td>
                </tr>
                ${displayReceiptNo ? `<tr>
                  <td style="padding-bottom: 8px; font-size: 13px; color: #94A3B8;">Receipt Number:</td>
                  <td style="padding-bottom: 8px; font-size: 13px; font-weight: 600; color: #FF8533; text-align: right;">${displayReceiptNo}</td>
                </tr>` : ''}
                <tr>
                  <td style="padding-bottom: 8px; font-size: 13px; color: #94A3B8;">New Plan:</td>
                  <td style="padding-bottom: 8px; font-size: 13px; font-weight: 600; color: ${brandOrange}; text-align: right;">${planName} (${durationMonths} Month${durationMonths > 1 ? 's' : ''})</td>
                </tr>
                <tr>
                  <td style="padding-bottom: 8px; font-size: 13px; color: #94A3B8;">Validity Period:</td>
                  <td style="padding-bottom: 8px; font-size: 13px; font-weight: 600; color: #FFFFFF; text-align: right;">${startDate || '—'} → ${expiryDate || '—'}</td>
                </tr>
                <tr>
                  <td style="padding-bottom: 8px; font-size: 13px; color: #94A3B8;">Total Fee:</td>
                  <td style="padding-bottom: 8px; font-size: 13px; font-weight: 600; color: #FFFFFF; text-align: right;">Rs. ${parseFloat(totalAmount || 0).toFixed(2)}</td>
                </tr>
                <tr>
                  <td style="padding-bottom: 8px; font-size: 13px; color: #94A3B8;">Amount Paid:</td>
                  <td style="padding-bottom: 8px; font-size: 13px; font-weight: 700; color: #10B981; text-align: right;">Rs. ${parseFloat(paidAmount || 0).toFixed(2)}</td>
                </tr>
                <tr>
                  <td style="font-size: 13px; color: #94A3B8;">Balance Due:</td>
                  <td style="font-size: 13px; font-weight: 700; color: ${parseFloat(balanceAmount || 0) > 0 ? '#F59E0B' : '#10B981'}; text-align: right;">Rs. ${parseFloat(balanceAmount || 0).toFixed(2)}</td>
                </tr>
              </table>
              ${displayReceiptNo ? `<div style="margin-top: 16px; padding: 12px 14px; background: rgba(255, 107, 0, 0.08); border-radius: 8px; font-size: 12px; color: #FF8533;">
                📎 <strong>Attachment Included:</strong> Your official PDF receipt (<code>${displayReceiptNo}.pdf</code>) is attached to this email.
              </div>` : ''}
            </td>
          </tr>
          ${safeLoginUrl ? `<tr>
            <td style="padding: 0 36px 28px; text-align: center;">
              <a href="${safeLoginUrl}" target="_blank" style="display: inline-block; background-color: #FF6B00; color: #FFFFFF; font-size: 14px; font-weight: 700; text-decoration: none; padding: 12px 28px; border-radius: 10px;">
                View Member Portal &rarr;
              </a>
            </td>
          </tr>` : ''}
          <tr>
            <td style="background-color: #0D1322; padding: 18px 36px; border-top: 1px solid rgba(255, 255, 255, 0.04); font-size: 11px; color: #64748B; text-align: center;">
              &copy; ${new Date().getFullYear()} ${gymName} &bull; Powered by FiftyFifty Gym Software
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

export const renderMemberRenewalText = ({
  gymName = 'LeopardxGyms',
  memberName = 'Member',
  idNo,
  planName,
  durationMonths = 1,
  startDate,
  expiryDate,
  totalAmount = 0,
  paidAmount = 0,
  balanceAmount = 0,
  loginUrl,
  receiptNumber
}) => {
  const safeLoginUrl = sanitizeEmailUrl(loginUrl);
  const displayReceiptNo = formatDisplayReceiptNumber(receiptNumber);
  return `MEMBERSHIP RENEWED — ${gymName.toUpperCase()}

Hello ${memberName},

Your new membership plan at ${gymName} is now active!

Member ID: #${idNo || 'N/A'}
${displayReceiptNo ? `Receipt Number: ${displayReceiptNo}\n` : ''}New Plan: ${planName} (${durationMonths} Month${durationMonths > 1 ? 's' : ''})
Validity: ${startDate || 'N/A'} to ${expiryDate || 'N/A'}
Total Fee: Rs. ${parseFloat(totalAmount || 0).toFixed(2)}
Amount Paid: Rs. ${parseFloat(paidAmount || 0).toFixed(2)}
Balance Due: Rs. ${parseFloat(balanceAmount || 0).toFixed(2)}
${safeLoginUrl ? `\nMember Portal: ${safeLoginUrl}\n` : ''}
© ${new Date().getFullYear()} ${gymName} • FiftyFifty Gym Management Software`;
};

/**
 * Sends a renewal / new plan confirmation email with PDF receipt attachment.
 */
export const sendMemberRenewalEmail = async ({
  to,
  gymName = 'LeopardxGyms',
  gymLogoUrl,
  memberName = 'Member',
  idNo,
  planName,
  durationMonths = 1,
  startDate,
  expiryDate,
  totalAmount = 0,
  paidAmount = 0,
  balanceAmount = 0,
  loginUrl,
  receiptPdfBuffer,
  receiptNumber
}) => {
  if (!to || !String(to).trim()) {
    return { success: false, status: 'skipped', message: 'No recipient email address provided.' };
  }
  const resolvedGymName = gymName || 'LeopardxGyms';
  const subject = `Membership Renewed: ${planName} – ${resolvedGymName}`;
  const htmlContent = renderMemberRenewalHtml({
    gymName: resolvedGymName,
    gymLogoUrl,
    memberName,
    idNo,
    planName,
    durationMonths,
    startDate,
    expiryDate,
    totalAmount,
    paidAmount,
    balanceAmount,
    loginUrl,
    receiptNumber
  });
  const textContent = renderMemberRenewalText({
    gymName: resolvedGymName,
    memberName,
    idNo,
    planName,
    durationMonths,
    startDate,
    expiryDate,
    totalAmount,
    paidAmount,
    balanceAmount,
    loginUrl,
    receiptNumber
  });

  const displayReceiptNo = formatDisplayReceiptNumber(receiptNumber);
  const attachments = receiptPdfBuffer && Buffer.isBuffer(receiptPdfBuffer) && receiptPdfBuffer.length > 0 && displayReceiptNo ? [
    {
      name: `${String(displayReceiptNo).replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`,
      content: receiptPdfBuffer.toString('base64')
    }
  ] : undefined;

  return sendEmail({
    to: String(to).trim().toLowerCase(),
    subject,
    htmlContent,
    textContent,
    recipientName: memberName,
    attachments
  });
};

/**
 * Generates branded HTML email for Member Password Reset.
 */
export const renderMemberPasswordResetHtml = ({
  gymName = 'FiftyFifty Gym',
  memberName = 'Member',
  resetUrl,
  expiryMinutes = 15
}) => {
  const safeResetUrl = sanitizeEmailUrl(resetUrl);
  const brandOrange = '#FF6B00';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Password Reset Request – ${gymName} Member Portal</title>
</head>
<body style="margin: 0; padding: 0; background-color: #080B12; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #F8FAFC;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #080B12; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 540px; background-color: #111827; border-radius: 16px; border: 1px solid rgba(255, 255, 255, 0.08); overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.5);">
          <tr>
            <td height="4" style="background: linear-gradient(90deg, #FF6B00 0%, #FF8533 100%);"></td>
          </tr>
          <tr>
            <td style="padding: 36px 36px 20px;">
              <div style="font-size: 20px; font-weight: 800; color: #FFFFFF; margin-bottom: 12px;">${gymName}</div>
              <div style="display: inline-block; background: rgba(255, 107, 0, 0.12); color: ${brandOrange}; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; padding: 4px 10px; border-radius: 20px; margin-bottom: 14px;">
                MEMBER PASSWORD RESET
              </div>
              <h1 style="margin: 0 0 10px; font-size: 20px; font-weight: 700; color: #FFFFFF;">
                Password Reset Request
              </h1>
              <p style="margin: 0; font-size: 14px; color: #94A3B8; line-height: 1.6;">
                Hello ${memberName}, we received a request to reset your password for your <strong>${gymName}</strong> member account.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 10px 36px 28px; text-align: center;">
              <a href="${safeResetUrl}" target="_blank" style="display: inline-block; background-color: #FF6B00; color: #FFFFFF; font-size: 15px; font-weight: 700; text-decoration: none; padding: 14px 32px; border-radius: 10px; box-shadow: 0 4px 14px rgba(255, 107, 0, 0.35);">
                Reset My Password &rarr;
              </a>
              <div style="font-size: 12px; color: #64748B; margin-top: 10px;">
                This link expires in ${expiryMinutes} minutes and can only be used once.
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding: 0 36px 28px;">
              <div style="font-size: 12px; color: #64748B; line-height: 1.5;">
                If you did not request a password reset, you can safely ignore this email. Your current password remains active.
              </div>
            </td>
          </tr>
          <tr>
            <td style="background-color: #0D1322; padding: 16px 36px; border-top: 1px solid rgba(255, 255, 255, 0.04); font-size: 11px; color: #64748B; text-align: center;">
              &copy; 2026 FiftyFifty Gym &bull; Member Account Security
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

/**
 * Generates plain-text fallback email for Member Password Reset.
 */
export const renderMemberPasswordResetText = ({
  gymName = 'FiftyFifty Gym',
  memberName = 'Member',
  resetUrl,
  expiryMinutes = 15
}) => {
  const safeResetUrl = sanitizeEmailUrl(resetUrl);
  return `PASSWORD RESET REQUEST — ${gymName.toUpperCase()} MEMBER PORTAL

Hello ${memberName},

We received a request to reset the password for your ${gymName} member account.

RESET YOUR PASSWORD:
Click the link below to set a new password:
${safeResetUrl}

This link will expire in ${expiryMinutes} minutes and can only be used once.

If you did not request this reset, you can safely disregard this message.

© 2026 FiftyFifty Gym Management Software`;
};

/**
 * Convenience helper to send the member password reset email.
 */
export const sendMemberPasswordResetEmail = async ({
  to,
  gymName,
  memberName,
  resetUrl,
  expiryMinutes = 15
}) => {
  const subject = `Password Reset Request – ${gymName} Member Portal`;
  const htmlContent = renderMemberPasswordResetHtml({
    gymName,
    memberName,
    resetUrl,
    expiryMinutes
  });
  const textContent = renderMemberPasswordResetText({
    gymName,
    memberName,
    resetUrl,
    expiryMinutes
  });

  return sendEmail({
    to,
    subject,
    htmlContent,
    textContent,
    recipientName: memberName
  });
};

/**
 * Generates responsive branded HTML email for OTP Password Reset.
 * Contains NO password reset links or URLs.
 */
export const renderPasswordResetOtpHtml = ({
  otp,
  recipientName = 'User',
  gymName = 'LeopardxGyms',
  expiryMinutes = 5
}) => {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Your Verification Code – ${gymName}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #080B12; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #F8FAFC;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #080B12; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 520px; background-color: #111827; border-radius: 16px; border: 1px solid rgba(255, 255, 255, 0.08); overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.5);">
          <!-- Top Accent Bar -->
          <tr>
            <td height="4" style="background: linear-gradient(90deg, #FF6B00 0%, #FF8533 100%);"></td>
          </tr>
          <!-- Header -->
          <tr>
            <td style="padding: 32px 36px 16px; text-align: left;">
              <div style="font-size: 22px; font-weight: 800; color: #FFFFFF; letter-spacing: -0.02em; margin-bottom: 8px;">
                <span style="color: #FF6B00;">LEOPARDX</span>GYMS
              </div>
              <div style="display: inline-block; background: rgba(255, 107, 0, 0.12); color: #FF6B00; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; padding: 4px 10px; border-radius: 20px; margin-bottom: 14px;">
                SECURITY VERIFICATION
              </div>
              <h1 style="margin: 0 0 10px; font-size: 20px; font-weight: 700; color: #FFFFFF;">
                Password Reset Verification Code
              </h1>
              <p style="margin: 0; font-size: 14px; color: #94A3B8; line-height: 1.6;">
                Hello <strong style="color: #F8FAFC;">${recipientName}</strong>, we received a request to reset your password for your <strong>${gymName}</strong> account.
              </p>
            </td>
          </tr>

          <!-- OTP Box -->
          <tr>
            <td style="padding: 12px 36px 24px; text-align: center;">
              <div style="background-color: #1A2234; border: 1px solid rgba(255, 107, 0, 0.3); border-radius: 12px; padding: 24px; margin: 8px 0 16px;">
                <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #94A3B8; margin-bottom: 12px;">
                  Your 6-Digit One-Time Password
                </div>
                <div style="font-size: 38px; font-weight: 800; letter-spacing: 8px; color: #FF6B00; font-family: monospace; line-height: 1.2;">
                  ${otp}
                </div>
                <div style="font-size: 12px; color: #FED7AA; margin-top: 14px; font-weight: 500;">
                  ⏳ This code expires in <strong>${expiryMinutes} minutes</strong>
                </div>
              </div>
            </td>
          </tr>

          <!-- Security Notice -->
          <tr>
            <td style="padding: 0 36px 28px;">
              <div style="background-color: rgba(255, 255, 255, 0.02); border-left: 3px solid #FF6B00; padding: 12px 16px; border-radius: 0 6px 6px 0;">
                <p style="margin: 0; font-size: 12px; color: #94A3B8; line-height: 1.5;">
                  <strong>Security Reminder:</strong> Never share this code with anyone. LeopardxGyms staff will never ask for your verification code. If you did not request this, please disregard this email.
                </p>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #0D1322; padding: 16px 36px; border-top: 1px solid rgba(255, 255, 255, 0.04); font-size: 11px; color: #64748B; text-align: center;">
              &copy; 2026 LeopardxGyms Multi-Tenant Platform &bull; Automated Security Service
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

/**
 * Generates plain-text fallback email for OTP Password Reset.
 */
export const renderPasswordResetOtpText = ({
  otp,
  recipientName = 'User',
  gymName = 'LeopardxGyms',
  expiryMinutes = 5
}) => {
  return `LEOPARDXGYMS — PASSWORD RESET VERIFICATION CODE

Hello ${recipientName},

We received a request to reset your password for your ${gymName} account.

YOUR 6-DIGIT VERIFICATION CODE:
${otp}

This code is valid for ${expiryMinutes} minutes and can only be used once.

SECURITY NOTICE:
Never share this code with anyone. If you did not request a password reset, you can safely ignore this email.

© 2026 LeopardxGyms Multi-Tenant Platform`;
};

/**
 * Sends a 6-digit OTP verification email via Brevo.
 */
export const sendPasswordResetOtpEmail = async ({
  to,
  otp,
  recipientName = 'User',
  gymName = 'LeopardxGyms',
  expiryMinutes = 5
}) => {
  const subject = `Your LeopardxGyms Verification Code: ${otp}`;
  const htmlContent = renderPasswordResetOtpHtml({
    otp,
    recipientName,
    gymName,
    expiryMinutes
  });
  const textContent = renderPasswordResetOtpText({
    otp,
    recipientName,
    gymName,
    expiryMinutes
  });

  return sendEmail({
    to,
    subject,
    htmlContent,
    textContent,
    recipientName
  });
};

/**
 * Generates responsive branded HTML email for Password Change OTP Verification.
 * Contains NO password reset links or URLs.
 */
export const renderPasswordChangeOtpHtml = ({
  otp,
  recipientName = 'User',
  gymName = 'LeopardxGyms',
  expiryMinutes = 5
}) => {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Password Change Verification Code – ${gymName}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #080B12; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #F8FAFC;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #080B12; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 520px; background-color: #111827; border-radius: 16px; border: 1px solid rgba(255, 255, 255, 0.08); overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.5);">
          <!-- Top Accent Bar -->
          <tr>
            <td height="4" style="background: linear-gradient(90deg, #FF6B00 0%, #FF8533 100%);"></td>
          </tr>
          <!-- Header -->
          <tr>
            <td style="padding: 32px 36px 16px; text-align: left;">
              <div style="font-size: 22px; font-weight: 800; color: #FFFFFF; letter-spacing: -0.02em; margin-bottom: 8px;">
                <span style="color: #FF6B00;">LEOPARDX</span>GYMS
              </div>
              <div style="display: inline-block; background: rgba(255, 107, 0, 0.12); color: #FF6B00; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; padding: 4px 10px; border-radius: 20px; margin-bottom: 14px;">
                SECURITY VERIFICATION
              </div>
              <h1 style="margin: 0 0 10px; font-size: 20px; font-weight: 700; color: #FFFFFF;">
                Password Change Verification Code
              </h1>
              <p style="margin: 0; font-size: 14px; color: #94A3B8; line-height: 1.6;">
                Hello <strong style="color: #F8FAFC;">${recipientName}</strong>, a request was made to change the password for your <strong>${gymName}</strong> account.
              </p>
            </td>
          </tr>

          <!-- OTP Box -->
          <tr>
            <td style="padding: 12px 36px 24px; text-align: center;">
              <div style="background-color: #1A2234; border: 1px solid rgba(255, 107, 0, 0.3); border-radius: 12px; padding: 24px; margin: 8px 0 16px;">
                <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #94A3B8; margin-bottom: 12px;">
                  Your 6-Digit Verification Code
                </div>
                <div style="font-size: 38px; font-weight: 800; letter-spacing: 8px; color: #FF6B00; font-family: monospace; line-height: 1.2;">
                  ${otp}
                </div>
                <div style="font-size: 12px; color: #FED7AA; margin-top: 14px; font-weight: 500;">
                  ⏳ This code expires in <strong>${expiryMinutes} minutes</strong>
                </div>
              </div>
            </td>
          </tr>

          <!-- Security Notice -->
          <tr>
            <td style="padding: 0 36px 28px;">
              <div style="background-color: rgba(255, 255, 255, 0.02); border-left: 3px solid #FF6B00; padding: 12px 16px; border-radius: 0 6px 6px 0;">
                <p style="margin: 0; font-size: 12px; color: #94A3B8; line-height: 1.5;">
                  <strong>Security Reminder:</strong> Never share this code with anyone. If you did not initiate this password change request, please contact platform security immediately.
                </p>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #0D1322; padding: 16px 36px; border-top: 1px solid rgba(255, 255, 255, 0.04); font-size: 11px; color: #64748B; text-align: center;">
              &copy; 2026 LeopardxGyms Multi-Tenant Platform &bull; Automated Security Service
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

/**
 * Generates plain-text fallback email for Password Change OTP.
 */
export const renderPasswordChangeOtpText = ({
  otp,
  recipientName = 'User',
  gymName = 'LeopardxGyms',
  expiryMinutes = 5
}) => {
  return `LEOPARDXGYMS — PASSWORD CHANGE VERIFICATION CODE

Hello ${recipientName},

A request was made to change the password for your ${gymName} account.

YOUR 6-DIGIT VERIFICATION CODE:
${otp}

This code is valid for ${expiryMinutes} minutes and can only be used once.

SECURITY NOTICE:
Never share this code with anyone. If you did not initiate this password change request, please contact platform security immediately.

© 2026 LeopardxGyms Multi-Tenant Platform`;
};

/**
 * Sends a 6-digit Password Change OTP verification email via Brevo.
 */
export const sendPasswordChangeOtpEmail = async ({
  to,
  otp,
  recipientName = 'User',
  gymName = 'LeopardxGyms',
  expiryMinutes = 5
}) => {
  const subject = `Your LeopardxGyms Password Change Code: ${otp}`;
  const htmlContent = renderPasswordChangeOtpHtml({
    otp,
    recipientName,
    gymName,
    expiryMinutes
  });
  const textContent = renderPasswordChangeOtpText({
    otp,
    recipientName,
    gymName,
    expiryMinutes
  });

  return sendEmail({
    to,
    subject,
    htmlContent,
    textContent,
    recipientName
  });
};

export default {
  getBrevoClient,
  sendEmail,
  sendPasswordResetEmail,
  renderPasswordResetHtml,
  renderPasswordResetText,
  sendGymOwnerPasswordResetEmail,
  renderGymOwnerPasswordResetHtml,
  renderGymOwnerPasswordResetText,
  sendGymOwnerInvitationEmail,
  renderGymOwnerInvitationHtml,
  renderGymOwnerInvitationText,
  sendMemberInvitationEmail,
  renderMemberInvitationHtml,
  renderMemberInvitationText,
  sendMemberRenewalEmail,
  renderMemberRenewalHtml,
  renderMemberRenewalText,
  sendMemberReceiptEmail,
  sendMemberPasswordResetEmail,
  renderMemberPasswordResetHtml,
  renderMemberPasswordResetText,
  sendPasswordResetOtpEmail,
  renderPasswordResetOtpHtml,
  renderPasswordResetOtpText,
  sendPasswordChangeOtpEmail,
  renderPasswordChangeOtpHtml,
  renderPasswordChangeOtpText
};
