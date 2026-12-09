import { Router } from "express";
import bcrypt from "bcryptjs";
import { User, Permission, UserPermission } from "../models";
import { isAuthenticated, hasPermission } from "../middleware/auth";
import sequelize from "../config/database";
import { grantUserPermission, PERMISSIONS, currentUserId, PERMISSION_NAMES } from "../lib/permissions";
import { passwordProblem } from "../lib/password";
import { normalizeEmail, findUserByEmail } from "../lib/email-address";

const router: Router = Router();

const KNOWN_CODES = Object.keys(PERMISSION_NAMES);

/** Number of active accounts holding "admin", optionally ignoring one user. */
async function activeAdminCount(excludeUserId?: number): Promise<number> {
  const admin = await Permission.findOne({ where: { code: PERMISSIONS.ADMIN } });
  if (!admin) return 0;
  const links = await UserPermission.findAll({ where: { permissionId: admin.id }, attributes: ["userId"] });
  const ids = links.map((l) => l.userId).filter((id) => id !== excludeUserId);
  return ids.length ? User.count({ where: { id: ids, is_active: true } }) : 0;
}

router.use(isAuthenticated, hasPermission("admin"));

router.get("/", async (_req, res) => {
  try {
    const users = await User.findAll({
      attributes: ["id", "name", "email", "is_active", "createdAt"],
    });

    const usersWithPermissions = await Promise.all(
      users.map(async (user) => {
        const userPermissions = await UserPermission.findAll({
          where: { userId: user.id },
          include: [{ model: Permission }],
        });
        const permissions = userPermissions
          .map((up: any) => up.Permission?.code)
          .filter(Boolean);
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          is_active: user.is_active,
          createdAt: user.createdAt,
          permissions,
        };
      })
    );

    res.json(usersWithPermissions);
  } catch {
    res.status(500).json({ message: "Failed to fetch users" });
  }
});

router.get("/permissions", async (_req, res) => {
  try {
    res.json(await Permission.findAll({ attributes: ["id", "name", "code"], order: [["id", "ASC"]] }));
  } catch {
    res.status(500).json({ message: "Failed to fetch permissions" });
  }
});

// Admin adds an account by email (typically for Google login; password can be set later)
router.post("/", async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    if (!email) {
      return res.status(400).json({ message: "Valid email is required" });
    }
    if (await findUserByEmail(email)) {
      return res.status(400).json({ message: "Email already registered" });
    }
    const name = typeof req.body.name === "string" && req.body.name.trim() ? req.body.name.trim() : null;
    const user = await User.create({ email, name, is_active: true });
    await grantUserPermission(user.id);

    const extraCodes = Array.isArray(req.body.permissionCodes)
      ? (req.body.permissionCodes as unknown[]).filter((c): c is string => typeof c === "string" && c !== PERMISSIONS.USER)
      : [];
    if (extraCodes.length > 0) {
      const permissions = await Permission.findAll({ where: { code: extraCodes } });
      await UserPermission.bulkCreate(permissions.map((p) => ({ userId: user.id, permissionId: p.id })));
    }

    res.status(201).json({ id: user.id, name: user.name, email: user.email, is_active: user.is_active });
  } catch {
    res.status(500).json({ message: "Failed to create user" });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id, {
      attributes: ["id", "name", "email", "is_active", "createdAt"],
    });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const userPermissions = await UserPermission.findAll({
      where: { userId: user.id },
      include: [{ model: Permission }],
    });
    const permissions = userPermissions
      .map((up: any) => up.Permission?.code)
      .filter(Boolean);

    const allPermissions = await Permission.findAll({
      attributes: ["id", "name", "code"],
    });

    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        is_active: user.is_active,
        createdAt: user.createdAt,
        permissions,
      },
      allPermissions,
    });
  } catch {
    res.status(500).json({ message: "Failed to fetch user" });
  }
});

router.put("/:id", async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Validate the email only when it changes (legacy addresses may not pass the stricter check)
    let email = user.email;
    if (req.body.email !== undefined && String(req.body.email).trim().toLowerCase() !== (user.email || "").toLowerCase()) {
      email = normalizeEmail(req.body.email);
      if (!email) {
        return res.status(400).json({ message: "Valid email is required" });
      }
      if (await findUserByEmail(email, user.id)) {
        return res.status(400).json({ message: "Email already in use" });
      }
    }
    const { name } = req.body;
    const is_active = req.body.is_active === undefined ? user.is_active : Boolean(req.body.is_active);
    if (!is_active && user.id === currentUserId(req)) {
      return res.status(400).json({ message: "You cannot deactivate your own account" });
    }
    if (!is_active && user.is_active && (await activeAdminCount(user.id)) === 0) {
      return res.status(400).json({ message: "At least one active admin must remain" });
    }
    await user.update({ name, email, is_active });

    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      is_active: user.is_active,
    });
  } catch {
    res.status(500).json({ message: "Failed to update user" });
  }
});

router.put("/:id/password", async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const { password } = req.body;
    const passwordError = passwordProblem(password);
    if (passwordError) {
      return res.status(400).json({ message: passwordError });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    // Admin-set password logs the account out everywhere (like a reset)
    await user.update({ password: hashedPassword, session_version: (user.session_version ?? 0) + 1 });

    res.json({ message: "Password updated" });
  } catch {
    res.status(500).json({ message: "Failed to update password" });
  }
});

router.put("/:id/permissions", async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const { permissionCodes } = req.body as { permissionCodes: unknown };
    if (
      !Array.isArray(permissionCodes) ||
      !permissionCodes.every((c) => typeof c === "string" && KNOWN_CODES.includes(c))
    ) {
      return res.status(400).json({ message: "permissionCodes must be a list of known permissions" });
    }
    // Every account keeps the base "user" marker
    const codes = [...new Set([...permissionCodes, PERMISSIONS.USER])];

    if (!codes.includes(PERMISSIONS.ADMIN)) {
      if (user.id === currentUserId(req)) {
        return res.status(400).json({ message: "You cannot remove your own admin permission" });
      }
      if ((await activeAdminCount(user.id)) === 0) {
        return res.status(400).json({ message: "At least one active admin must remain" });
      }
    }

    const permissions = await Permission.findAll({ where: { code: codes } });
    await sequelize.transaction(async (transaction) => {
      await UserPermission.destroy({ where: { userId: user.id }, transaction });
      await UserPermission.bulkCreate(
        permissions.map((p) => ({ userId: user.id, permissionId: p.id })),
        { transaction }
      );
    });

    res.json({ message: "Permissions updated" });
  } catch {
    res.status(500).json({ message: "Failed to update permissions" });
  }
});

export default router;
