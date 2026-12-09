import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import { User } from "../models";

export function createGoogleStrategy() {
  const clientID = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const callbackURL =
    process.env.GOOGLE_CALLBACK_URL || "http://localhost:3001/auth/google/callback";

  if (!clientID || !clientSecret) {
    return null;
  }

  return new GoogleStrategy(
    { clientID, clientSecret, callbackURL },
    async (_accessToken, _refreshToken, profile, done) => {
      try {
        const email = profile.emails?.[0]?.value;
        if (!email || profile._json.email_verified === false) {
          return done(null, false, { message: "No verified email from Google" });
        }

        // Google login is only for existing accounts - never create users here
        const user = await User.findOne({ where: { email } });
        if (!user) {
          return done(null, false, { message: "No account exists for this Google email" });
        }
        if (!user.is_active) {
          return done(null, false, { message: "Account is not activated" });
        }

        return done(null, user);
      } catch (err) {
        return done(err as Error);
      }
    }
  );
}
