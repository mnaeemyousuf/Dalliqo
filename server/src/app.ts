import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { corsOrigins, env } from './config/env';
import { logger } from './config/logger';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { apiLimiter } from './middleware/rateLimiters';
import { resolveTenant } from './middleware/tenant';
import { tenantService } from './services/tenantService';
import apiRoutes from './routes';
import { metrics } from './platform/metrics';

// Built web app, served by this process when present (WEB_DIST overrides; default: the monorepo's web/dist).
const WEB_DIST_CANDIDATES = [process.env.WEB_DIST, join(__dirname, '../../web/dist'), join(__dirname, '../../../web/dist')].filter(Boolean) as string[];
const isApiPath = (path: string) => path.startsWith('/api/') || path === '/api' || path.startsWith('/socket.io/');

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  if (env.TRUST_PROXY > 0) app.set('trust proxy', env.TRUST_PROXY);

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        // A caller's id is kept only if it is a short, plain token (it is echoed back and written to logs).
        const given = req.headers['x-request-id'];
        const id = typeof given === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(given) ? given : randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
    }),
  );

  // The API serves JSON only, so a locked-down CSP is safe there. When the built web app is served from
  // this process (single-service hosting, e.g. Render), its pages get a CSP that allows the app itself.
  const apiHelmet = helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } } });
  const webDist = WEB_DIST_CANDIDATES.find((p) => existsSync(join(p, 'index.html')));
  if (webDist) {
    const webHelmet = helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          mediaSrc: ["'self'", 'blob:', 'https:'],
          fontSrc: ["'self'", 'data:'],
          // Agency subdomains: sign-up checks that the new agency's address is live before moving there.
          connectSrc: ["'self'", 'wss:', 'ws:', ...(env.TENANT_BASE_DOMAIN ? [`https://*.${env.TENANT_BASE_DOMAIN}`] : [])],
          frameSrc: ['https://maps.google.com', 'https://www.google.com'],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
        },
      },
    });
    app.use((req, res, next) => (isApiPath(req.path) ? apiHelmet(req, res, next) : webHelmet(req, res, next)));
  } else {
    app.use(apiHelmet);
  }
  // Browser features the app never needs are switched off for the page and anything it embeds.
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), serial=(), bluetooth=(), interest-cohort=()');
    next();
  });
  app.use(
    cors({
      // Agency subdomains (SaaS) are allowed alongside the configured origins.
      origin: (origin, cb) => cb(null, !origin || corsOrigins.includes(origin) || tenantService.isTenantOrigin(origin)),
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Client-Type', 'X-Request-Id', 'X-Branch-Id'],
      exposedHeaders: ['X-Request-Id', 'RateLimit', 'RateLimit-Policy'],
      maxAge: 600,
    }),
  );
  app.use(compression());
  // Keep the raw bytes of webhook bodies: their HMAC signatures are computed over them.
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        if ((req as { url?: string }).url?.startsWith('/api/public/whatsapp')) (req as unknown as { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      },
    }),
  );
  app.use(cookieParser());

  app.use(metrics.middleware);
  app.use(resolveTenant);
  // /api/v1 is the versioned alias of the same API (integrations should pin it); /api stays for existing clients.
  app.use(['/api/v1', '/api'], apiLimiter, apiRoutes);

  if (webDist) {
    // Source maps stay on the server (error tracking) and are never published.
    app.use((req, res, next) => (req.path.endsWith('.map') ? notFoundHandler(req, res) : next()));
    // Hashed build assets are immutable; index.html is always revalidated so new deploys show up.
    app.use('/assets', express.static(join(webDist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use(express.static(webDist, { index: false, maxAge: '1h' }));
    // Client-side routes (e.g. /clients/123) all load the single-page app.
    app.get(/^\/(?!api\/|socket\.io\/).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(join(webDist, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
