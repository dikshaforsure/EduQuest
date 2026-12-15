import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { me } from "../auth.js";
import { parse } from "../http.js";

/** In-app notifications for the signed-in user (Phase 2.5). */
export const notificationsRouter = Router();

notificationsRouter.get("/", async (req, res) => {
  const userId = me(req).id;
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      select: { id: true, kind: true, values: true, link: true, readAt: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  res.json({ items, unread });
});

notificationsRouter.post("/read", async (req, res) => {
  const { ids } = parse(z.object({ ids: z.array(z.string()).max(100).optional() }), req.body ?? {});
  await prisma.notification.updateMany({ where: { userId: me(req).id, readAt: null, ...(ids && { id: { in: ids } }) }, data: { readAt: new Date() } });
  res.json({ ok: true });
});
