import mongoose from "mongoose";

let connectionPromise = null;

const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (connectionPromise) {
    return connectionPromise;
  }

  try {
    mongoose.connection.on("connected", () => console.log("Database connected"));

    const uri = `${process.env.MONGODB_URI}/GPT`;
    connectionPromise = mongoose.connect(uri, {
      maxPoolSize: 10,
      minPoolSize: 2,
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      heartbeatFrequencyMS: 10000,
    });

    await connectionPromise;
    return mongoose.connection;
  } catch (error) {
    connectionPromise = null;
    console.log(error.message);
  }
};

export default connectDB;