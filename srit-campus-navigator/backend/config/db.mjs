import mongoose from 'mongoose';

const DEFAULT_URI = 'mongodb://127.0.0.1:27017/srit_campus_navigator';

export async function connectMongoDB() {
  const uri = process.env.MONGODB_URI || DEFAULT_URI;
  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log(`[MongoDB] Connected successfully to ${uri}`);
    return true;
  } catch (err) {
    console.warn(`[MongoDB] Could not connect to ${uri}: ${err.message}`);
    console.warn('[MongoDB] Falling back to in-memory seed store until MongoDB is running.');
    return false;
  }
}

export function isMongoConnected() {
  return mongoose.connection.readyState === 1;
}
