import nodemailer from 'nodemailer';

export const SENDER_DISPLAY_NAME = 'Business Loss Detector';

export interface PasswordResetEmailParams {
  to: string;
  name: string;
  portalLabel: string;
  resetLink: string;
  resetCode: string;
}

export interface TransactionalEmailParams {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
}

export interface EmailSendResult {
  delivered: boolean;
  status: 'sent' | 'failed' | 'not_configured';
  provider: 'resend' | 'smtp' | 'none' | 'preview';
  senderDisplayName: string;
  recipient?: string;
  messageId?: string;
  reason?: string;
}

const SMTP_COOLDOWN_MS = 15 * 60 * 1000;
let smtpCooldownUntil = 0;
let smtpCooldownLogged = false;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function extractEmailAddress(raw: string): string {
  const trimmed = raw.trim();
  const bracketMatch = trimmed.match(/<([^<>@\s]+@[^<>@\s]+)>/);
  if (bracketMatch) return bracketMatch[1].trim();
  return trimmed.replace(/["<>]/g, '').trim();
}

export function formatSenderAddress(rawAddress: string): string {
  const email = extractEmailAddress(rawAddress);
  return `${SENDER_DISPLAY_NAME} <${email}>`;
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function isEmailDeliveryConfigured(): boolean {
  return isResendConfigured() || isSmtpConfigured();
}

async function sendViaResend(params: TransactionalEmailParams): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      delivered: false,
      status: 'not_configured',
      provider: 'none',
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason: 'RESEND_API_KEY is not configured.',
    };
  }

  const rawFrom = process.env.RESEND_FROM?.trim() || 'onboarding@resend.dev';
  const from = formatSenderAddress(rawFrom);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const payload: Record<string, unknown> = {
      from,
      to: [params.to],
      subject: params.subject,
      text: params.text,
      html: params.html,
    };
    if (params.replyTo) {
      payload.reply_to = params.replyTo;
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (response.ok) {
      let messageId: string | undefined;
      try {
        const body = (await response.json()) as { id?: string };
        messageId = body?.id;
      } catch {
        // Ignore JSON parse errors on empty 2xx response
      }
      return {
        delivered: true,
        status: 'sent',
        provider: 'resend',
        senderDisplayName: SENDER_DISPLAY_NAME,
        recipient: params.to,
        messageId,
      };
    }

    let detail = `Resend API returned HTTP ${response.status}.`;
    try {
      const errBody = (await response.json()) as { message?: string; error?: string };
      if (errBody?.message) detail = errBody.message;
      else if (errBody?.error) detail = errBody.error;
    } catch {
      // Ignore parse errors
    }

    return {
      delivered: false,
      status: 'failed',
      provider: 'resend',
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason: detail,
    };
  } catch (err) {
    return {
      delivered: false,
      status: 'failed',
      provider: 'resend',
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason: err instanceof Error ? err.message : 'Resend API request failed.',
    };
  }
}

async function sendViaSmtp(params: TransactionalEmailParams): Promise<EmailSendResult> {
  if (!isSmtpConfigured()) {
    return {
      delivered: false,
      status: 'not_configured',
      provider: 'none',
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason: 'SMTP credentials are not configured.',
    };
  }

  if (Date.now() < smtpCooldownUntil) {
    return {
      delivered: false,
      status: 'failed',
      provider: 'smtp',
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason: 'Outbound SMTP email server is temporarily unreachable from this network.',
    };
  }

  const host = process.env.SMTP_HOST!.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER!.trim();
  const pass = process.env.SMTP_PASS!.trim();
  const rawFrom = process.env.SMTP_FROM?.trim() || user;
  const from = formatSenderAddress(rawFrom);

  const transporter = nodemailer.createTransport({
    host,
    port: Number.isFinite(port) && port > 0 ? port : 587,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 4500,
    greetingTimeout: 4500,
    socketTimeout: 6000,
  });

  try {
    const info = await transporter.sendMail({
      from,
      to: params.to,
      replyTo: params.replyTo,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });

    smtpCooldownUntil = 0;
    smtpCooldownLogged = false;
    return {
      delivered: true,
      status: 'sent',
      provider: 'smtp',
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      messageId: info?.messageId,
    };
  } catch (err) {
    smtpCooldownUntil = Date.now() + SMTP_COOLDOWN_MS;
    if (!smtpCooldownLogged) {
      smtpCooldownLogged = true;
      console.warn('[EmailService] Outbound SMTP delivery failed:', err instanceof Error ? err.message : err);
    }
    return {
      delivered: false,
      status: 'failed',
      provider: 'smtp',
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason: err instanceof Error ? err.message : 'Outbound SMTP email server timed out.',
    };
  }
}

