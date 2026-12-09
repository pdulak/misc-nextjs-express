import passport from "passport";
import { User } from "../models";
import { localStrategy } from "./local";
import { createGoogleStrategy } from "./google";

passport.use(localStrategy);

const googleStrategy = createGoogleStrategy();
if (googleStrategy) {
  passport.use(googleStrategy);
}

// Session holds the user id and session_version; bumping the version (password reset)
// logs the user out everywhere.
type SessionUser = { id: number; v: number } | number;

passport.serializeUser((user, done) => {
  const u = user as InstanceType<typeof User>;
  done(null, { id: u.id, v: u.session_version ?? 0 });
});

passport.deserializeUser(async (data: SessionUser, done) => {
  try {
    const id = typeof data === "number" ? data : data.id;
    const version = typeof data === "number" ? 0 : data.v;
    const user = await User.findByPk(id);
    // Deactivated, deleted or password-reset accounts lose their existing sessions
    const valid = user && user.is_active && (user.session_version ?? 0) === version;
    done(null, valid ? user : false);
  } catch (err) {
    done(err);
  }
});

export default passport;
