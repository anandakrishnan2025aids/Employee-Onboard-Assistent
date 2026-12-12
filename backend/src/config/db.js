const dns = require('dns');
const mongoose = require('mongoose');
const env = require('./env');

async function connectDB(uri) {
  const mongoURI = uri || process.env.MONGODB_URI || process.env.MONGO_URI || env.mongodbUri;

  if (!mongoURI) {
    throw new Error('MONGODB_URI (or MONGO_URI) is missing');
  }

  mongoose.set('strictQuery', true);

  try {
    await mongoose.connect(mongoURI);
  } catch (err) {
    // On Windows with Node's c-ares resolver, mongodb+srv lookups can fail with querySrv ECONNREFUSED
    if (err.code === 'ECONNREFUSED' && err.syscall === 'querySrv') {
      dns.setServers(['8.8.8.8', '1.1.1.1']);
      await mongoose.connect(mongoURI);
    } else {
      throw err;
    }
  }

  return mongoose.connection;
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = { connectDB, disconnectDB };
