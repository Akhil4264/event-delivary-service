const { recordPaymentEvent, statusPriority } = require('../payment-events');
const { sendError } = require('../request-logs');

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const secret = process.env.WEBHOOK_SECRET;

function authorizeWebhook(req, res, next) {
  if (!secret?.trim()) {
    return sendError(res, 503, 'Webhook authentication is unavailable');
  }

  if (req.get('X-Webhook-Secret') !== secret) {
    return sendError(res, 401, 'Invalid webhook secret');
  }

  next();
}

function parseTimestamp(value) {
  if (typeof value !== 'string' || !ISO_TIMESTAMP.test(value)) {
    return null;
  }

  const timestamp = new Date(value);
  const calendarDate = value.slice(0, 10);
  if (!Number.isFinite(timestamp.getTime()) || new Date(calendarDate).toISOString().slice(0, 10) !== calendarDate) {
    return null;
  }

  return timestamp;
}

async function receiveEvent(req, res) {
  const { transaction_id, event = 'payment.updated', status, amount, event_timestamp } = req.body ?? {};
  if (typeof transaction_id !== 'string' || !transaction_id.trim()) {
    return sendError(res, 400, 'transaction_id must be a non-empty string');
  }
  res.locals.transactionId = transaction_id;

  if (typeof event !== 'string' || !event.trim()) {
    return sendError(res, 400, 'event must be a non-empty string');
  }
  if (!statusPriority.has(status)) {
    return sendError(res, 400, 'status must be initiated, retrying, failed, or succeeded');
  }
  res.locals.eventStatus = status;

  if (!Number.isFinite(amount) || amount < 0) {
    return sendError(res, 400, 'amount must be a non-negative finite number');
  }

  const timestamp = parseTimestamp(event_timestamp);
  if (!timestamp) {
    return sendError(res, 400, 'event_timestamp must be an ISO 8601 date-time with a time zone');
  }

  try {
    await recordPaymentEvent({ transaction_id, event, status, amount, event_timestamp: timestamp });
    return res.json({ ok: true });
  } catch (error) {
    return sendError(res, 500, 'Could not record payment event', error);
  }
}

function respondToBodyError(error, _req, res, next) {
  if (error.status >= 400 && error.status < 500) {
    const message = error.status === 413 ? 'Request body is too large' : 'Invalid JSON request body';
    return sendError(res, error.status, message, error);
  }
  next(error);
}

module.exports = { authorizeWebhook, receiveEvent, respondToBodyError };
