import { Router } from "express";
import { Op, fn, col } from "sequelize";
import { Music, MusicView } from "../models";
import { isAuthenticated } from "../middleware/auth";
import { PUBLIC_ID_PATTERN } from "../lib/public-id";
import { getClientIp } from "../lib/client-ip";
import { isBot } from "../lib/bot";

const RECENT_VIEWS_DAYS = 30;
// Calendar days for the daily view chart are counted in local (Polish) time
const VIEWS_TIME_ZONE = "Europe/Warsaw";
const dayKeyFormat = new Intl.DateTimeFormat("en-CA", { timeZone: VIEWS_TIME_ZONE }); // YYYY-MM-DD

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

async function countViewsByMusic(): Promise<Map<number, number>> {
  const rows = (await MusicView.findAll({
    attributes: ["musicId", [fn("COUNT", col("id")), "count"]],
    group: ["musicId"],
    raw: true,
  })) as unknown as { musicId: number; count: number }[];
  return new Map(rows.map((row) => [row.musicId, Number(row.count)]));
}

/** Last RECENT_VIEWS_DAYS calendar days (local time) as YYYY-MM-DD keys, oldest first. */
function recentDayKeys(): string[] {
  const [y, m, d] = dayKeyFormat.format(new Date()).split("-").map(Number);
  const today = Date.UTC(y, m - 1, d);
  return Array.from({ length: RECENT_VIEWS_DAYS }, (_, i) =>
    new Date(today - (RECENT_VIEWS_DAYS - 1 - i) * 86_400_000).toISOString().slice(0, 10)
  );
}

/** Per sheet: view counts for each of the recent days, oldest first. */
async function dailyViewsByMusic(dayKeys: string[]): Promise<Map<number, number[]>> {
  // One extra day of margin covers the time zone offset; out-of-range days are ignored below
  const since = new Date(Date.parse(dayKeys[0]) - 86_400_000);
  const rows = (await MusicView.findAll({
    attributes: ["musicId", "createdAt"],
    where: { createdAt: { [Op.gte]: since } },
    raw: true,
  })) as unknown as { musicId: number; createdAt: Date | string }[];

  const dayIndex = new Map(dayKeys.map((key, i) => [key, i]));
  const result = new Map<number, number[]>();
  for (const row of rows) {
    const index = dayIndex.get(dayKeyFormat.format(new Date(row.createdAt)));
    if (index === undefined) continue;
    let daily = result.get(row.musicId);
    if (!daily) {
      daily = new Array(dayKeys.length).fill(0);
      result.set(row.musicId, daily);
    }
    daily[index]++;
  }
  return result;
}

// List is for logged-in users only; a single sheet stays public (shared by link)
router.get("/", isAuthenticated, async (req, res) => {
  try {
    const dayKeys = recentDayKeys();
    const [records, totalCounts, dailyCounts] = await Promise.all([
      Music.findAll({ order: [["title", "ASC"]] }),
      countViewsByMusic(),
      dailyViewsByMusic(dayKeys),
    ]);
    res.json(
      records.map((record) => {
        const viewsDaily = dailyCounts.get(record.id) ?? new Array(dayKeys.length).fill(0);
        return {
          ...record.toJSON(),
          viewsTotal: totalCounts.get(record.id) ?? 0,
          views30: viewsDaily.reduce((sum, n) => sum + n, 0),
          viewsDaily,
        };
      })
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
