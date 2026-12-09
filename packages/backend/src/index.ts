import dotenv from "dotenv";
import path from "path";
dotenv.config({ path: path.resolve(__dirname, "..", "..", "..", ".env") });

import express from "express";
import cors from "cors";
import session from "express-session";
import passport from "./passport";
import sequelize from "./config/database";
import { runMigrations } from "./lib/migrate";
import { PERMISSIONS, PERMISSION_NAMES } from "./lib/permissions";
import authRoutes from "./routes/auth";
import userRoutes from "./routes/users";
import featureFlagRoutes from "./routes/feature-flags";
import bloodPressureRoutes from "./routes/blood-pressure";
import musicRoutes from "./routes/music";
import b2FilesRoutes from "./routes/b2files";
import publicDownloadsRoutes from "./routes/public-downloads";

// Import models to register associations
import { FeatureFlag, User, Permission, UserPermission, BloodPressure, Music, B2File, B2FileDownload } from "./models";

const app = express();
const PORT = process.env.PORT || 3001;

app.set("trust proxy", 1);

const allowedOrigins = [
  process.env.WEBSITE_URL || "http://localhost:3000",
];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps or curl requests)
      if (!origin) return callback(null, true);
      if (allowedOrigins.indexOf(origin) !== -1 || process.env.NODE_ENV !== "production") {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const SESSION_SECRET = process.env.SESSION_SECRET || "";
if (process.env.NODE_ENV === "production" && SESSION_SECRET.length < 32) {
  // A weak/default secret lets anyone forge session cookies
  console.error("SESSION_SECRET must be set (32+ characters) in production");
  process.exit(1);
}

app.use(
  session({
    secret: SESSION_SECRET || "dev-secret-change-me",
    // Own name (an old connect.sid scoped to .dulare.com may still exist in browsers)
    name: "misc.sid",
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: process.env.NODE_ENV === "production",
      sameSite: process.env.NODE_ENV === "production" ? "lax" : "lax",
      // No Domain attribute: host-only cookie for the API host (misc-be...), never sent to
      // other *.dulare.com sites. The frontend only talks to the API, so it needs nothing more.
      maxAge: 24 * 60 * 60 * 1000, // 24 hours
    },
  })
);

app.use(passport.initialize());
app.use(passport.session());

app.use("/auth", authRoutes);
app.use("/users", userRoutes);
app.use("/feature-flags", featureFlagRoutes);
app.use("/blood-pressure", bloodPressureRoutes);
app.use("/music", musicRoutes);
app.use("/b2files", b2FilesRoutes);
app.use("/public", publicDownloadsRoutes);

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

async function start() {
  try {
    await runMigrations(sequelize);
    await sequelize.sync();
    console.log("Database synced");

    await seedFeatureFlags();
    await seedPermissions();

    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("Failed to start server:", err);
    process.exit(1);
  }
}

async function seedFeatureFlags() {
  const flagCount = await FeatureFlag.count();
  if (flagCount === 0) {
    await FeatureFlag.create({
      registrationActive: true,
      forgotPasswordActive: true,
    });
  }
}

async function seedPermissions() {
  // All known permission rows exist (fresh databases)
  for (const code of Object.values(PERMISSIONS)) {
    await Permission.findOrCreate({ where: { code }, defaults: { code, name: PERMISSION_NAMES[code] } });
  }

  const userCount = await User.count();
  if (userCount > 0) {
    // make sure that user #1 has Admin permission set
    const adminPermission = await Permission.findOrCreate({
      where: { code: "admin" },
      defaults: { name: "Admin", code: "admin" },
    });
    await UserPermission.findOrCreate({
      where: { userId: 1, permissionId: adminPermission[0].id },
      defaults: { userId: 1, permissionId: adminPermission[0].id },
    });
    console.log("Admin permission set for user #1");
  }
}

start();
