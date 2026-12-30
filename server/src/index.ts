import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import { config, isProd, sheetsEnabled } from './config.js';
import { COLLECTIONS } from './db/schema.js';
import { Store } from './db/store.js';
import { LocalDriver } from './db/localDriver.js';
import { SheetsDriver } from './db/sheetsDriver.js';
import { attachSession } from './lib/auth.js';
import { HttpError } from './lib/http.js';
import { storeDefaults } from './lib/schedule.js';
import { dispatchDueReminders, refreshEventRows } from './lib/events.js';
import { authRouter } from './routes/auth.js';
import { publicRouter } from './routes/public.js';
import { playerRouter } from './routes/player.js';
import { teamsRouter } from './routes/teams.js';
import { adminRouter } from './routes/admin.js';
import { adminOpsRouter } from './routes/adminOps.js';
import { adminContentRouter } from './routes/adminContent.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      store: Store;
    }
  }
}

async function main(): Promise<void> {
  const driver = sheetsEnabled
    ? new SheetsDriver(config.sheetUrl, config.sheetSecret)
    : new LocalDriver(config.dataFile);
  const store = new Store(driver);
  await store.init(COLLECTIONS);
  await storeDefaults(store);
  await refreshEventRows(store);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (isProd) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });

  app.use((req, _res, next) => {
    req.store = store;
    next();
  });

  app.use(async (req, _res, next) => {
    try {
      await attachSession(store, req);
      next();
    } catch (error) {
      next(error);
    }
  });

  app.use('/api', publicRouter);

  // API routes that must never be cached by the browser or the service worker.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use('/api/auth', authRouter);
  app.use('/api/player/teams', teamsRouter);
  app.use('/api/player', playerRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/admin', adminOpsRouter);
  app.use('/api/admin', adminContentRouter);

  app.use('/api', (_req, _res, next) => {
    next(new HttpError(404, 'API route not found.', 'not_found'));
  });

  // Static client (built PWA) with SPA fallback.
  const clientDir = config.clientDir;
  const indexFile = path.join(clientDir, 'index.html');
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (req.path.startsWith('/api')) return next();
    next();
  });
  if (fs.existsSync(indexFile)) {
    app.use(express.static(clientDir, { index: false, maxAge: '1h', setHeaders: (res, filePath) => {
      const base = path.basename(filePath);
      if (base === 'sw.js' || base === 'manifest.webmanifest' || base === 'index.html') {
        res.setHeader('Cache-Control', 'no-cache');
      }
    } }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (path.extname(req.path)) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexFile);
    });
  } else {
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      res
        .status(503)
        .type('text/plain')
        .send('YT EVENT client bundle is not built yet. Run "npm run build" and restart the server.');
      next();
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
      return;
    }
    if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
      res.status(400).json({ error: 'The request body is not valid JSON.', code: 'bad_json' });
      return;
    }
    console.error('[yt-event] unexpected error', err);
    res.status(500).json({ error: 'Something went wrong on the server. Please try again.', code: 'server_error' });
  });

  // Server-side reminder dispatcher (notifications + event reminders).
  const tick = () => {
    dispatchDueReminders(store).catch((error) => console.error('[yt-event] reminder tick failed', error));
  };
  tick();
  const timer = setInterval(tick, 60_000);
  timer.unref?.();

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(
      `[yt-event] listening on 0.0.0.0:${config.port} — db=${sheetsEnabled ? 'google-sheets' : 'local-json'} client=${fs.existsSync(indexFile) ? 'built' : 'missing'}`,
    );
  });
  const shutdown = () => {
    clearInterval(timer);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((error) => {
  console.error('[yt-event] failed to start', error);
  process.exit(1);
});
