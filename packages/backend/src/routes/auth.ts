import { Router } from "express";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import passport from "passport";
import { User, UserPermission, Permission, FeatureFlag } from "../models";
import { isAuthenticated } from "../middleware/auth";
import { sendActivationEmail, sendPasswordResetEmail } from "../lib/email";
import { grantUserPermission, PERMISSIONS } from "../lib/permissions";
import { normalizeEmail, findUserByEmail } from "../lib/email-address";
import { passwordProblem } from "../lib/password";
import { logLoginAttempt } from "../lib/login-log";

const router: Router = Router();

const RESET_LINK_MINUTES = 5;

router.post("/register", async (req, res) => {
  try {
    const flags = await FeatureFlag.findOne();
    if (!flags?.registrationActive) {
      return res.status(403).json({ message: "Registration is currently disabled" });
    }

    const { name, password } = req.body;
    const email = normalizeEmail(req.body.email);
    if (!email) {
      return res.status(400).json({ message: "Valid email is required" });
    }
    const passwordError = passwordProblem(password);
    if (passwordError) {
      return res.status(400).json({ message: passwordError });
    }

    const existing = await findUserByEmail(email);
    if (existing) {
      return res.status(400).json({ message: "Email already registered" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const activationHash = crypto.randomBytes(32).toString("hex");
    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      is_active: false,
      activation_hash: activationHash,
    });
    await grantUserPermission(user.id);

    await sendActivationEmail(email, activationHash);

    res.status(201).json({
      message: "Registration successful. Please check your email to activate your account.",
    });
  } catch (err) {
    console.error("Registration error:", err);
    res.status(500).json({ message: "Registration failed" });
  }
});

router.post("/activate", async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) {
      return res.status(400).json({ message: "Token is required" });
    }

    const user = await User.findOne({ where: { activation_hash: token } });
    if (!user) {
      return res.status(400).json({ message: "Invalid activation token" });
    }

    await user.update({ is_active: true, activation_hash: null });
    res.json({ message: "Account activated successfully" });
  } catch {
    res.status(500).json({ message: "Activation failed" });
  }
});

router.post("/forgot-password", async (req, res) => {
  try {
    const flags = await FeatureFlag.findOne();
    if (!flags?.forgotPasswordActive) {
      return res.status(403).json({ message: "Password reset is currently disabled" });
    }

    const email = normalizeEmail(req.body.email);
    const user = email ? await findUserByEmail(email) : null;

    // Always return success to avoid leaking whether the email exists
    if (!user) {
      return res.json({ message: "If that email exists, a reset link has been sent." });
    }

    const resetHash = crypto.randomBytes(32).toString("hex");
    await user.update({
      reset_hash: resetHash,
      reset_expires_at: new Date(Date.now() + RESET_LINK_MINUTES * 60 * 1000),
    });
    await sendPasswordResetEmail(user.email as string, resetHash);

    res.json({ message: "If that email exists, a reset link has been sent." });
  } catch {
    res.status(500).json({ message: "Failed to process request" });
  }
});

router.post("/reset-password", async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token || typeof token !== "string") {
      return res.status(400).json({ message: "Token is required" });
    }
    const passwordError = passwordProblem(password);
    if (passwordError) {
      return res.status(400).json({ message: passwordError });
    }

    const user = await User.findOne({ where: { reset_hash: token } });
    // Fail closed: a missing or unparsable expiry counts as expired
    const expiresAt = user?.reset_expires_at ? new Date(user.reset_expires_at).getTime() : NaN;
    if (!user || !(expiresAt > Date.now())) {
      if (user) await user.update({ reset_hash: null, reset_expires_at: null });
      return res.status(400).json({ message: "Invalid or expired reset token" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    // Bumping session_version logs the account out of every existing session
    await user.update({
      password: hashedPassword,
      reset_hash: null,
      reset_expires_at: null,
      session_version: (user.session_version ?? 0) + 1,
    });
    res.json({ message: "Password reset successfully" });
  } catch {
    res.status(500).json({ message: "Password reset failed" });
  }
});

