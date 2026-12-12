import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import express from "express";
import { AppModule } from "./app.module";
import { loadConfig } from "./config";
import { Database } from "./core/database";
import { RunsService } from "./runs/runs.service";
import { UsersService } from "./users/users.service";

async function main(): Promise<void> {
  const config = loadConfig();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ["log", "warn", "error"],
  });
  app.disable("x-powered-by");
  // Built assets first (hashed files); every other GET falls through to the routes.
  app.use(express.static(config.webDist, { index: false }));

  await app.get(Database).migrate();
  await app.get(RunsService).recoverOrphans();
  const seeded = await app.get(UsersService).seedAdmin(config.adminEmail, config.adminPassword);
  if (seeded) {
    new Logger("Setup").log("First admin created from ADMIN_EMAIL / ADMIN_PASSWORD.");
  }

  app.enableShutdownHooks();
  await app.listen(config.port, config.host);
  new Logger("Server").log(`LWM Testing on http://${config.host}:${config.port}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
