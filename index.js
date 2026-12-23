const path = require('node:path');
const { once } = require('node:events');

try {
  process.loadEnvFile(path.join(__dirname, '.env'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const express = require('express');
const { connectDatabase, pingDatabase } = require('./db');
const { getEventPage } = require('./models/event');
const { authorizeWebhook, receiveEvent, respondToBodyError } = require('./routes/events');
const { describeError, logRequestErrors, handleRequestError } = require('./request-logs');
const { addSseClient, removeSseClient } = require('./sse-clients');

const app = express();
const port = Number(process.env.PORT ?? 3000);

app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'ejs');
app.use(logRequestErrors);

app.get('/', (_req, res) => {
  res.render('home');
});

app.get('/health', async (_req, res) => {
  if (!process.env.WEBHOOK_SECRET?.trim()) {
    res.locals.failure = { reason: 'WEBHOOK_SECRET is not configured' };
    return res.status(503).json({ status: 'unavailable' });
  }

  try {
    await pingDatabase();
    return res.json({ status: 'ok' });
  } catch (error) {
    res.locals.failure = { reason: 'Database health check failed', error };
    return res.status(503).json({ status: 'unavailable' });
  }
});

app.get('/analytics', async (req, res) => {
  const filters = {};
  for (const field of ['transaction_id', 'event', 'status']) {
    const value = req.query[field];
    if (typeof value === 'string' && value.trim()) {
      filters[field] = value;
    }
  }

  const pageParam = req.query.page;
  const pageNumber = typeof pageParam === 'string' && /^\d+$/.test(pageParam)
    ? Number(pageParam)
    : 1;
  const requestedPage = Number.isSafeInteger(pageNumber) && pageNumber > 0 ? pageNumber : 1;

  function pageUrl(page) {
    const params = new URLSearchParams(filters);
    params.set('page', page);
    return `/analytics?${params}`;
  }

  let result;
  try {
    result = await getEventPage(filters, requestedPage);
  } catch (error) {
    res.locals.failure = { reason: 'Could not load the event log', error };
    return res.status(503).render('analytics', { filters, result: null });
  }

  res.render('analytics', { filters, result, pageUrl });
});

app.get('/api/sse', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });

  if (req.method === 'HEAD') return res.end();

  addSseClient(res);
  res.once('close', () => {
    removeSseClient(res);
  });

  res.write(': connected\n\n');
});

app.post(
  '/events',
  authorizeWebhook,
  express.json(),
  receiveEvent,
  respondToBodyError,
);

app.use(handleRequestError);

function logStartupError(error) {
  console.error(JSON.stringify({
    timestamp: new Date().toISOString(),
    event: 'startup.error',
    reason: 'Could not start webhook service',
    error: describeError(error),
  }));
  process.exitCode = 1;
}

async function start() {
  const database = await connectDatabase();
  try {
    const server = app.listen(port);
    await once(server, 'listening');
    console.log(`Webhook service listening on port ${server.address().port}`);
  } catch (error) {
    logStartupError(error);
    await database.disconnect();
  }
}

start().catch(logStartupError);
