const { randomUUID } = require('node:crypto');
const { STATUS_CODES } = require('node:http');

const sensitiveValues = [process.env.WEBHOOK_SECRET, process.env.MONGODB_URI].filter(Boolean);

function safeText(value) {
  if (typeof value !== 'string') return undefined;

  for (const sensitive of sensitiveValues) {
    value = value.replaceAll(sensitive, '[redacted]');
  }
  return value.replace(/mongodb(?:\+srv)?:\/\/[^\s'"]+/gi, '[MongoDB URI]').slice(0, 500);
}

function describeError(error) {
  if (!error) return undefined;

  return {
    name: error.name,
    code: error.code ?? error.cause?.code,
    code_name: error.codeName,
    type: error.type,
    // Express body parsing errors may include part of the request body in their message.
    message: error.type ? undefined : safeText(error.message),
  };
}

function logRequestErrors(req, res, next) {
  const requestId = randomUUID();
  const started = performance.now();
  res.set('X-Request-Id', requestId);

  res.once('close', () => {
    const completed = res.writableFinished;
    const failure = res.locals.failure;
    const streamClosedNormally = res.get('Content-Type')?.startsWith('text/event-stream') && !failure;
    if (res.statusCode < 400 && (completed || streamClosedNormally)) return;

    const log = JSON.stringify({
      timestamp: new Date().toISOString(),
      event: completed ? 'http.error' : 'http.aborted',
      request_id: requestId,
      method: req.method,
      path: safeText(req.route?.path ?? req.path),
      status: res.headersSent ? res.statusCode : undefined,
      duration_ms: Math.round(performance.now() - started),
      transaction_id: safeText(res.locals.transactionId),
      event_status: res.locals.eventStatus,
      reason: failure?.reason ?? (completed ? STATUS_CODES[res.statusCode] : 'Connection closed before the response finished'),
      error: describeError(failure?.error),
    });

    if (res.statusCode >= 500) console.error(log);
    else console.warn(log);
  });

  next();
}

function sendError(res, status, reason, error) {
  res.locals.failure = { reason, error };
  return res.status(status).json({ error: reason });
}

function handleRequestError(error, _req, res, next) {
  const status = error.status >= 400 && error.status < 600 ? error.status : 500;
  const reason = STATUS_CODES[status] ?? 'Request failed';
  if (res.headersSent) {
    res.locals.failure = { reason, error };
    return next(error);
  }
  return sendError(res, status, reason, error);
}

module.exports = { describeError, logRequestErrors, sendError, handleRequestError };