router.post("/login", (req, res, next) => {
  passport.authenticate(
    "local",
    (err: Error | null, user: InstanceType<typeof User> | false, info: { message: string; userId?: number }) => {
      if (err) return next(err);
      if (!user) {
        const message = info?.message || "Login failed";
        logLoginAttempt(req, { method: "password", success: false, userId: info?.userId, email: req.body?.email, reason: message });
        return res.status(401).json({ message });
      }

      req.login(user, (err) => {
        if (err) return next(err);
        logLoginAttempt(req, { method: "password", success: true, userId: user.id, email: user.email });
        return res.json({
          id: user.id,
          name: user.name,
          email: user.email,
        });
      });
    }
  )(req, res, next);
});

router.get(
  "/google",
  passport.authenticate("google", { scope: ["profile", "email"] })
);

router.get("/google/callback", (req, res, next) => {
  const websiteUrl = process.env.WEBSITE_URL || "http://localhost:3000";
  passport.authenticate(
    "google",
    (
      err: Error | null,
      user: InstanceType<typeof User> | false,
      info?: { message?: string; email?: string; userId?: number }
    ) => {
      if (err) return next(err);
      if (!user) {
        const message = info?.message || "Google login failed";
        logLoginAttempt(req, { method: "google", success: false, email: info?.email, userId: info?.userId, reason: message });
        return res.redirect(`${websiteUrl}/login?error=${encodeURIComponent(message)}`);
      }
      req.login(user, (loginErr) => {
        if (loginErr) return next(loginErr);
        logLoginAttempt(req, { method: "google", success: true, userId: user.id, email: user.email });
        res.redirect(websiteUrl);
      });
    }
  )(req, res, next);
});

router.post("/logout", (req, res) => {
  req.logout((err) => {
    if (err) {
      return res.status(500).json({ message: "Logout failed" });
    }
    res.json({ message: "Logged out" });
  });
});

router.get("/me", isAuthenticated, async (req, res) => {
  try {
    const user = req.user as InstanceType<typeof User>;
    const userPermissions = await UserPermission.findAll({
      where: { userId: user.id },
      include: [{ model: Permission }],
    });
    const permissions = userPermissions
      .map((up: any) => up.Permission?.code)
      .filter(Boolean);
    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      permissions,
    });
  } catch {
    res.status(500).json({ message: "Failed to fetch user" });
  }
});

router.put("/profile", isAuthenticated, async (req, res) => {
  try {
    const user = req.user as InstanceType<typeof User>;
    // Email is fixed here: Google login matches accounts by email, so only an admin changes it
    const { name } = req.body;
    await user.update({ name });
    res.json({ id: user.id, name: user.name, email: user.email });
  } catch {
    res.status(500).json({ message: "Failed to update profile" });
  }
});

// Who to contact about account changes (shown on the profile page)
router.get("/admin-contacts", isAuthenticated, async (_req, res) => {
  try {
    const adminPermission = await Permission.findOne({ where: { code: PERMISSIONS.ADMIN } });
    const links = adminPermission
      ? await UserPermission.findAll({ where: { permissionId: adminPermission.id }, attributes: ["userId"] })
      : [];
    const admins = await User.findAll({
      attributes: ["email"],
      where: { id: links.map((l) => l.userId), is_active: true },
      order: [["id", "ASC"]],
      limit: 3,
    });
    res.json(admins.map((a) => a.email).filter(Boolean));
  } catch {
    res.status(500).json({ message: "Failed to fetch admin contacts" });
  }
});

router.put("/change-password", isAuthenticated, async (req, res) => {
  try {
    const user = req.user as InstanceType<typeof User>;
    const { currentPassword, newPassword } = req.body;
    const passwordError = passwordProblem(newPassword);
    if (passwordError) {
      return res.status(400).json({ message: passwordError });
    }
    if (typeof currentPassword !== "string") {
      return res.status(400).json({ message: "Current password is required" });
    }

    if (!user.password) {
      return res.status(400).json({ message: "Account uses external login" });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: "Current password is incorrect" });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await user.update({ password: hashedPassword });
    res.json({ message: "Password changed successfully" });
  } catch {
    res.status(500).json({ message: "Failed to change password" });
  }
});

export default router;
