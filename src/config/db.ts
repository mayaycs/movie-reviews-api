import os from 'os';
import mongoose from 'mongoose';

export async function connectDB(uri: string): Promise<typeof mongoose> {
  mongoose.set('strictQuery', true);
  return mongoose.connect(uri, {
    // The MongoDB driver (v7.9+) loads `os` via dynamic import() to build its
    // handshake metadata. Jest's VM sandbox rejects dynamic import(), which
    // makes the handshake fail ("Missing required sub-document 'driver'").
    // Supplying the adapter explicitly works everywhere.
    runtimeAdapters: { os },
  });
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
}
