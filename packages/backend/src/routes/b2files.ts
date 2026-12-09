import path from "path";
import fs from "fs/promises";
import { Router, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import { B2File, B2FileDownload } from "../models";
import { hasAreaAccess } from "../middleware/auth";
import { PERMISSIONS, currentUserId } from "../lib/permissions";
import { listScope, canManage, authorNames } from "../lib/ownership";
import { authorizeAndGetUploadUrl, uploadFileToB2 } from "../lib/b2";

const router: Router = Router();

function formatTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `-${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`
  );
}

function formatDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const storage = multer.diskStorage({
  destination: path.resolve(__dirname, "..", "..", "uploads"),
  filename: (_req, file, cb) => {
    const timestamp = formatTimestamp(new Date());
    const originalName = path.parse(file.originalname).name;
    const ext = path.extname(file.originalname);
    cb(null, `${originalName}-${timestamp}${ext}`);
  },
});

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
const upload = multer({ storage, limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });

// Files are served publicly from a dulare.com subdomain: anything a browser could execute
// there (HTML, SVG, JS...) is stored as a plain download instead.
const INLINE_SAFE_TYPES = new Set([
  "image/png", "image/jpeg", "image/gif", "image/webp", "image/avif",
  "application/pdf", "text/plain", "text/csv",
  "audio/mpeg", "audio/ogg", "audio/wav", "audio/mp4", "audio/x-m4a",
  "video/mp4", "video/webm",
  "application/zip",
]);

function safeContentType(mimetype: string): string {
  const type = mimetype.toLowerCase().split(";")[0].trim();
  return INLINE_SAFE_TYPES.has(type) ? type : "application/octet-stream";
}

/** Runs multer and turns its errors (e.g. size limit) into 400 responses. */
function handleUpload(req: Request, res: Response, next: NextFunction) {
  upload.single("file")(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      const message =
        err.code === "LIMIT_FILE_SIZE" ? `File is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB` : err.message;
      return res.status(400).json({ message });
    }
    if (err) return next(err);
    next();
  });
}

router.use(hasAreaAccess(PERMISSIONS.FILES));

// Own files (admin: ?userId=<id>|all). Public download links (/public/:slug) need no login.
router.get("/", async (req, res) => {
  try {
    const files = await B2File.findAll({
      where: await listScope(req),
      include: [{ model: B2FileDownload, as: "downloads", attributes: ["id"] }],
      order: [["createdAt", "DESC"]],
    });
    const authors = await authorNames(files.map((f) => f.userId));
    res.json(files.map((f) => ({ ...f.toJSON(), author: authors.get(f.userId) ?? null })));
  } catch {
    res.status(500).json({ message: "Failed to fetch files" });
  }
});

router.post("/", handleUpload, async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: "No file uploaded" });
  }

  const tempPath = req.file.path;

  try {
    const now = new Date();
    const timestamp = formatTimestamp(now);
    const dateDir = formatDate(now);
    const originalName = path.parse(req.file.originalname).name;
    const ext = path.extname(req.file.originalname);
    const slug = `${originalName}-${timestamp}`;
    const fileName = `${dateDir}/${slug}${ext}`;
    const publicUrl = `${process.env.BACKBLAZE_PUBLIC_URL || ""}${fileName}`;

    const fileData = await fs.readFile(tempPath);
    const { uploadUrl, authorizationToken } = await authorizeAndGetUploadUrl(
      process.env.BACKBLAZE_BUCKET_ID || ""
    );
    await uploadFileToB2(uploadUrl, authorizationToken, fileName, fileData, safeContentType(req.file.mimetype));

    await fs.unlink(tempPath);

    const record = await B2File.create({
      name: req.file.originalname,
      publicUrl,
      slug,
      notes: req.body.notes || null,
      userId: currentUserId(req),
    });

    res.status(201).json(record);
  } catch (err) {
    await fs.unlink(tempPath).catch(() => {});
    console.error("B2 upload error:", err);
    res.status(500).json({ message: "Failed to upload file" });
  }
});

async function findManageable(req: Parameters<typeof canManage>[0], id: string) {
  const record = await B2File.findByPk(id);
  return record && (await canManage(req, record)) ? record : null;
}

// Only display name and notes are editable; the stored file and its URL stay as uploaded
router.put("/:id", async (req, res) => {
  try {
    const record = await findManageable(req, req.params.id);
    if (!record) {
      return res.status(404).json({ message: "File not found" });
    }
    const { name, notes } = req.body;
    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ message: "Name is required" });
    }
    await record.update({ name: name.trim(), notes: notes || null });
    res.json(record);
  } catch {
    res.status(500).json({ message: "Failed to update file" });
  }
});

// Removes the record only - the object stays in Backblaze (by decision)
router.delete("/:id", async (req, res) => {
  try {
    const record = await findManageable(req, req.params.id);
    if (!record) {
      return res.status(404).json({ message: "File not found" });
    }
    await record.destroy();
    res.json({ message: "File deleted" });
  } catch {
    res.status(500).json({ message: "Failed to delete file" });
  }
});

export default router;
