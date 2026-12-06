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
    return c.json(
      await pull(
        { db: services.db, userId: session.userId, sessionId: session.id, now: services.now },
        c.req.query(),
      ),
    );
  });

  app.post('/push', async (c) => {
    const session = requireSession(c);
    const body = await readJson(c);
    const response = await push(
      {
        db: services.db,
        userId: session.userId,
        sessionId: session.id,
        quotaBytes: services.config.quotaBytes,
        now: services.now,
        hooks: services.hooks,
      },
      body,
    );
    return c.json(response);
  });

  return app;
}
