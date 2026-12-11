import "dotenv/config";
import Fastify from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import path from "path";
import fs from "fs";
import { registerPublicRoutes, ensureSettings } from "./routes/public";
import { registerAdminRoutes } from "./routes/admin";
import { prisma } from "./prisma";

async function bootstrap() {
  const app = Fastify({
    logger: true,
    trustProxy: true,
  });

  const corsOriginEnv = process.env.CORS_ORIGIN || "*";
  const allowedOrigins =
    corsOriginEnv === "*"
      ? true
      : corsOriginEnv.split(",").map((o) => o.trim());

  await app.register(cors, {
    origin: allowedOrigins,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  });

  await app.register(jwt, {
    secret: process.env.JWT_SECRET || "bar-fefe-super-secret-jwt-key",
  });

  await app.register(multipart, {
    limits: {
      fileSize: 8 * 1024 * 1024, // 8MB max per photo
    },
  });

  const uploadsDir = path.resolve(__dirname, "..", "uploads");
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  await app.register(fastifyStatic, {
    root: uploadsDir,
    prefix: "/uploads/",
  });

  await registerPublicRoutes(app);
  await registerAdminRoutes(app, uploadsDir);

  const port = Number(process.env.PORT || 3333);
  const host = process.env.HOST || "0.0.0.0";

  await ensureSettings();

  await app.listen({ port, host });
  app.log.info(`Bar do Fefe API rodando em http://${host}:${port}`);

  const shutdown = async () => {
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

bootstrap().catch((err) => {
  console.error("Erro fatal ao iniciar servidor:", err);
  process.exit(1);
});
