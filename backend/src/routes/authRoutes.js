// backend/src/routes/authRoutes.js
import express from "express";
import passport from "passport";
import {
  register,
  login,
  refreshToken,
  logout,
  oauthSuccess,
  requestPasswordReset,
  resetPassword,
} from "../controllers/authController.js";

const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.post("/refresh", refreshToken);
router.post("/logout", logout);

// password reset
router.post("/request-reset", requestPasswordReset);
router.post("/reset", resetPassword);

// Google OAuth routes
router.get("/google", passport.authenticate("google", { scope: ["profile", "email"] }));
router.get("/google/callback", passport.authenticate("google", { session: false, failureRedirect: "/login" }), oauthSuccess);

export default router;
