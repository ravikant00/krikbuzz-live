import mongoose from 'mongoose';
import { logger } from './logger.js';

let transactionsSupported = null;

export async function connectDB(uri) {
  if (!uri) {
    throw new Error('MONGODB_URI is required to connect to MongoDB.');
  }

  mongoose.set('strictQuery', true);

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 20,
  });

  transactionsSupported = await detectTransactionsSupport();
  logger.info('MongoDB connected', {
    dbName: mongoose.connection.name,
    transactionsSupported,
  });

  return mongoose.connection;
}

async function detectTransactionsSupport() {
  try {
    const admin = mongoose.connection.db?.admin();
    if (!admin) return false;
    const hello = await admin.command({ hello: 1 });
    return Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch {
    return false;
  }
}

export function supportsTransactions() {
  return transactionsSupported === true;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    transactionsSupported = null;
    logger.info('MongoDB disconnected');
  }
}

export function isDBConnected() {
  return mongoose.connection.readyState === 1;
}
