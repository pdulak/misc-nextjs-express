import { Router } from "express";
import { B2File, B2FileDownload } from "../models";
import { getClientIp } from "../lib/client-ip";
import { currentUserId } from "../lib/permissions";

const router: Router = Router();

router.get("/:slug", async (req, res) => {
  try {
    const file = await B2File.findOne({ where: { slug: req.params.slug } });
    if (!file) {
      return res.status(404).json({ message: "File not found" });
    }

    await B2FileDownload.create({
      b2FileId: file.id,
      ipAddress: getClientIp(req),
      userId: req.user ? currentUserId(req) : null,
    });

    res.redirect(file.publicUrl);
  } catch {
    res.status(500).json({ message: "Failed to process download" });
  }
});

export default router;