export async function sendTransactionalEmail(
  params: TransactionalEmailParams
): Promise<EmailSendResult> {
  const resendConfigured = isResendConfigured();
  const smtpConfigured = isSmtpConfigured();

  if (!resendConfigured && !smtpConfigured) {
    return {
      delivered: false,
      status: 'not_configured',
      provider: 'none',
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason:
        'Email delivery is not configured (set RESEND_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASS in environment variables).',
    };
  }

  let lastFailure: EmailSendResult | null = null;

  if (resendConfigured) {
    const resendRes = await sendViaResend(params);
    if (resendRes.delivered) return resendRes;
    lastFailure = resendRes;
  }

  if (smtpConfigured) {
    const smtpRes = await sendViaSmtp(params);
    if (smtpRes.delivered) return smtpRes;
    lastFailure = smtpRes;
  }

  return (
    lastFailure || {
      delivered: false,
      status: 'failed',
      provider: 'none',
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason: 'Email delivery failed.',
    }
  );
}

export interface FeedbackNotificationParams {
  ownerEmail: string;
  senderName: string;
  senderEmail: string;
  category: string;
  message: string;
  submittedAt: Date;
  feedbackId: string;
}

export async function sendOwnerFeedbackNotificationEmail(
  params: FeedbackNotificationParams
): Promise<EmailSendResult> {
  const safeName = escapeHtml(params.senderName);
  const safeEmail = escapeHtml(params.senderEmail);
  const safeCategory = escapeHtml(params.category);
  const safeMessage = escapeHtml(params.message).replace(/\r?\n/g, '<br />');
  const formattedDate = params.submittedAt.toISOString();

  const subject = `[${SENDER_DISPLAY_NAME}] New ${params.category} from ${params.senderName}`;
  const text = [
    `You have received a new contact/feedback message via ProfitLens (${SENDER_DISPLAY_NAME}).`,
    '',
    `Sender Name: ${params.senderName}`,
    `Sender Email: ${params.senderEmail}`,
    `Category: ${params.category}`,
    `Submitted At (UTC): ${formattedDate}`,
    `Reference ID: ${params.feedbackId}`,
    '',
    'Message:',
    params.message,
    '',
    'You can open the Owner Dashboard -> Feedback Inbox to read and reply directly to the sender.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a; line-height: 1.55;">
      <div style="border-bottom: 2px solid #047857; padding-bottom: 12px; margin-bottom: 16px;">
        <h2 style="color: #065f46; margin: 0;">${SENDER_DISPLAY_NAME}</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: #475569;">New Contact / Feedback Submission</p>
      </div>
      <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 16px;">
        <tr><td style="padding: 6px 0; color: #475569; width: 130px;"><strong>Sender:</strong></td><td>${safeName}</td></tr>
        <tr><td style="padding: 6px 0; color: #475569;"><strong>Email:</strong></td><td>${safeEmail}</td></tr>
        <tr><td style="padding: 6px 0; color: #475569;"><strong>Category:</strong></td><td>${safeCategory}</td></tr>
        <tr><td style="padding: 6px 0; color: #475569;"><strong>Submitted:</strong></td><td>${escapeHtml(formattedDate)}</td></tr>
      </table>
      <div style="padding: 14px 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 14px;">
        ${safeMessage}
      </div>
      <p style="font-size: 12px; color: #64748b; margin-top: 18px;">
        Reference ID: ${escapeHtml(params.feedbackId)} — Open ProfitLens Owner Dashboard &rarr; Feedback Inbox to reply and track status.
      </p>
    </div>
  `;

  return sendTransactionalEmail({
    to: params.ownerEmail,
    replyTo: params.senderEmail,
    subject,
    text,
    html,
  });
}

export interface FeedbackReplyEmailParams {
  toEmail: string;
  recipientName: string;
  ownerName: string;
  ownerEmail: string;
  subject: string;
  replyBody: string;
  originalMessage: string;
  category: string;
}

export async function sendFeedbackReplyEmail(
  params: FeedbackReplyEmailParams
): Promise<EmailSendResult> {
  const safeRecipient = escapeHtml(params.recipientName);
  const safeOwnerName = escapeHtml(params.ownerName);
  const safeBody = escapeHtml(params.replyBody).replace(/\r?\n/g, '<br />');
  const safeOriginal = escapeHtml(params.originalMessage).replace(/\r?\n/g, '<br />');

  const text = [
    `Hello ${params.recipientName},`,
    '',
    params.replyBody,
    '',
    `Regards,`,
    `${params.ownerName} (${SENDER_DISPLAY_NAME})`,
    '',
    '--- Original Message ---',
    `Category: ${params.category}`,
    params.originalMessage,
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a; line-height: 1.55;">
      <div style="border-bottom: 2px solid #047857; padding-bottom: 12px; margin-bottom: 16px;">
        <h2 style="color: #065f46; margin: 0;">${SENDER_DISPLAY_NAME}</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: #475569;">Response to your ${escapeHtml(params.category)}</p>
      </div>
      <p>Hello <strong>${safeRecipient}</strong>,</p>
      <div style="padding: 14px 16px; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; margin: 14px 0;">
        ${safeBody}
      </div>
      <p style="font-size: 14px; margin-top: 16px;">
        Regards,<br />
        <strong>${safeOwnerName}</strong> &mdash; ${SENDER_DISPLAY_NAME}
      </p>
      <div style="margin-top: 22px; padding: 12px 14px; background: #f8fafc; border-left: 3px solid #94a3b8; font-size: 12px; color: #475569;">
        <strong>Your original message:</strong><br />
        ${safeOriginal}
      </div>
    </div>
  `;

  return sendTransactionalEmail({
    to: params.toEmail,
    replyTo: params.ownerEmail,
    subject: params.subject,
    text,
    html,
  });
}

function buildResetEmailContent(params: PasswordResetEmailParams) {
  const safeName = escapeHtml(params.name);
  const safePortal = escapeHtml(params.portalLabel);
  const safeCode = escapeHtml(params.resetCode);
  const safeLink = escapeHtml(params.resetLink);

  const subject = `ProfitLens Password Reset (${params.portalLabel})`;
  const text = [
    `Hello ${params.name},`,
    '',
    `We received a password reset request for your ProfitLens ${params.portalLabel} account.`,
    '',
    `Reset Password Link (valid for 15 minutes):`,
    params.resetLink,
    '',
    `Or enter this verification code on the Forgot Password screen: ${params.resetCode}`,
    '',
    'If you did not request this change, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a; line-height: 1.5;">
      <h2 style="color: #1d4ed8; margin-bottom: 12px;">ProfitLens Password Reset</h2>
      <p>Hello <strong>${safeName}</strong>,</p>
      <p>We received a request to reset the password for your <strong>${safePortal}</strong> account.</p>
      <p style="margin: 24px 0;">
        <a href="${safeLink}" style="display: inline-block; padding: 12px 20px; background-color: #1d4ed8; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 600;">
          Reset Password
        </a>
      </p>
      <p style="font-size: 13px; color: #475569;">
        If the button does not work, copy and paste this link into your browser:<br />
        <span style="word-break: break-all; color: #1d4ed8;">${safeLink}</span>
      </p>
      <p style="margin-top: 18px; padding: 12px; background: #f1f5f9; border-radius: 8px; font-size: 14px;">
        Backup Verification Code: <strong style="font-family: monospace; font-size: 16px;">${safeCode}</strong>
      </p>
      <p style="font-size: 12px; color: #64748b;">This reset link and code expire in 15 minutes.</p>
    </div>
  `;

  return { subject, text, html };
}

export async function sendPasswordResetEmail(
  params: PasswordResetEmailParams
): Promise<EmailSendResult> {
  if (!isSafeHttpUrl(params.resetLink)) {
    return {
      delivered: false,
      status: 'failed',
      provider: 'preview',
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason: 'Invalid reset URL.',
    };
  }

  const { subject, text, html } = buildResetEmailContent(params);
  const result = await sendTransactionalEmail({
    to: params.to,
    subject,
    text,
    html,
  });

  if (result.delivered) {
    return result;
  }

  return {
    ...result,
    provider: 'preview',
  };
}
