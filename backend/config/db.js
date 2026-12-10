
import mongoose from "mongoose";
import dns from "node:dns";

const DNS_SERVERS = ["8.8.8.8", "1.1.1.1"];

dns.setServers(DNS_SERVERS);

const connectDB = async () => {
  try {
    const mongoUri =
      process.env.MONGODB_URI || process.env.MONGO_URI;

    if (!mongoUri) {
      throw new Error(
        "MongoDB URI is missing. Check MONGODB_URI or MONGO_URI in backend/.env"
      );
    }

    await mongoose.connect(mongoUri);

    console.log("MongoDB Connected Successfully");
  } catch (error) {
    console.error("MongoDB Connection Failed:", error.message);
    throw error;
  }
};

export default connectDB;
