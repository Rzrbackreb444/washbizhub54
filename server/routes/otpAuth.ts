import express, { type Request, type Response, type Router } from 'express';
import { z } from 'zod';
import {
  dispatchViaResend,
  renderTeamOtpLoginEmail,
  type EmailLogRecord,
} from '../services/emailService.ts';
import {
  otpAuthService,
  type OtpAuthService,
  type TeamAccountRecord,
} from '../services/otpAuthService.ts';

const requestOtpSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(160),
});

const verifyOtpSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(160),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit numeric verification code.'),
});

const upsertTeamAccountSchema = z.object({
  email: z.string().trim().email('Enter a valid team email address.').max(160),
  name: z.string().trim().min(2, 'Enter a display name.').max(120),
  role: z.enum(['master', 'verified_user']).default('verified_user'),
  active: z.boolean().optional().default(true),
});

export interface OtpAuthRouterDeps {
  service?: OtpAuthService;
  sendEmailFn?: typeof dispatchViaResend;
  checkRateLimit?: (ip: string, limit?: number, scope?: string) => Promise<boolean>;
  verifyMasterAccess: (
    req: Request
  ) => Promise<{ ok: true; email: string; isMaster: boolean } | { ok: false; status: number; error: string }>;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function extractBearerToken(req: Request): string {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function resolveAppBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const proto =
    (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'http';
  const host =
    (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() ||
    req.get('host') ||
    'localhost:3000';
  return `${proto}://${host}`;
}

export function createOtpAuthRouter(deps: OtpAuthRouterDeps): Router {
  const router = express.Router();
  const service = deps.service ?? otpAuthService;
  const sendEmail = deps.sendEmailFn ?? dispatchViaResend;

  // POST /api/auth/otp/request — Issue and email a 6-digit OTP to a verified Grand Stage Exits account
  router.post('/otp/request', async (req: Request, res: Response) => {
    if (deps.checkRateLimit) {
      const allowed = await deps.checkRateLimit(getClientIp(req), 15, 'otp_request');
      if (!allowed) {
        res.status(429).json({
          ok: false,
          error: 'Too many OTP login attempts from this network. Wait a few minutes and try again.',
        });
        return;
      }
    }

    const parsed = requestOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Provide a valid team email address.',
      });
      return;
    }

    const issued = service.issueOtpChallenge(parsed.data.email);
    if (!issued.ok) {
      res.status(issued.status).json({
        ok: false,
        error: issued.error,
        retryAfterSec: issued.retryAfterSec,
      });
      return;
    }

    const rendered = renderTeamOtpLoginEmail({
      recipientName: issued.account.name,
      recipientEmail: issued.account.email,
      roleLabel: issued.account.role === 'master' ? 'Master Account' : 'Verified Advisor',
      otpCode: issued.code,
      expiresInMinutes: issued.expiresInMinutes,
      appBaseUrl: resolveAppBaseUrl(req),
    });

    const emailLog: EmailLogRecord = await sendEmail({
      templateKey: 'team_otp_login',
      to: issued.account.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      replyTo: 'n.kremers@grandstageexits.com',
      metadataSummary: `OTP login code requested for ${issued.account.email} (${issued.account.role})`,
    });

    if (emailLog.status !== 'sent') {
      service.rollbackFailedChallenge(issued.account.email);
      res.status(emailLog.httpStatus || 502).json({
        ok: false,
        error:
          emailLog.errorMessage ||
          'Could not deliver OTP verification email via Resend. Check RESEND_API_KEY and domain verification.',
        deliveryStatus: emailLog.status,
      });
      return;
    }

    res.status(200).json({
      ok: true,
      email: issued.account.email,
      role: issued.account.role,
      expiresInMinutes: issued.expiresInMinutes,
      providerMessageId: emailLog.providerMessageId,
      message: `6-digit verification code sent to ${issued.account.email}. Valid for ${issued.expiresInMinutes} minutes.`,
    });
  });

