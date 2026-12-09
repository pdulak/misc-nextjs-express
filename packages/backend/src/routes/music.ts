import { Router } from "express";
import { Music } from "../models";
import { isAuthenticated } from "../middleware/auth";
import { PUBLIC_ID_PATTERN } from "../lib/public-id";

// Sheets up to this ID were shared by numeric URL before public IDs existed;
// they stay reachable by ID (frontend redirects to the uuid URL). Newer ones are uuid-only.
const LEGACY_MAX_ID = 32;

function findByUuid(key: string) {
  return PUBLIC_ID_PATTERN.test(key) ? Music.findOne({ where: { uuid: key } }) : null;
}

function findByUuidOrLegacyId(key: string) {
  if (PUBLIC_ID_PATTERN.test(key)) return findByUuid(key);
  if (/^\d+$/.test(key)) {
    const id = Number(key);
    if (id >= 1 && id <= LEGACY_MAX_ID) return Music.findByPk(id);
  }
  return null;
}

const router: Router = Router();

// List is for logged-in users only; a single sheet stays public (shared by link)
router.get("/", isAuthenticated, async (req, res) => {
  try {
    const records = await Music.findAll({
      order: [["title", "ASC"]],
    });
    res.json(records);
  } catch {
    res.status(500).json({ message: "Failed to fetch music sheets" });
  }
});

router.get("/:key", async (req, res) => {
  try {
    const record = await findByUuidOrLegacyId(req.params.key);
    if (!record) {
      return res.status(404).json({ message: "Music sheet not found" });
    }
    res.json(record);
  } catch {
    res.status(500).json({ message: "Failed to fetch music sheet" });
  }
});

// Authenticated routes - POST, PUT, DELETE
router.post("/", isAuthenticated, async (req, res) => {
  try {
    const { title, contents } = req.body;

    // Ensure contents is stringified JSON
    const contentsString = typeof contents === 'string'
      ? contents
      : JSON.stringify(contents);

    const record = await Music.create({
      title,
      contents: contentsString,
    });
    res.status(201).json(record);
  } catch {
    res.status(500).json({ message: "Failed to create music sheet" });
  }
});

router.put("/:uuid", isAuthenticated, async (req, res) => {
  try {
    const record = await findByUuid(req.params.uuid);
    if (!record) {
      return res.status(404).json({ message: "Music sheet not found" });
    }

    const { title, contents } = req.body;

    // Ensure contents is stringified JSON
    const contentsString = typeof contents === 'string'
      ? contents
      : JSON.stringify(contents);

    await record.update({ title, contents: contentsString });
    res.json(record);
  } catch {
    res.status(500).json({ message: "Failed to update music sheet" });
  }
});

router.delete("/:uuid", isAuthenticated, async (req, res) => {
  try {
    const record = await findByUuid(req.params.uuid);
    if (!record) {
      return res.status(404).json({ message: "Music sheet not found" });
    }

    await record.destroy();
    res.json({ message: "Music sheet deleted" });
  } catch {
    res.status(500).json({ message: "Failed to delete music sheet" });
  }
});

export default router;
