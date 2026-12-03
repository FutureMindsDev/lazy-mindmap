import { createVercelHandler } from "../server/vercelHandler.mjs";

let cachedHandler = null;

function getHandler() {
  if (!cachedHandler) {
    cachedHandler = createVercelHandler();
  }
  return cachedHandler;
}

export default async function handler(req, res) {
  return getHandler()(req, res);
}

export { createVercelHandler };
