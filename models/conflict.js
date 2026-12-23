const mongoose = require('mongoose');

const conflictSchema = new mongoose.Schema({
  transaction_id: { type: String, required: true, index: true },
  earlier_status: { type: String, required: true },
  next_status: { type: String, required: true },
  earlier_event_timestamp: { type: Date, required: true },
  next_event_timestamp: { type: Date, required: true },
}, {
  collection: 'conflicts',
  versionKey: false,
});

module.exports = mongoose.model('Conflict', conflictSchema);
