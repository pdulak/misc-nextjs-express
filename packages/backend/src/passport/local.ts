import { Strategy as LocalStrategy } from "passport-local";
import bcrypt from "bcryptjs";
import { findUserByEmail } from "../lib/email-address";

export const localStrategy = new LocalStrategy(
  { usernameField: "email" },
  async (email, password, done) => {
    try {
      const user = typeof email === "string" ? await findUserByEmail(email.trim()) : null;
      if (!user || !user.password) {
        return done(null, false, { message: "Invalid email or password" });
      }

      // userId is only for the login log; the client sees the message alone
      if (!user.is_active) {
        return done(null, false, { message: "Account is not activated", userId: user.id } as never);
      }

      const isMatch = await bcrypt.compare(password, user.password);
      if (!isMatch) {
        return done(null, false, { message: "Invalid email or password", userId: user.id } as never);
      }

      return done(null, user);
    } catch (err) {
      return done(err);
    }
  }
);