  // POST /api/auth/otp/verify — Verify 6-digit OTP and issue signed Bearer session token
  router.post('/otp/verify', async (req: Request, res: Response) => {
    if (deps.checkRateLimit) {
      const allowed = await deps.checkRateLimit(getClientIp(req), 20, 'otp_verify');
      if (!allowed) {
        res.status(429).json({
          ok: false,
          error: 'Too many OTP verification attempts. Wait a few minutes and try again.',
        });
        return;
      }
    }

    const parsed = verifyOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Provide your email and 6-digit OTP code.',
      });
      return;
    }

    const verified = service.verifyOtpChallenge(parsed.data.email, parsed.data.code);
    if (!verified.ok) {
      res.status(verified.status).json({
        ok: false,
        error: verified.error,
      });
      return;
    }

    res.status(200).json({
      ok: true,
      token: verified.token,
      expiresAtIso: new Date(verified.claims.exp * 1000).toISOString(),
      user: {
        email: verified.account.email,
        name: verified.account.name,
        role: verified.account.role,
        verified: verified.account.verified,
        canSendToAnyone: verified.account.canSendToAnyone,
      },
    });
  });

  // GET /api/auth/otp/session — Validate current OTP Bearer token
  router.get('/otp/session', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ ok: false, error: 'Missing Authorization Bearer token.' });
      return;
    }
    const verified = service.verifySessionToken(token);
    if (!verified.ok) {
      res.status(verified.status).json({ ok: false, error: verified.error });
      return;
    }
    res.status(200).json({
      ok: true,
      expiresAtIso: new Date(verified.claims.exp * 1000).toISOString(),
      user: {
        email: verified.account.email,
        name: verified.account.name,
        role: verified.account.role,
        verified: verified.account.verified,
        canSendToAnyone: verified.account.canSendToAnyone,
      },
    });
  });

  // POST /api/auth/otp/logout — Revoke current OTP session immediately
  router.post('/otp/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token && service.isOtpTokenFormat(token)) {
      service.revokeSessionToken(token);
    }
    res.status(200).json({ ok: true });
  });

  // GET /api/auth/team — Master/Admin-only team directory
  router.get('/team', async (req: Request, res: Response) => {
    const authCheck = await deps.verifyMasterAccess(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, error: authCheck.error });
      return;
    }
    const accounts: TeamAccountRecord[] = service.listAccounts();
    res.status(200).json({
      ok: true,
      actorEmail: authCheck.email,
      isMaster: authCheck.isMaster,
      accounts,
    });
  });

  // POST /api/auth/team — Master/Admin-only: add or update verified OTP user
  router.post('/team', async (req: Request, res: Response) => {
    const authCheck = await deps.verifyMasterAccess(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, error: authCheck.error });
      return;
    }
    if (!authCheck.isMaster) {
      res.status(403).json({
        ok: false,
        error: 'Only the Master Account (n.kremers@grandstageexits.com) or Admin can manage team access.',
      });
      return;
    }

    const parsed = upsertTeamAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Provide valid team member details.',
      });
      return;
    }

    const result = service.upsertAccount(parsed.data);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }

    res.status(200).json({
      ok: true,
      account: result.account,
      accounts: service.listAccounts(),
    });
  });

  // DELETE /api/auth/team/:email — Master/Admin-only: revoke & remove verified user
  router.delete('/team/:email', async (req: Request, res: Response) => {
    const authCheck = await deps.verifyMasterAccess(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, error: authCheck.error });
      return;
    }
    if (!authCheck.isMaster) {
      res.status(403).json({
        ok: false,
        error: 'Only the Master Account (n.kremers@grandstageexits.com) or Admin can revoke team accounts.',
      });
      return;
    }

    const targetEmail = decodeURIComponent(String(req.params.email || '')).trim();
    const result = service.removeAccount(targetEmail);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }

    res.status(200).json({
      ok: true,
      removedEmail: result.removedEmail,
      accounts: service.listAccounts(),
    });
  });

  return router;
}
