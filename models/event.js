const mongoose = require('mongoose');

const PAGE_SIZE = 25;

const eventSchema = new mongoose.Schema({
  transaction_id: { type: String, required: true },
  event: { type: String, required: true },
  status: { type: String, required: true },
  event_timestamp: { type: Date, required: true },
}, {
  collection: 'events',
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  versionKey: false,
});

const newestFirst = { created_at: -1, _id: -1 };
eventSchema.index(newestFirst);
eventSchema.index({ transaction_id: 1, ...newestFirst });

const Event = mongoose.model('Event', eventSchema);

async function initEventLog() {
  await Event.init();
}

async function appendEvent({ transaction_id, event, status, event_timestamp }, { session } = {}) {
  const entry = await new Event({ transaction_id, event, status, event_timestamp }).save({ session });
  return entry.toObject();
}

async function getEventPage(filters, requestedPage) {
  const total = await Event.countDocuments(filters);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requestedPage, pageCount);
  const entries = await Event.find(filters)
    .sort(newestFirst)
    .skip((page - 1) * PAGE_SIZE)
    .limit(PAGE_SIZE)
    .lean();

  return { entries, total, page, pageCount, pageSize: PAGE_SIZE };
}

module.exports = { appendEvent, getEventPage, initEventLog };
