
import dotenv from "dotenv";
import mongoose from "mongoose";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import connectDB from "./config/db.js";
import User from "./models/User.js";

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

const createAdmin = async () => {
  try {
    if (
      !process.env.ADMIN_NAME ||
      !process.env.ADMIN_EMAIL ||
      !process.env.ADMIN_PASSWORD
    ) {
      throw new Error("Admin environment variables are missing.");
    }

    await connectDB();

    const email = process.env.ADMIN_EMAIL.toLowerCase().trim();

    const password = process.env.ADMIN_PASSWORD;

    if (password.length < 12) {
      throw new Error("Admin password must contain at least 12 characters.");
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const existingAccount = await User.findOne({ email });

    if (existingAccount) {
      if (existingAccount.authProvider === "google") {
        throw new Error("This email belongs to a Google account. Use a separate email for the administrator account.");
      }

      existingAccount.role = "admin";
      existingAccount.password = hashedPassword;
      existingAccount.isActive = true;
      await existingAccount.save();
      console.log("Existing account promoted to administrator; password reset from ADMIN_PASSWORD.");
      return;
    }

    await User.create({
      name: process.env.ADMIN_NAME,
      email,
      password: hashedPassword,
      role: "admin",
      isActive: true,
    });

    console.log("SentinelX administrator created successfully!");
  } catch (error) {
    console.error("Admin creation failed:", error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

createAdmin();
