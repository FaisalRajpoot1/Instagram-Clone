// backend/src/controllers/authController.js
import bcrypt from "bcrypt";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { generateAccessToken, generateRefreshToken } from "../utils/generateTokens.js";
import { sendResetEmail } from "../utils/emailService.js";

const COOKIE_OPTIONS = {
  httpOnly: true,
  // secure: true, // enable in production (HTTPS)
  sameSite: "lax",
  domain: process.env.COOKIE_DOMAIN || undefined,
  maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
};

export const register = async (req, res) => {
  const { name, email, password } = req.body;
  try {
    if (!name || !email || !password) return res.status(400).json({ message: "Missing fields" });
    const existing = await User.findOne({ email });
    if (existing) return res.status(400).json({ message: "Email already in use" });

    const salt = await bcrypt.genSalt(10);
    const hashed = await bcrypt.hash(password, salt);

    const user = await User.create({ name, email, password: hashed, provider: "local" });

    const accessToken = generateAccessToken({ id: user._id });
    const refreshToken = generateRefreshToken({ id: user._id });

    user.refreshTokens.push({ token: refreshToken });
    await user.save();

    // Set refresh token as httpOnly cookie
    res.cookie("refreshToken", refreshToken, COOKIE_OPTIONS);

    res.json({
      user: { id: user._id, name: user.name, email: user.email, avatar: user.avatar },
      accessToken,
    });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

export const login = async (req, res) => {
  const { email, password } = req.body;
  try {
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ message: "Invalid credentials" });

    // if OAuth only user
    if (user.provider !== "local") return res.status(400).json({ message: `Use ${user.provider} login` });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(400).json({ message: "Invalid credentials" });

    const accessToken = generateAccessToken({ id: user._id });
    const refreshToken = generateRefreshToken({ id: user._id });

    user.refreshTokens.push({ token: refreshToken });
    await user.save();

    res.cookie("refreshToken", refreshToken, COOKIE_OPTIONS);

    res.json({
      user: { id: user._id, name: user.name, email: user.email, avatar: user.avatar },
      accessToken,
    });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};

export const refreshToken = async (req, res) => {
  try {
    const token = req.cookies?.refreshToken;
    if (!token) return res.status(401).json({ message: "No refresh token" });

    const payload = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    const user = await User.findById(payload.id);
    if (!user) return res.status(401).json({ message: "User not found" });

    // check token exists in DB
    const tokenExists = user.refreshTokens.some(rt => rt.token === token);
    if (!tokenExists) return res.status(401).json({ message: "Invalid refresh token" });

    const accessToken = generateAccessToken({ id: user._id });
    // optionally rotate refresh tokens:
    const newRefresh = generateRefreshToken({ id: user._id });
    user.refreshTokens = user.refreshTokens.filter(rt => rt.token !== token);
    user.refreshTokens.push({ token: newRefresh });
    await user.save();

    res.cookie("refreshToken", newRefresh, COOKIE_OPTIONS);
    res.json({ accessToken });
  } catch (err) {
    return res.status(401).json({ message: "Refresh token invalid or expired", error: err.message });
  }
};

export const logout = async (req, res) => {
  try {
    const token = req.cookies?.refreshToken;
    if (token) {
      const payload = jwt.decode(token);
      if (payload) {
        await User.findByIdAndUpdate(payload.id, { $pull: { refreshTokens: { token } } });
      }
    }
    res.clearCookie("refreshToken", { domain: process.env.COOKIE_DOMAIN || undefined, httpOnly: true });
    res.json({ message: "Logged out" });
  } catch (err) {
    res.status(500).json({ message: "Error logging out" });
  }
};

// Google OAuth success handler: issue tokens and redirect with access token or set cookie
export const oauthSuccess = async (req, res) => {
  // passport sets req.user
  const user = req.user;
  const accessToken = generateAccessToken({ id: user._id });
  const refreshToken = generateRefreshToken({ id: user._id });

  user.refreshTokens.push({ token: refreshToken });
  await user.save();

  // set cookie then redirect to frontend
  res.cookie("refreshToken", refreshToken, COOKIE_OPTIONS);

  // Option A: redirect with access token (less secure)
  // return res.redirect(`${process.env.FRONTEND_URL}/oauth-success?accessToken=${accessToken}`);

  // Option B: redirect to frontend and frontend will call refresh endpoint to get access token
  return res.redirect(`${process.env.FRONTEND_URL}/oauth-success`);
};

// Password reset request
export const requestPasswordReset = async (req, res) => {
  const { email } = req.body;
  try {
    const user = await User.findOne({ email });
    if (!user) return res.status(200).json({ message: "If that email exists you'll receive instructions" });

    const token = crypto.randomBytes(32).toString("hex");
    const hashedToken = crypto.createHash("sha256").update(token).digest("hex");

    user.resetPasswordToken = hashedToken;
    user.resetPasswordExpires = Date.now() + 1000 * 60 * 60; // 1 hour
    await user.save();

    const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${token}&id=${user._id}`;

    await sendResetEmail(user.email, resetUrl);

    res.json({ message: "Password reset email sent" });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};

export const resetPassword = async (req, res) => {
  const { token, id } = req.query;
  const { password } = req.body;
  try {
    if (!token || !id) return res.status(400).json({ message: "Invalid request" });

    const hashedToken = crypto.createHash("sha256").update(token).digest("hex");
    const user = await User.findOne({
      _id: id,
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { $gt: Date.now() },
    });
    if (!user) return res.status(400).json({ message: "Invalid or expired token" });

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(password, salt);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;

    // clear all refresh tokens (force logout)
    user.refreshTokens = [];
    await user.save();

    res.json({ message: "Password has been reset" });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};
