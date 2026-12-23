const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  transaction_id: {
    type: String,
    required: true,
    unique: true,
    validate: (value) => value.trim().length > 0,
  },
  status: {
    type: String,
    required: true,
    enum: ['initiated', 'retrying', 'failed', 'succeeded'],
  },
  amount: {
    type: Number,
    required: true,
    min: 0,
    validate: Number.isFinite,
  },
  event_timestamp: {
    type: Date,
    required: true,
  },
}, {
  collection: 'transactions',
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  versionKey: false,
});

module.exports = mongoose.model('Transaction', transactionSchema);
