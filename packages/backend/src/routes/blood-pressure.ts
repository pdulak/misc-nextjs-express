import { Router } from "express";
import { Op } from "sequelize";
import { BloodPressure } from "../models";
import { hasAreaAccess } from "../middleware/auth";
import { PERMISSIONS } from "../lib/permissions";
import { listScope, ownerForCreate, canManage, authorNames } from "../lib/ownership";

const router: Router = Router();

router.use(hasAreaAccess(PERMISSIONS.BLOOD_PRESSURE));

// Own records (admin: ?userId=<id>|all)
router.get("/", async (req, res) => {
  try {
    let days = Number(req.query.days);
    if (isNaN(days)) days = 30;

    const where: Record<string | symbol, unknown> = { ...(await listScope(req)) };
    if (days > 0) {
      const fromDate = new Date();
      fromDate.setDate(fromDate.getDate() - days);
      where.dateTime = { [Op.gte]: fromDate };
    }

    const records = await BloodPressure.findAll({
      where,
      order: [["dateTime", "DESC"]],
    });
    const authors = await authorNames(records.map((r) => r.userId));

    res.json(records.map((r) => ({ ...r.toJSON(), author: authors.get(r.userId) ?? null })));
  } catch {
    res.status(500).json({ message: "Failed to fetch blood pressure records" });
  }
});

router.post("/", async (req, res) => {
  try {
    const userId = await ownerForCreate(req);
    if (!userId) {
      return res.status(400).json({ message: "Unknown owner" });
    }
    const { dateTime, systolic, diastolic, pulse, weight } = req.body;
    const record = await BloodPressure.create({
      dateTime,
      systolic,
      diastolic,
      pulse,
      weight,
      userId,
    });
    res.status(201).json(record);
  } catch {
    res.status(500).json({ message: "Failed to create blood pressure record" });
  }
});

async function findManageable(req: Parameters<typeof canManage>[0], id: string) {
  const record = await BloodPressure.findByPk(id);
  return record && (await canManage(req, record)) ? record : null;
}

router.get("/:id", async (req, res) => {
  try {
    const record = await findManageable(req, req.params.id);
    if (!record) {
      return res.status(404).json({ message: "Record not found" });
    }
    res.json(record);
  } catch {
    res.status(500).json({ message: "Failed to fetch blood pressure record" });
  }
});

router.put("/:id", async (req, res) => {
  try {
    const record = await findManageable(req, req.params.id);
    if (!record) {
      return res.status(404).json({ message: "Record not found" });
    }

    const { dateTime, systolic, diastolic, pulse, weight } = req.body;
    await record.update({ dateTime, systolic, diastolic, pulse, weight });
    res.json(record);
  } catch {
    res.status(500).json({ message: "Failed to update blood pressure record" });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const record = await findManageable(req, req.params.id);
    if (!record) {
      return res.status(404).json({ message: "Record not found" });
    }

    await record.destroy();
    res.json({ message: "Record deleted" });
  } catch {
    res.status(500).json({ message: "Failed to delete blood pressure record" });
  }
});

export default router;
