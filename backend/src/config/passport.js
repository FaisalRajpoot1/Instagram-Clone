// backend/src/config/passport.js
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import User from "../models/User.js";

export default function setupPassport() {
  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: process.env.GOOGLE_CALLBACK_URL,
      },
      async (accessToken, refreshToken, profile, done) => {
        try {
          const existing = await User.findOne({ googleId: profile.id });
          if (existing) return done(null, existing);
          // Or link by email if exists
          const userByEmail = await User.findOne({ email: profile.emails?.[0]?.value });
          if (userByEmail) {
            userByEmail.googleId = profile.id;
            userByEmail.provider = "google";
            await userByEmail.save();
            return done(null, userByEmail);
          }
          const user = await User.create({
            name: profile.displayName,
            email: profile.emails?.[0]?.value,
            provider: "google",
            googleId: profile.id,
            avatar: profile.photos?.[0]?.value,
          });
          done(null, user);
        } catch (err) {
          done(err, null);
        }
      }
    )
  );

  // These are not strictly required for JWT flows but kept for completeness:
  passport.serializeUser((user, done) => {
    done(null, user.id);
  });
  passport.deserializeUser(async (id, done) => {
    const user = await User.findById(id);
    done(null, user);
  });
}
