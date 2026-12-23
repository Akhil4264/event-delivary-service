const Transaction = require('./models/transaction');
const Conflict = require('./models/conflict');
const { appendEvent, initEventLog } = require('./models/event');
const { sseClients, removeSseClient } = require('./sse-clients');

const statusPriority = new Map([
  ['initiated', 1],
  ['retrying', 2],
  ['failed', 3],
  ['succeeded', 3],
]);

async function recordConflict(earlier, next, session) {
  await new Conflict({ 
    transaction_id: earlier.transaction_id,
    earlier_status: earlier.status,
    next_status: next.status,
    earlier_event_timestamp: earlier.event_timestamp,
    next_event_timestamp: next.event_timestamp,
  }).save({ session });
}

async function applyPaymentEvent(incoming, session) {
  const { transaction_id, status, amount, event_timestamp } = incoming;
  const current = await Transaction.findOne({ transaction_id }).session(session);

  if (!current) {
    await new Transaction({ transaction_id, status, amount, event_timestamp }).save({ session });
  } else {
    const incomingPriority = statusPriority.get(status);
    const currentPriority = statusPriority.get(current.status);
    const samePriority = incomingPriority === currentPriority;
    const incomingIsEarlier = event_timestamp < current.event_timestamp;

    if (samePriority && status !== current.status) {
      const [earlier, next] = incomingIsEarlier ? [incoming, current] : [current, incoming];
      await recordConflict(earlier, next, session);
    }

    if (incomingPriority > currentPriority || (samePriority && incomingIsEarlier)) {
      current.status = status;
      current.event_timestamp = event_timestamp;
      await current.save({ session });
    }
  }

  return appendEvent(incoming, { session });
}

async function recordPaymentEvent(incoming) {
  await Promise.all([Transaction.init(), Conflict.init(), initEventLog()]);

  const run = () => Transaction.db.transaction((session) => applyPaymentEvent(incoming, session));
  let savedEvent;
  try {
    savedEvent = await run();
  } catch (error) {
    if (error.code !== 11000 || error.keyPattern?.transaction_id !== 1) {
      throw error;
    }

    // A concurrent first event inserted this transaction. Read it in a fresh snapshot.
    savedEvent = await run();
  }

  const message = `data: ${JSON.stringify(savedEvent)}\n\n`;
  for (const client of sseClients) {
    if (client.destroyed || client.writableEnded) {
      removeSseClient(client);
      continue;
    }

    try {
      client.write(message);
    } catch (error) {
      removeSseClient(client);
      client.destroy();
      console.error('Could not send payment event to SSE client:', error.name, error.code ?? '');
    }
  }
}

module.exports = { recordPaymentEvent, statusPriority };
