import { Router } from "express";
import { Op, fn, col } from "sequelize";
import { Music, MusicView } from "../models";
import { isAuthenticated } from "../middleware/auth";
import { PUBLIC_ID_PATTERN } from "../lib/public-id";
import { getClientIp } from "../lib/client-ip";
import { isBot } from "../lib/bot";

const RECENT_VIEWS_DAYS = 30;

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

async function countViewsByMusic(since?: Date): Promise<Map<number, number>> {
  const rows = (await MusicView.findAll({
    attributes: ["musicId", [fn("COUNT", col("id")), "count"]],
    where: since ? { createdAt: { [Op.gte]: since } } : undefined,
    group: ["musicId"],
    raw: true,
  })) as unknown as { musicId: number; count: number }[];
  return new Map(rows.map((row) => [row.musicId, Number(row.count)]));
}

// List is for logged-in users only; a single sheet stays public (shared by link)
router.get("/", isAuthenticated, async (req, res) => {
  try {
    const recentSince = new Date(Date.now() - RECENT_VIEWS_DAYS * 24 * 60 * 60 * 1000);
    const [records, totalCounts, recentCounts] = await Promise.all([
      Music.findAll({ order: [["title", "ASC"]] }),
      countViewsByMusic(),
      countViewsByMusic(recentSince),
    ]);
    res.json(
      records.map((record) => ({
        ...record.toJSON(),
        viewsTotal: totalCounts.get(record.id) ?? 0,
        views30: recentCounts.get(record.id) ?? 0,
      }))
    );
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

// Public - called by the view page once the sheet is displayed
router.post("/:uuid/view", async (req, res) => {
  try {
    const record = await findByUuid(req.params.uuid);
    if (!record) {
      return res.status(404).json({ message: "Music sheet not found" });
    }
    if (!isBot(req)) {
      await MusicView.create({ musicId: record.id, ipAddress: getClientIp(req) });
    }
    res.status(204).end();
  } catch {
    res.status(500).json({ message: "Failed to record view" });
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
