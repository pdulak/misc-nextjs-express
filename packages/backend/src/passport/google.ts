import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import { findUserByEmail } from "../lib/email-address";

export function createGoogleStrategy() {
  const clientID = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const callbackURL =
    process.env.GOOGLE_CALLBACK_URL || "http://localhost:3001/auth/google/callback";

  if (!clientID || !clientSecret) {
    return null;
  }

  return new GoogleStrategy(
    // state: true stores an anti-CSRF nonce in the session (blocks login CSRF via crafted callback links)
    { clientID, clientSecret, callbackURL, state: true },
    async (_accessToken, _refreshToken, profile, done) => {
      try {
        const email = profile.emails?.[0]?.value;
        if (!email || profile._json.email_verified !== true) {
          return done(null, false, { message: "No verified email from Google", email });
        }

        // Google login is only for existing accounts - never create users here
        const user = await findUserByEmail(email);
        if (!user) {
          return done(null, false, { message: "No account exists for this Google email", email });
        }
        if (!user.is_active) {
          return done(null, false, { message: "Account is not activated", email, userId: user.id });
        }

        return done(null, user);
      } catch (err) {
        return done(err as Error);
      }
    }
  );
}
