import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { BILLING_CYCLES, PERMISSIONS, PLAN_KEY_PATTERN } from '@recrm/shared';
import { authOf } from '../middleware/authenticate';
import { requirePermission } from '../middleware/authorize';
import { validate } from '../middleware/validate';
import { subscriptionService } from '../services/subscriptionService';
import { asyncHandler as h, sendSuccess } from '../utils/http';

/** /subscription — the business's own plan, usage and billing history. */
export const subscriptionRoutes = Router();

const requestSchema = z.object({ plan: z.string().regex(PLAN_KEY_PATTERN), cycle: z.enum(BILLING_CYCLES), note: z.string().trim().max(500).optional() }).strict();

subscriptionRoutes.get(
  '/',
  h(async (req: Request, res: Response) => sendSuccess(res, await subscriptionService.get(authOf(req)))),
);
subscriptionRoutes.post(
  '/request',
  requirePermission(PERMISSIONS.BUSINESS_MANAGE),
  validate({ body: requestSchema }),
  h(async (req: Request, res: Response) => {
    sendSuccess(res, await subscriptionService.requestChange(authOf(req), req.body.plan, req.body.cycle, req.body.note), { message: 'Plan change requested' });
  }),
);
