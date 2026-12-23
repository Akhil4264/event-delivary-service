const mongoose = require('mongoose');

const mongoUri = process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/webhook_delivery';

function connectDatabase() {
  return mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 3000,
    bufferCommands: false,
  });
}

async function pingDatabase() {
  await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 3000 });
}

module.exports = { connectDatabase, pingDatabase };
