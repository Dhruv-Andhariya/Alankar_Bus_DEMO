import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { and, eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { adminCredentials, roles, userRoles, users } from '../db/schema.ts';
import type { RoleCode } from '../shared/types.ts';
import { verifyAdminSession } from '../server/adminAuth.ts';

export interface DbUserProfile {
  id: string;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  roles: RoleCode[];
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken | { uid: string; email: string; name: string; adminSession: true };
  dbUser?: DbUserProfile;
}

const DEFAULT_OWNER_EMAIL = (
  process.env['ADMIN_EMAIL'] || 'andhariyadhruv.agroup@gmail.com'
).toLowerCase();

export async function syncUserWithRoles(
  decoded: DecodedIdToken,
): Promise<DbUserProfile> {
  const email = (decoded.email ?? '').toLowerCase();
  const displayName =
    typeof decoded.name === 'string' && decoded.name.trim()
      ? decoded.name.trim()
      : email.split('@')[0] || 'Traveler';

  const [upserted] = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email,
      fullName: displayName,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email,
        updatedAt: new Date(),
      },
    })
    .returning();

  const existingRoleRows = await db
    .select({ code: roles.code })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, upserted.id));

  const roleCodes = new Set<RoleCode>(
    existingRoleRows.map((r) => r.code as RoleCode),
  );

  // Ensure every user has CUSTOMER role
  if (!roleCodes.has('CUSTOMER')) {
    const [custRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, 'CUSTOMER'));
    if (custRole) {
      await db
        .insert(userRoles)
        .values({ userId: upserted.id, roleId: custRole.id })
        .onConflictDoNothing();
      roleCodes.add('CUSTOMER');
    }
  }

  // Grant SUPER_ADMIN to configured owner email if not already assigned
  if (email && email === DEFAULT_OWNER_EMAIL && !roleCodes.has('SUPER_ADMIN')) {
    const [adminRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, 'SUPER_ADMIN'));
    if (adminRole) {
      await db
        .insert(userRoles)
        .values({ userId: upserted.id, roleId: adminRole.id })
        .onConflictDoNothing();
      roleCodes.add('SUPER_ADMIN');
    }
  }

  return {
    id: upserted.id,
    uid: upserted.uid,
    email: upserted.email,
    fullName: upserted.fullName,
    phone: upserted.phone,
    roles: Array.from(roleCodes),
  };
}

async function loadAdminProfile(userId: string): Promise<DbUserProfile | null> {
  const [account] = await db
    .select({
      id: users.id,
      uid: users.uid,
      email: users.email,
      fullName: users.fullName,
      phone: users.phone,
    })
    .from(users)
    .innerJoin(adminCredentials, eq(adminCredentials.userId, users.id))
    .where(
      and(
        eq(users.id, userId),
        eq(users.isActive, true),
        eq(adminCredentials.isActive, true),
      ),
    );
  if (!account) return null;

  const roleRows = await db
    .select({ code: roles.code })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, account.id));

  return {
    ...account,
    roles: roleRows.map((row) => row.code as RoleCode),
  };
}

async function authenticateAdminSession(token: string): Promise<DbUserProfile | null> {
  const userId = verifyAdminSession(token);
  return userId ? loadAdminProfile(userId) : null;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }

  try {
    if (token.startsWith('adm1.')) {
      const profile = await authenticateAdminSession(token);
      if (!profile) {
        res.status(401).json({ error: 'Your admin session is invalid or expired.' });
        return;
      }
      req.user = {
        uid: profile.uid,
        email: profile.email,
        name: profile.fullName,
        adminSession: true,
      };
      req.dbUser = profile;
      next();
      return;
    }

    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.dbUser = await syncUserWithRoles(decoded);
    next();
  } catch (error) {
    console.error('Auth verification failed:', error);
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next();
    return;
  }
  try {
    if (token.startsWith('adm1.')) {
      const profile = await authenticateAdminSession(token);
      if (profile) {
        req.user = {
          uid: profile.uid,
          email: profile.email,
          name: profile.fullName,
          adminSession: true,
        };
        req.dbUser = profile;
      }
      next();
      return;
    }

    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.dbUser = await syncUserWithRoles(decoded);
  } catch {
    // Allow guest flow to continue silently when optional token is invalid
  }
  next();
};

export const requireRoles = (allowed: RoleCode[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const userRolesList = req.dbUser?.roles ?? [];
    const hasAccess = userRolesList.some((r) => allowed.includes(r));
    if (!hasAccess) {
      res.status(403).json({
        error: 'You do not have permission to access this operational resource.',
      });
      return;
    }
    next();
  };
};
