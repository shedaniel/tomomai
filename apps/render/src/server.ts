import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';

import { logger } from './lib/logger';
import { getRequestId, withLogContext } from './lib/request-logger';
import { verifyRenderToken, verifyDiscordDeliveryToken, isExpired, type RenderMessage } from './token';
import { renderOutcomeFor } from './routes/dispatch';
import { outcomeToResponse } from './render-route';
import { handleDiscordRender } from './routes/discord';

const SECRET: string = (() => {
  const s = process.env.RENDER_TOKEN_SECRET;
  if (!s) throw new Error('RENDER_TOKEN_SECRET is required');
  return s;
})();
const PORT = Number(process.env.PORT ?? 8080);
const isProd = process.env.NODE_ENV === 'production';

const app = new Hono<{ Variables: { requestId: string } }>();

// Every line logged while handling a request, from any logger, carries its
// route and requestId (see docs/LOGGING.md).
app.use(async (c, next) => {
  const requestId = getRequestId(c.req.raw);
  c.set('requestId', requestId);
  await withLogContext({ route: c.req.path, requestId }, next);
});

// The web download button does `fetch(/img).blob()` cross-origin (apps/main →
// render), so the response needs CORS. /img is token-gated and uses no cookies,
// so a permissive origin is fine; set CORS_ORIGIN to lock it to the site origin.
const corsOrigin = process.env.CORS_ORIGIN ?? '*';
app.use('/img', cors({ origin: corsOrigin }));

app.get('/health', (c) => c.json({ ok: true }));

/**
 * Verify a token (HMAC signature + version + expiry) and decode the binary
 * payload into a RenderMessage. Shared by /img and /discord/render.
 */
function verifyAndDecode(token: string, requestId: string): { ok: true; message: RenderMessage } | { ok: false; response: Response } {
  const verified = verifyRenderToken(token, SECRET);
  if (!verified.ok) {
    // bad-signature / malformed / unsupported-version → all 401.
    // (expiry is checked separately below → 410.)
    logger.warn({ reason: verified.reason }, 'Token rejected');
    return {
      ok: false,
      response: Response.json(
        { error: `Invalid token: ${verified.reason}`, requestId },
        { status: 401 },
      ),
    };
  }

  if (isExpired(verified.message.header.exp)) {
    logger.warn('Token expired');
    return {
      ok: false,
      response: Response.json(
        { error: 'Invalid token: expired', requestId },
        { status: 410 },
      ),
    };
  }

  return { ok: true, message: verified.message };
}

// Web delivery: render and return the webp (apps/main 302s here with the token
// carrying the full render payload — no DB access needed).
app.get('/img', async (c) => {
  const requestId = c.get('requestId');
  const token = c.req.query('t');
  if (!token) {
    return c.json({ error: 'Missing token', requestId }, 400);
  }

  const decoded = verifyAndDecode(token, requestId);
  if (!decoded.ok) {
    return decoded.response;
  }

  // Profiling is dev-only (it logs a full span tree to stdout).
  const profile = !isProd && c.req.query('profile') === '1';
  const outcome = await renderOutcomeFor(decoded.message, { requestId, profile });
  return outcomeToResponse(outcome, requestId);
});

// Discord delivery: render and upload the interaction followup directly to
// Discord (keeps the image bytes off Vercel). apps/main signs the render token
// and the Discord target together into one delivery token, so no target field
// arrives unsigned and a user-facing /img token alone is not accepted here.
app.post('/discord/render', async (c) => {
  const requestId = c.get('requestId');

  let body: { d?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body', requestId }, 400);
  }
  if (typeof body?.d !== 'string' || !body.d) {
    return c.json({ error: 'Missing delivery token', requestId }, 400);
  }

  const delivery = verifyDiscordDeliveryToken(body.d, SECRET);
  if (!delivery.ok) {
    logger.warn({ reason: delivery.reason }, 'Discord delivery token rejected');
    return c.json({ error: `Invalid delivery token: ${delivery.reason}`, requestId }, 401);
  }

  const decoded = verifyAndDecode(delivery.delivery.renderToken, requestId);
  if (!decoded.ok) {
    return decoded.response;
  }

  try {
    const result = await handleDiscordRender(decoded.message, delivery.delivery, requestId);
    return c.json(result.body, result.status as never);
  } catch (error) {
    logger.error({ err: error }, 'Discord render/upload failed');
    return c.json({ error: 'Discord render failed', requestId }, 500);
  }
});

serve({ fetch: app.fetch, port: PORT }, (info) => {
  logger.info({ port: info.port }, 'Render service listening');
});
