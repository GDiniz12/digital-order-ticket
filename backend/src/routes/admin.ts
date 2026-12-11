import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { pipeline } from "stream/promises";
import { z } from "zod";
import { prisma } from "../prisma";
import { eventHub } from "../events";
import { serializeGuestTab } from "../helpers";
import { ensureSettings } from "./public";

async function generateUniqueAccessCode(): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    const existing = await prisma.tab.findFirst({
      where: { accessCode: code, status: "OPEN" },
    });
    if (!existing) {
      return code;
    }
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export async function registerAdminRoutes(
  app: FastifyInstance,
  uploadsDir: string
) {
  // Admin Login via PIN
  app.post("/api/admin/login", async (request, reply) => {
    const schema = z.object({
      pin: z.string().min(1, "Informe a senha/PIN de Admin"),
    });

    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Informe a senha/PIN." });
    }

    const expectedPin = process.env.ADMIN_PIN || "1234";
    if (parsed.data.pin !== expectedPin) {
      return reply.status(401).send({ error: "Senha de Admin incorreta!" });
    }

    const token = app.jwt.sign(
      { role: "ADMIN" },
      { expiresIn: "7d" }
    );

    return { token };
  });

  // Protected admin sub-scope
  app.register(async function protectedAdmin(adminApp) {
    adminApp.addHook("onRequest", async (request, reply) => {
      try {
        const payload = await request.jwtVerify<{ role: string }>();
        if (payload.role !== "ADMIN") {
          return reply.status(403).send({ error: "Acesso negado" });
        }
      } catch {
        return reply.status(401).send({ error: "Não autenticado" });
      }
    });

    // Verify token session
    adminApp.get("/api/admin/me", async () => {
      const settings = await ensureSettings();
      return { ok: true, settings };
    });

    // Update Bar Settings
    adminApp.put("/api/admin/settings", async (request, reply) => {
      const schema = z.object({
        barName: z.string().trim().min(1).max(80),
        eventSubtitle: z.string().trim().max(140),
        pixKey: z.string().trim().max(200),
        pixBeneficiary: z.string().trim().max(120),
        isOrderingOpen: z.boolean(),
      });

      const parsed = schema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: parsed.error.issues[0]?.message || "Configurações inválidas",
        });
      }

      const settings = await prisma.barSettings.upsert({
        where: { id: "default" },
        update: parsed.data,
        create: {
          id: "default",
          ...parsed.data,
        },
      });

      eventHub.broadcast({
        type: "SETTINGS_UPDATED",
        payload: settings,
      });

      return { settings };
    });

    // Upload Product Image
    adminApp.post("/api/admin/upload", async (request, reply) => {
      const data = await request.file();
      if (!data) {
        return reply.status(400).send({ error: "Nenhum arquivo enviado." });
      }

      const allowedMime = [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
        "image/avif",
      ];
      if (!allowedMime.includes(data.mimetype)) {
        return reply.status(400).send({
          error: "Formato inválido. Envie uma imagem JPG, PNG ou WebP.",
        });
      }

      const ext = path.extname(data.filename || "") || ".jpg";
      const safeFilename = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`;
      const targetPath = path.join(uploadsDir, safeFilename);

      await pipeline(data.file, fs.createWriteStream(targetPath));

      return {
        imageUrl: `/uploads/${safeFilename}`,
      };
    });

    // ==================== CATEGORIES ====================
    adminApp.post("/api/admin/categories", async (request, reply) => {
      const schema = z.object({
        name: z.string().trim().min(1, "Informe o nome da categoria").max(60),
        sortOrder: z.number().int().optional(),
      });

      const parsed = schema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: parsed.error.issues[0]?.message || "Categoria inválida",
        });
      }

      const count = await prisma.category.count();
      const category = await prisma.category.create({
        data: {
          name: parsed.data.name,
          sortOrder: parsed.data.sortOrder ?? count,
        },
      });

      eventHub.broadcast({ type: "MENU_UPDATED" });
      return reply.status(201).send({ category });
    });

    adminApp.put(
      "/api/admin/categories/:id",
      async (
        request: FastifyRequest<{ Params: { id: string } }>,
        reply: FastifyReply
      ) => {
        const schema = z.object({
          name: z.string().trim().min(1).max(60).optional(),
          sortOrder: z.number().int().optional(),
        });

        const parsed = schema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({ error: "Dados inválidos" });
        }

        const category = await prisma.category.update({
          where: { id: request.params.id },
          data: parsed.data,
        });

        eventHub.broadcast({ type: "MENU_UPDATED" });
        return { category };
      }
    );

    adminApp.delete(
      "/api/admin/categories/:id",
      async (request: FastifyRequest<{ Params: { id: string } }>) => {
        await prisma.category.delete({
          where: { id: request.params.id },
        });
        eventHub.broadcast({ type: "MENU_UPDATED" });
        return { ok: true };
      }
    );

    // ==================== PRODUCTS ====================
    adminApp.post("/api/admin/products", async (request, reply) => {
      const schema = z.object({
        categoryId: z.string().min(1, "Selecione uma categoria"),
        name: z.string().trim().min(1, "Informe o nome do produto").max(100),
        description: z.string().trim().max(240).optional().nullable(),
        priceInCents: z.number().int().min(0, "Preço inválido"),
        imageUrl: z.string().trim().max(500).optional().nullable(),
        isAvailable: z.boolean().optional(),
        sortOrder: z.number().int().optional(),
      });

      const parsed = schema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: parsed.error.issues[0]?.message || "Produto inválido",
        });
      }

      const product = await prisma.product.create({
        data: {
          categoryId: parsed.data.categoryId,
          name: parsed.data.name,
          description: parsed.data.description || null,
          priceInCents: parsed.data.priceInCents,
          imageUrl: parsed.data.imageUrl || null,
          isAvailable: parsed.data.isAvailable ?? true,
          sortOrder: parsed.data.sortOrder ?? 0,
        },
      });

      eventHub.broadcast({ type: "MENU_UPDATED" });
      return reply.status(201).send({ product });
    });

    adminApp.put(
      "/api/admin/products/:id",
      async (
        request: FastifyRequest<{ Params: { id: string } }>,
        reply: FastifyReply
      ) => {
        const schema = z.object({
          categoryId: z.string().min(1).optional(),
          name: z.string().trim().min(1).max(100).optional(),
          description: z.string().trim().max(240).optional().nullable(),
          priceInCents: z.number().int().min(0).optional(),
          imageUrl: z.string().trim().max(500).optional().nullable(),
          isAvailable: z.boolean().optional(),
          sortOrder: z.number().int().optional(),
        });

        const parsed = schema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({ error: "Dados inválidos" });
        }

        const product = await prisma.product.update({
          where: { id: request.params.id },
          data: parsed.data,
        });

        eventHub.broadcast({ type: "MENU_UPDATED" });
        return { product };
      }
    );

    adminApp.patch(
      "/api/admin/products/:id/toggle",
      async (
        request: FastifyRequest<{ Params: { id: string } }>,
        reply: FastifyReply
      ) => {
        const existing = await prisma.product.findUnique({
          where: { id: request.params.id },
        });

        if (!existing) {
          return reply.status(404).send({ error: "Produto não encontrado" });
        }

        const product = await prisma.product.update({
          where: { id: existing.id },
          data: { isAvailable: !existing.isAvailable },
        });

        eventHub.broadcast({ type: "MENU_UPDATED" });
        return { product };
      }
    );

    adminApp.delete(
      "/api/admin/products/:id",
      async (request: FastifyRequest<{ Params: { id: string } }>) => {
        await prisma.product.delete({
          where: { id: request.params.id },
        });
        eventHub.broadcast({ type: "MENU_UPDATED" });
        return { ok: true };
      }
    );

    // ==================== COUNTER QUEUE (ORDERS) ====================
    adminApp.get(
      "/api/admin/orders",
      async (
        request: FastifyRequest<{
          Querystring: { status?: string; limit?: string };
        }>
      ) => {
        const { status, limit } = request.query;
        const take = Math.min(Number(limit) || 150, 500);

        const whereClause =
          status && ["RECEIVED", "DELIVERED", "CANCELLED"].includes(status)
            ? { status: status as "RECEIVED" | "DELIVERED" | "CANCELLED" }
            : {};

        const orders = await prisma.order.findMany({
          where: whereClause,
          include: {
            items: true,
            tab: {
              select: {
                id: true,
                customerName: true,
                accessCode: true,
                status: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take,
        });

        return {
          orders: orders.map((order) => ({
            ...order,
            totalInCents: order.items.reduce(
              (acc, item) => acc + item.unitPriceInCents * item.quantity,
              0
            ),
          })),
        };
      }
    );

    adminApp.patch(
      "/api/admin/orders/:id/status",
      async (
        request: FastifyRequest<{ Params: { id: string } }>,
        reply: FastifyReply
      ) => {
        const schema = z.object({
          status: z.enum(["RECEIVED", "DELIVERED", "CANCELLED"]),
        });

        const parsed = schema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({ error: "Status inválido" });
        }

        const existing = await prisma.order.findUnique({
          where: { id: request.params.id },
          include: { tab: true },
        });

        if (!existing) {
          return reply.status(404).send({ error: "Pedido não encontrado" });
        }

        const updated = await prisma.order.update({
          where: { id: existing.id },
          data: { status: parsed.data.status },
          include: {
            items: true,
            tab: true,
          },
        });

        eventHub.broadcast({
          type: "ORDER_UPDATED",
          tabId: updated.tabId,
          tabToken: updated.tab.token,
          orderId: updated.id,
          payload: { status: updated.status },
        });

        return { order: updated };
      }
    );

    // ==================== TABS / ACCOUNTS MANAGEMENT ====================
    adminApp.get("/api/admin/tabs", async () => {
      const tabs = await prisma.tab.findMany({
        include: {
          orders: {
            include: { items: true },
            orderBy: { createdAt: "desc" },
          },
          payments: {
            orderBy: { createdAt: "desc" },
          },
        },
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      });

      const serializedTabs = tabs.map((tab) => serializeGuestTab(tab));

      const summary = serializedTabs.reduce(
        (acc, tab) => {
          acc.totalConsumedInCents += tab.totalConsumedInCents;
          acc.totalPaidInCents += tab.totalPaidInCents;
          if (tab.status === "OPEN") {
            acc.openTabsCount += 1;
            acc.totalOpenReceivableInCents += tab.remainingInCents;
          } else {
            acc.closedTabsCount += 1;
          }
          return acc;
        },
        {
          openTabsCount: 0,
          closedTabsCount: 0,
          totalConsumedInCents: 0,
          totalPaidInCents: 0,
          totalOpenReceivableInCents: 0,
        }
      );

      return {
        summary,
        tabs: serializedTabs,
      };
    });

    // Admin creates manual tab (e.g., for uncle without smartphone)
    adminApp.post("/api/admin/tabs", async (request, reply) => {
      const schema = z.object({
        customerName: z.string().trim().min(2).max(60),
      });

      const parsed = schema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: "Informe o nome do cliente." });
      }

      const accessCode = await generateUniqueAccessCode();
      const tab = await prisma.tab.create({
        data: {
          customerName: parsed.data.customerName,
          accessCode,
          status: "OPEN",
        },
        include: {
          orders: { include: { items: true } },
          payments: true,
        },
      });

      eventHub.broadcast({
        type: "TAB_UPDATED",
        tabId: tab.id,
        tabToken: tab.token,
      });

      return reply.status(201).send({ tab: serializeGuestTab(tab) });
    });

    // Admin adds manual order/item to any tab (either already DELIVERED or sent to counter queue)
    adminApp.post(
      "/api/admin/tabs/:tabId/orders",
      async (
        request: FastifyRequest<{ Params: { tabId: string } }>,
        reply: FastifyReply
      ) => {
        const schema = z.object({
          status: z.enum(["RECEIVED", "DELIVERED"]).default("DELIVERED"),
          note: z.string().trim().max(240).optional(),
          items: z
            .array(
              z.object({
                productId: z.string().optional(),
                customName: z.string().trim().max(100).optional(),
                customPriceInCents: z.number().int().min(0).optional(),
                quantity: z.number().int().min(1).max(50),
              })
            )
            .min(1, "Adicione ao menos 1 item"),
        });

        const parsed = schema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            error: parsed.error.issues[0]?.message || "Dados inválidos",
          });
        }

        const tab = await prisma.tab.findUnique({
          where: { id: request.params.tabId },
        });

        if (!tab) {
          return reply.status(404).send({ error: "Comanda não encontrada" });
        }

        // Reopen automatically if admin launches item on closed tab? Or block unless open
        if (tab.status === "CLOSED") {
          await prisma.tab.update({
            where: { id: tab.id },
            data: { status: "OPEN", closedAt: null },
          });
        }

        const productIds = parsed.data.items
          .map((i) => i.productId)
          .filter((id): id is string => Boolean(id));

        const products = productIds.length
          ? await prisma.product.findMany({
              where: { id: { in: productIds } },
            })
          : [];
        const productMap = new Map(products.map((p) => [p.id, p]));

        const itemsToCreate: {
          productId: string | null;
          productNameSnapshot: string;
          unitPriceInCents: number;
          quantity: number;
        }[] = [];

        for (const item of parsed.data.items) {
          if (item.productId) {
            const prod = productMap.get(item.productId);
            if (!prod) {
              return reply
                .status(400)
                .send({ error: "Produto selecionado não encontrado" });
            }
            itemsToCreate.push({
              productId: prod.id,
              productNameSnapshot: prod.name,
              unitPriceInCents: prod.priceInCents,
              quantity: item.quantity,
            });
          } else if (
            item.customName &&
            typeof item.customPriceInCents === "number"
          ) {
            itemsToCreate.push({
              productId: null,
              productNameSnapshot: item.customName,
              unitPriceInCents: item.customPriceInCents,
              quantity: item.quantity,
            });
          } else {
            return reply.status(400).send({
              error: "Informe um produto do cardápio ou nome e valor avulso.",
            });
          }
        }

        const order = await prisma.order.create({
          data: {
            tabId: tab.id,
            status: parsed.data.status,
            note: parsed.data.note || null,
            createdBy: "ADMIN",
            items: {
              create: itemsToCreate,
            },
          },
          include: { items: true },
        });

        eventHub.broadcast({
          type:
            parsed.data.status === "RECEIVED" ? "ORDER_CREATED" : "TAB_UPDATED",
          tabId: tab.id,
          tabToken: tab.token,
          orderId: order.id,
        });

        return reply.status(201).send({ order });
      }
    );

    // Record a partial or full payment on a tab
    adminApp.post(
      "/api/admin/tabs/:tabId/payments",
      async (
        request: FastifyRequest<{ Params: { tabId: string } }>,
        reply: FastifyReply
      ) => {
        const schema = z.object({
          amountInCents: z.number().int().min(1, "Informe um valor maior que zero"),
          method: z.enum(["PIX", "CASH", "CARD"]),
          note: z.string().trim().max(140).optional(),
          closeTab: z.boolean().optional(),
        });

        const parsed = schema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            error: parsed.error.issues[0]?.message || "Pagamento inválido",
          });
        }

        const tab = await prisma.tab.findUnique({
          where: { id: request.params.tabId },
        });

        if (!tab) {
          return reply.status(404).send({ error: "Comanda não encontrada" });
        }

        await prisma.payment.create({
          data: {
            tabId: tab.id,
            amountInCents: parsed.data.amountInCents,
            method: parsed.data.method,
            note: parsed.data.note || null,
          },
        });

        if (parsed.data.closeTab) {
          await prisma.tab.update({
            where: { id: tab.id },
            data: {
              status: "CLOSED",
              closedAt: new Date(),
            },
          });
        }

        const updatedTab = await prisma.tab.findUniqueOrThrow({
          where: { id: tab.id },
          include: {
            orders: { include: { items: true }, orderBy: { createdAt: "desc" } },
            payments: { orderBy: { createdAt: "desc" } },
          },
        });

        eventHub.broadcast({
          type: "TAB_UPDATED",
          tabId: tab.id,
          tabToken: tab.token,
        });

        return { tab: serializeGuestTab(updatedTab) };
      }
    );

    // Delete a mistaken payment record
    adminApp.delete(
      "/api/admin/payments/:paymentId",
      async (
        request: FastifyRequest<{ Params: { paymentId: string } }>,
        reply: FastifyReply
      ) => {
        const existing = await prisma.payment.findUnique({
          where: { id: request.params.paymentId },
          include: { tab: true },
        });

        if (!existing) {
          return reply.status(404).send({ error: "Pagamento não encontrado" });
        }

        await prisma.payment.delete({
          where: { id: existing.id },
        });

        eventHub.broadcast({
          type: "TAB_UPDATED",
          tabId: existing.tabId,
          tabToken: existing.tab.token,
        });

        return { ok: true };
      }
    );

    // Close or Reopen a tab directly (optionally settling remaining balance)
    adminApp.post(
      "/api/admin/tabs/:tabId/close",
      async (
        request: FastifyRequest<{ Params: { tabId: string } }>,
        reply: FastifyReply
      ) => {
        const schema = z.object({
          settleRemaining: z.boolean().default(true),
          method: z.enum(["PIX", "CASH", "CARD"]).default("PIX"),
          note: z.string().trim().max(140).optional(),
        });

        const parsed = schema.safeParse(request.body || {});
        if (!parsed.success) {
          return reply.status(400).send({ error: "Dados inválidos" });
        }

        const tab = await prisma.tab.findUnique({
          where: { id: request.params.tabId },
          include: {
            orders: { include: { items: true } },
            payments: true,
          },
        });

        if (!tab) {
          return reply.status(404).send({ error: "Comanda não encontrada" });
        }

        const current = serializeGuestTab(tab);

        if (parsed.data.settleRemaining && current.remainingInCents > 0) {
          await prisma.payment.create({
            data: {
              tabId: tab.id,
              amountInCents: current.remainingInCents,
              method: parsed.data.method,
              note: parsed.data.note || "Quitação no fechamento da conta",
            },
          });
        }

        const closed = await prisma.tab.update({
          where: { id: tab.id },
          data: {
            status: "CLOSED",
            closedAt: new Date(),
          },
          include: {
            orders: { include: { items: true }, orderBy: { createdAt: "desc" } },
            payments: { orderBy: { createdAt: "desc" } },
          },
        });

        eventHub.broadcast({
          type: "TAB_UPDATED",
          tabId: closed.id,
          tabToken: closed.token,
        });

        return { tab: serializeGuestTab(closed) };
      }
    );

    adminApp.post(
      "/api/admin/tabs/:tabId/reopen",
      async (
        request: FastifyRequest<{ Params: { tabId: string } }>,
        reply: FastifyReply
      ) => {
        const existing = await prisma.tab.findUnique({
          where: { id: request.params.tabId },
        });

        if (!existing) {
          return reply.status(404).send({ error: "Comanda não encontrada" });
        }

        const reopened = await prisma.tab.update({
          where: { id: existing.id },
          data: { status: "OPEN", closedAt: null },
          include: {
            orders: { include: { items: true }, orderBy: { createdAt: "desc" } },
            payments: { orderBy: { createdAt: "desc" } },
          },
        });

        eventHub.broadcast({
          type: "TAB_UPDATED",
          tabId: reopened.id,
          tabToken: reopened.token,
        });

        return { tab: serializeGuestTab(reopened) };
      }
    );
  });
}
