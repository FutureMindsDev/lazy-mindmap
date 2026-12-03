import type { IncomingMessage, ServerResponse } from "node:http";
import type { ApiMiddlewareOptions } from "./api.d.mts";

export interface VercelHandlerOptions extends ApiMiddlewareOptions {
  dataDir?: string;
}

export function restoreRequestUrl(req: { url?: string }): string;

export function createVercelHandler(
  options?: VercelHandlerOptions
): (req: IncomingMessage, res: ServerResponse) => Promise<void>;
