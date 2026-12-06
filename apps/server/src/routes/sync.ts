import { Hono } from 'hono';
import type { AppEnv, Services } from '../context.ts';
import { readJson } from '../http.ts';
import { requireSession, sessionLoader } from '../auth/session.ts';
import { syncRateLimit } from '../rate-limit.ts';
import { pull } from '../sync/pull.ts';
import { push } from '../sync/push.ts';

/** `/api/sync/*` (ARCHITECTURE §8.2, §9.3, §9.4). */
export function syncRoutes(services: Services): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.use('*', sessionLoader(services), syncRateLimit(services));

  app.get('/pull', async (c) => {
    const session = requireSession(c);
    return c.json(await pull(services.db, session.userId, c.req.query()));
  });

  app.post('/push', async (c) => {
    const session = requireSession(c);
    const body = await readJson(c);
    const response = await push(
      {
        db: services.db,
        userId: session.userId,
        quotaBytes: services.config.quotaBytes,
        now: services.now(),
      },
      body,
    );
    return c.json(response);
  });

  return app;
}
