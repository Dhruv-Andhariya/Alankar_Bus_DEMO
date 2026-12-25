import nodemailer from 'nodemailer';

export interface TicketDelivery {
  channel: 'EMAIL' | 'WHATSAPP';
  recipient: string;
  subject: string;
  body: string;
  pnr: string;
  ticketUrl: string;
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} must be set to deliver booking tickets.`);
  return value;
}

export function getTicketUrl(pnr: string): string {
  const configuredUrl = process.env['APP_URL']?.trim();
  const baseUrl =
    configuredUrl ||
    (process.env['NODE_ENV'] === 'production' ? '' : 'http://localhost:3000');
  if (!baseUrl) throw new Error('APP_URL must be set to a public website URL in production.');

  try {
    return new URL(`/ticket/${encodeURIComponent(pnr)}`, baseUrl).toString();
  } catch {
    throw new Error('APP_URL must be a valid absolute URL.');
  }
}

function normalizeWhatsAppRecipient(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (/^\d{10}$/.test(digits)) return `whatsapp:+91${digits}`;
  if (/^91\d{10}$/.test(digits)) return `whatsapp:+${digits}`;
  if (phone.trim().startsWith('+') && /^\d{8,15}$/.test(digits)) {
    return `whatsapp:+${digits}`;
  }
  throw new Error('WhatsApp number must be a valid international number.');
}

async function sendEmail(delivery: TicketDelivery): Promise<void> {
  const host = requiredEnv('SMTP_HOST');
  const user = requiredEnv('SMTP_USER');
  const password = requiredEnv('SMTP_PASSWORD');
  const from = process.env['SMTP_FROM']?.trim() || user;
  const port = Number(process.env['SMTP_PORT'] || '587');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be a valid TCP port.');
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass: password },
  });

  await transporter.sendMail({
    from,
    to: delivery.recipient,
    subject: delivery.subject,
    text: delivery.body,
  });
}

async function sendWhatsApp(delivery: TicketDelivery): Promise<void> {
  const accountSid = requiredEnv('TWILIO_ACCOUNT_SID');
  const authToken = requiredEnv('TWILIO_AUTH_TOKEN');
  const from = requiredEnv('TWILIO_WHATSAPP_FROM');
  const contentSid = requiredEnv('TWILIO_WHATSAPP_CONTENT_SID');
  if (!/^whatsapp:\+\d{8,15}$/.test(from)) {
    throw new Error('TWILIO_WHATSAPP_FROM must use the whatsapp:+E.164 format.');
  }

  const form = new URLSearchParams({
    To: normalizeWhatsAppRecipient(delivery.recipient),
    From: from,
    ContentSid: contentSid,
    ContentVariables: JSON.stringify({
      '1': delivery.pnr,
      '2': delivery.ticketUrl,
    }),
  });
  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form,
    },
  );
  if (!response.ok) {
    throw new Error(`Twilio WhatsApp delivery failed with HTTP ${response.status}.`);
  }
}

export async function sendTicketDelivery(delivery: TicketDelivery): Promise<void> {
  if (delivery.channel === 'EMAIL') {
    await sendEmail(delivery);
    return;
  }
  await sendWhatsApp(delivery);
}
