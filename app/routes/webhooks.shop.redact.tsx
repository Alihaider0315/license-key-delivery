import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  // GDPR shop/redact: sent 48 hours after a shop uninstalls the app.
  // Erase everything this app stored for the shop: its sessions, its key
  // pools (license keys cascade-delete with their pool) and its shortfall
  // records.
  await db.session.deleteMany({ where: { shop } });
  await db.keyPool.deleteMany({ where: { shop } });
  await db.keyShortfall.deleteMany({ where: { shop } });

  return new Response();
};
