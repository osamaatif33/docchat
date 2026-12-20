import mongoose from 'mongoose';
import { config } from './config.js';

mongoose.set('strictQuery', true);

export async function connectDb(uri = config.mongoUri) {
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 8000,
    maxPoolSize: 10,
  });
  return mongoose.connection;
}

export async function disconnectDb() {
  await mongoose.connection.close();
}

export function dbState() {
  return mongoose.connection.readyState; // 1 = connected
}
