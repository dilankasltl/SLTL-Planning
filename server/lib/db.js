import mongoose from 'mongoose';

const DEFAULT_MONGODB_URI =
  'mongodb+srv://savindudilanka9793_db_user:lsvpto7xS26wFa5q@cluster0.zb5fls5.mongodb.net/sltl_planning?retryWrites=true&w=majority';

let cached = globalThis.__sltlMongoose;
if (!cached) {
  cached = globalThis.__sltlMongoose = { conn: null, promise: null };
}

export async function connectDB() {
  if (cached.conn) {
    return cached.conn;
  }

  const uri = process.env.MONGODB_URI || DEFAULT_MONGODB_URI;

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 6000,
      })
      .then((m) => m);
  }

  try {
    cached.conn = await cached.promise;
  } catch (err) {
    cached.promise = null;
    throw err;
  }

  return cached.conn;
}
