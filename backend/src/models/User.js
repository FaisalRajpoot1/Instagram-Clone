// backend/src/models/User.js
import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  password: { type: String }, // absent for OAuth users
  avatar: { type: String },
  bio: { type: String, default: "" },
  provider: { type: String, default: "local" }, // 'local' or 'google'
  googleId: { type: String },
  refreshTokens: [{ token: String, createdAt: { type: Date, default: Date.now } }],
  resetPasswordToken: String,
  resetPasswordExpires: Date,
}, { timestamps: true });

export default mongoose.model("User", userSchema);
