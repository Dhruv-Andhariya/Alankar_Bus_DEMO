import crypto from 'node:crypto';

const RAZORPAY_KEY_ID = process.env['RAZORPAY_KEY_ID'] || '';
const RAZORPAY_KEY_SECRET = process.env['RAZORPAY_KEY_SECRET'] || '';
const RAZORPAY_WEBHOOK_SECRET = process.env['RAZORPAY_WEBHOOK_SECRET'] || '';

export function isRazorpayLiveConfigured(): boolean {
  return Boolean(RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET);
}

export function getRazorpayPublicMode(): {
  mode: 'LIVE' | 'SANDBOX';
  keyId: string | null;
} {
  if (isRazorpayLiveConfigured()) {
    return {
      mode: RAZORPAY_KEY_ID.startsWith('rzp_live_') ? 'LIVE' : 'SANDBOX',
      keyId: RAZORPAY_KEY_ID,
    };
  }
  return {
    mode: 'SANDBOX',
    keyId: null,
  };
}

export async function createRazorpayOrder(params: {
  amountInRupees: number;
  currency?: string;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<{
  orderId: string;
  amountPaise: number;
  currency: string;
  mode: 'LIVE' | 'SANDBOX';
  keyId: string | null;
}> {
  const amountPaise = Math.round(params.amountInRupees * 100);
  const currency = params.currency || 'INR';

  if (isRazorpayLiveConfigured()) {
    const authHeader = Buffer.from(
      `${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`,
    ).toString('base64');
    const resp = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency,
        receipt: params.receipt.slice(0, 40),
        notes: params.notes ?? {},
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      console.error('Razorpay order creation failed:', errText);
      throw new Error('Could not initialize payment order with Razorpay.');
    }
    const data = (await resp.json()) as { id: string; amount: number; currency: string };
    return {
      orderId: data.id,
      amountPaise: data.amount,
      currency: data.currency,
      mode: RAZORPAY_KEY_ID.startsWith('rzp_live_') ? 'LIVE' : 'SANDBOX',
      keyId: RAZORPAY_KEY_ID,
    };
  }

  // Sandbox simulation order when merchant keys are not yet configured
  return {
    orderId: `order_sbx_${crypto.randomBytes(8).toString('hex')}`,
    amountPaise,
    currency,
    mode: 'SANDBOX',
    keyId: null,
  };
}

export function verifyRazorpaySignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  mode: 'LIVE' | 'SANDBOX';
}): boolean {
  if (isRazorpayLiveConfigured() && RAZORPAY_KEY_SECRET) {
    const expected = crypto
      .createHmac('sha256', RAZORPAY_KEY_SECRET)
      .update(`${params.orderId}|${params.paymentId}`)
      .digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(params.signature, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  // In unconfigured sandbox mode, accept only signed sandbox payment format
  return (
    params.mode === 'SANDBOX' &&
    params.orderId.startsWith('order_sbx_') &&
    params.paymentId.startsWith('pay_sbx_') &&
    params.signature === computeSandboxSignature(params.orderId, params.paymentId)
  );
}

const EPHEMERAL_SANDBOX_KEY = crypto.randomBytes(32).toString('hex');

export function computeSandboxSignature(orderId: string, paymentId: string): string {
  return crypto
    .createHmac('sha256', EPHEMERAL_SANDBOX_KEY)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  headerSignature: string,
): boolean {
  if (!RAZORPAY_WEBHOOK_SECRET || !headerSignature) return false;
  const expected = crypto
    .createHmac('sha256', RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(headerSignature, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
