import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import crypto from "crypto";
import { prisma } from "../prisma";
import { eventHub } from "../events";
import { serializeGuestTab } from "../helpers";
import { z } from "zod";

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

export async function ensureSettings() {
  return prisma.barSettings.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      barName: "Bar do Fefe",
      eventSubtitle: "Aniversário no Bar do Vô • Peça pelo celular!",
      pixKey: "",
      pixBeneficiary: "",
      isOrderingOpen: true,
    },
  });
}

export async function registerPublicRoutes(app: FastifyInstance) {
  // Healthcheck
  app.get("/api/health", async () => {
    return { status: "ok", timestamp: new Date().toISOString() };
  });

  // Realtime SSE stream (for both Guests and Admin)
  app.get(
    "/api/events",
    async (
      request: FastifyRequest<{
        Querystring: { tabToken?: string; adminToken?: string };
      }>,
      reply: FastifyReply
    ) => {
      const { tabToken, adminToken } = request.query;

      let role: "ADMIN" | "GUEST" = "GUEST";
      if (adminToken) {
        try {
          const decoded = app.jwt.verify<{ role: string }>(adminToken);
          if (decoded?.role === "ADMIN") {
            role = "ADMIN";
          }
        } catch {
          return reply.status(401).send({ error: "Token de admin inválido" });
        }
      }

      const origin = request.headers.origin || "*";
      reply.raw.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
        "Access-Control-Allow-Origin": origin,
      });

      const clientId = crypto.randomUUID();
      eventHub.addClient({
        id: clientId,
        res: reply.raw,
        role,
        tabToken,
      });

      request.raw.on("close", () => {
        eventHub.removeClient(clientId);
      });

      return reply;
    }
  );

  // Get bar settings + full menu
  app.get("/api/menu", async () => {
    const [settings, categories] = await Promise.all([
      ensureSettings(),
      prisma.category.findMany({
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        include: {
          products: {
            orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          },
        },
      }),
    ]);

    return {
      settings,
      categories,
    };
  });

  // Open new guest tab
  app.post("/api/tabs", async (request, reply) => {
    const schema = z.object({
      customerName: z
        .string()
        .trim()
        .min(2, "Digite seu nome ou apelido (mínimo 2 letras)")
        .max(60, "Nome muito longo"),
    });

    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ error: parsed.error.issues[0]?.message || "Dados inválidos" });
    }

    const accessCode = await generateUniqueAccessCode();
    const tab = await prisma.tab.create({
      data: {
        customerName: parsed.data.customerName,
        accessCode,
        status: "OPEN",
      },
      include: {
        orders: { include: { items: true }, orderBy: { createdAt: "desc" } },
        payments: { orderBy: { createdAt: "desc" } },
      },
    });

    const serialized = serializeGuestTab(tab);

    eventHub.broadcast({
      type: "TAB_UPDATED",
      tabId: tab.id,
      tabToken: tab.token,
      payload: { action: "CREATED", customerName: tab.customerName },
    });

    return reply.status(201).send({ tab: serialized });
  });

  // Join existing open tab using 4-digit access code
  app.post("/api/tabs/join", async (request, reply) => {
    const schema = z.object({
      accessCode: z.string().trim().min(4, "Digite o código de 4 dígitos"),
    });

    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ error: parsed.error.issues[0]?.message || "Código inválido" });
    }

    const cleanCode = parsed.data.accessCode.replace("#", "").trim();

    const matches = await prisma.tab.findMany({
      where: {
        accessCode: cleanCode,
        status: "OPEN",
      },
      include: {
        orders: { include: { items: true }, orderBy: { createdAt: "desc" } },
        payments: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    });

    if (matches.length === 0) {
      return reply.status(404).send({
        error: "Nenhuma comanda aberta encontrada com esse código.",
      });
    }

    return { tab: serializeGuestTab(matches[0]) };
  });

  // Fetch guest tab by token
  app.get(
    "/api/tabs/:token",
    async (
      request: FastifyRequest<{ Params: { token: string } }>,
      reply: FastifyReply
    ) => {
      const tab = await prisma.tab.findUnique({
        where: { token: request.params.token },
        include: {
          orders: {
            include: { items: true },
            orderBy: { createdAt: "desc" },
          },
          payments: {
            orderBy: { createdAt: "desc" },
          },
        },
      });

      if (!tab) {
        return reply.status(404).send({ error: "Comanda não encontrada." });
      }

      return { tab: serializeGuestTab(tab) };
    }
  );

  // Place an order on a guest tab
  app.post(
    "/api/tabs/:token/orders",
    async (
      request: FastifyRequest<{ Params: { token: string } }>,
      reply: FastifyReply
    ) => {
      const schema = z.object({
        note: z.string().trim().max(240).optional(),
        items: z
          .array(
            z.object({
              productId: z.string().min(1),
              quantity: z.number().int().min(1).max(50),
            })
          )
          .min(1, "Adicione pelo menos 1 item ao pedido."),
      });

      const parsed = schema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: parsed.error.issues[0]?.message || "Pedido inválido.",
        });
      }

      const settings = await ensureSettings();
      if (!settings.isOrderingOpen) {
        return reply.status(403).send({
          error: "Os pedidos pelo aplicativo estão pausados no momento. Fale no balcão!",
        });
      }

      const tab = await prisma.tab.findUnique({
        where: { token: request.params.token },
      });

      if (!tab) {
        return reply.status(404).send({ error: "Comanda não encontrada." });
      }

      if (tab.status !== "OPEN") {
        return reply.status(400).send({
          error: "Sua comanda já foi encerrada! Abra uma nova comanda para pedir mais.",
        });
      }

      const productIds = [...new Set(parsed.data.items.map((i) => i.productId))];
      const products = await prisma.product.findMany({
        where: { id: { in: productIds } },
      });

      const productMap = new Map(products.map((p) => [p.id, p]));

      for (const reqItem of parsed.data.items) {
        const prod = productMap.get(reqItem.productId);
        if (!prod) {
          return reply
            .status(400)
            .send({ error: "Um dos itens selecionados não existe mais no cardápio." });
        }
        if (!prod.isAvailable) {
          return reply.status(400).send({
            error: `Ops! "${prod.name}" acabou de esgotar. Remova da sacola para continuar.`,
          });
        }
      }

      const createdOrder = await prisma.order.create({
        data: {
          tabId: tab.id,
          status: "RECEIVED",
          note: parsed.data.note || null,
          createdBy: "CUSTOMER",
          items: {
            create: parsed.data.items.map((reqItem) => {
              const prod = productMap.get(reqItem.productId)!;
              return {
                productId: prod.id,
                productNameSnapshot: prod.name,
                unitPriceInCents: prod.priceInCents,
                quantity: reqItem.quantity,
              };
            }),
          },
        },
        include: {
          items: true,
          tab: true,
        },
      });

      eventHub.broadcast({
        type: "ORDER_CREATED",
        tabId: tab.id,
        tabToken: tab.token,
        orderId: createdOrder.id,
        payload: {
          orderId: createdOrder.id,
          customerName: tab.customerName,
        },
      });

      return reply.status(201).send({ order: createdOrder });
    }
  );

  // Guest cancels their own order while it is still RECEIVED
  app.post(
    "/api/tabs/:token/orders/:orderId/cancel",
    async (
      request: FastifyRequest<{
        Params: { token: string; orderId: string };
      }>,
      reply: FastifyReply
    ) => {
      const { token, orderId } = request.params;

      const tab = await prisma.tab.findUnique({
        where: { token },
      });

      if (!tab) {
        return reply.status(404).send({ error: "Comanda não encontrada." });
      }

      const order = await prisma.order.findFirst({
        where: { id: orderId, tabId: tab.id },
      });

      if (!order) {
        return reply.status(404).send({ error: "Pedido não encontrado." });
      }

      if (order.status !== "RECEIVED") {
        return reply.status(400).send({
          error:
            order.status === "DELIVERED"
              ? "Esse pedido já foi entregue. Se houve engano, peça estorno no balcão!"
              : "Esse pedido já está cancelado.",
        });
      }

      const updated = await prisma.order.update({
        where: { id: order.id },
        data: { status: "CANCELLED" },
        include: { items: true },
      });

      eventHub.broadcast({
        type: "ORDER_UPDATED",
        tabId: tab.id,
        tabToken: tab.token,
        orderId: updated.id,
        payload: { status: "CANCELLED" },
      });

      return { order: updated };
    }
  );
}
