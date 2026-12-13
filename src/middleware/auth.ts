import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

export type AegisRole = 'ADMIN' | 'RISK_ANALYST' | 'MERCHANT';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  role?: AegisRole;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    const claimRole = req.user['role'];
    req.role =
      claimRole === 'ADMIN' || claimRole === 'MERCHANT' || claimRole === 'RISK_ANALYST'
        ? claimRole
        : 'RISK_ANALYST';
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export function requireRole(...allowed: AegisRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const role = req.role ?? 'RISK_ANALYST';
    if (!allowed.includes(role)) {
      res.status(403).json({ error: `Forbidden: Requires one of [${allowed.join(', ')}]` });
      return;
    }
    next();
  };
}
