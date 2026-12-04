import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export interface AuthTokenPayload {
  sub: string;
  email: string;
  role: 'admin' | 'user';
  exp: number;
}

export class AuthService {
  private readonly secret: string;

  constructor(secret = process.env.AUTH_SECRET) {
    if (!secret || secret.length < 32) {
      throw new Error('AUTH_SECRET must be configured and at least 32 characters long');
    }
    this.secret = secret;
  }

  hashPassword(password: string): string {
    const salt = randomBytes(16).toString('hex');
    const derived = scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  }

  verifyPassword(password: string, stored: string): boolean {
    const [salt, hex] = stored.split(':');
    if (!salt || !hex) return false;
    const expected = Buffer.from(hex, 'hex');
    const actual = scryptSync(password, salt, 64);
    if (expected.length !== actual.length) return false;
    return timingSafeEqual(expected, actual);
  }

  signToken(payload: Omit<AuthTokenPayload, 'exp'>, ttlSeconds = 60 * 60 * 24 * 7): string {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(
      JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds })
    ).toString('base64url');
    const sig = createHmac('sha256', this.secret).update(`${header}.${body}`).digest('base64url');
    return `${header}.${body}.${sig}`;
  }

  verifyToken(token: string): AuthTokenPayload | undefined {
    const parts = token.split('.');
    if (parts.length !== 3) return undefined;
    const [header, body, sig] = parts;
    const expected = createHmac('sha256', this.secret).update(`${header}.${body}`).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return undefined;

    try {
      const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8')) as AuthTokenPayload;
      if (parsed.exp < Math.floor(Date.now() / 1000)) return undefined;
      return parsed;
    } catch {
      return undefined;
    }
  }
}
