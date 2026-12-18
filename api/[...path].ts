import type { Request, Response } from "express";
import app, { initializeStore } from "../src/server";

let storeReady: Promise<void> | undefined;

export default async function handler(req: Request, res: Response): Promise<void> {
  storeReady ??= initializeStore();
  await storeReady;
  app(req, res);
}
