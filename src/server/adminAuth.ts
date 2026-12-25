import crypto from 'node:crypto';

const SESSION_TTL_SECONDS = 8 * 60 * 60;
const PASSWORD_HASH_BYTES = 64;

function getSessionSecret(): string {
  const secret = process.env['ADMIN_SESSION_SECRET'];
  if (!secret || secret.length < 32) {
    throw new Error('ADMIN_SESSION_SECRET must be set to at least 32 characters.');
  }
  return secret;
}

function toBase64Url(value: Buffer | string): string {
  return Buffer.from(value).toString('base64url');
}

export async function hashAdminPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hash = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, PASSWORD_HASH_BYTES, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey);
    });
  });
  return `scrypt$${toBase64Url(salt)}$${toBase64Url(hash)}`;
}

export async function verifyAdminPassword(
  password: string,
  encodedHash: string,
): Promise<boolean> {
  const [algorithm, saltText, hashText] = encodedHash.split('$');
  if (algorithm !== 'scrypt' || !saltText || !hashText) return false;

  try {
    const salt = Buffer.from(saltText, 'base64url');
    const expectedHash = Buffer.from(hashText, 'base64url');
    if (salt.length !== 16 || expectedHash.length !== PASSWORD_HASH_BYTES) return false;
    const actualHash = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(password, salt, PASSWORD_HASH_BYTES, (error, derivedKey) => {
        if (error) reject(error);
        else resolve(derivedKey);
      });
    });
    return crypto.timingSafeEqual(actualHash, expectedHash);
  } catch {
    return false;
  }
}

export function createAdminSession(userId: string): string {
  const payload = toBase64Url(
    JSON.stringify({
      sub: userId,
      exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
    }),
  );
  const signingInput = `adm1.${payload}`;
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(signingInput)
    .digest('base64url');
  return `${signingInput}.${signature}`;
}

export function verifyAdminSession(token: string): string | null {
  const [version, payload, signature, extra] = token.split('.');
  if (version !== 'adm1' || !payload || !signature || extra !== undefined) return null;

  try {
    const expectedSignature = crypto
      .createHmac('sha256', getSessionSecret())
      .update(`${version}.${payload}`)
      .digest();
    const providedSignature = Buffer.from(signature, 'base64url');
    if (
      providedSignature.length !== expectedSignature.length ||
      !crypto.timingSafeEqual(providedSignature, expectedSignature)
    ) {
      return null;
    }

    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: unknown;
      exp?: unknown;
    };
    if (
      typeof decoded.sub !== 'string' ||
      typeof decoded.exp !== 'number' ||
      decoded.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return decoded.sub;
  } catch {
    return null;
  }
}
