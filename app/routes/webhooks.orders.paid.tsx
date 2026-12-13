import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import db from "../db.server";

type OrderPaidPayload = {
  id?: number | string;
  name?: string;
  confirmation_number?: string | null;
  customer?: { id?: number | string | null } | null;
  line_items?: Array<{
    id?: number | string;
    product_id?: number | string | null;
    variant_id?: number | string | null;
    quantity?: number;
    title?: string;
    variant_title?: string | null;
  }>;
};

// orders/paid: assign license keys from each line item's variant pool.
//
// - Quantity-aware: a line item with quantity 3 gets 3 keys.
// - Idempotent: keys already recorded for this order + line item are
//   counted first, so a webhook retry never double-assigns.
// - Shortfall-safe: if the pool runs out mid-order, the keys that ARE
//   available are still assigned and a KeyShortfall row flags the gap
//   for the merchant. Nothing throws — the webhook always answers 200
//   once the payload is processed.
export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic, payload } = await authenticate.webhook(request);
  console.log(`Received ${topic} webhook for ${shop}`);

  const order = payload as OrderPaidPayload;
  const orderId = order.id != null ? String(order.id) : "";
  const orderName = order.name ?? "";
  // Buyer-identity stamps for authorizing the customer-facing delivery
  // endpoint (thank-you / order-status extension). Guest orders have no
  // customer id; the random confirmation number still proves ownership.
  const customerId =
    order.customer?.id != null ? String(order.customer.id) : null;
  const confirmationNumber = order.confirmation_number ?? null;
  if (!orderId) return new Response();

  for (const item of order.line_items ?? []) {
    if (item.variant_id == null || item.id == null) continue;
    const variantId = String(item.variant_id);
    const lineItemId = String(item.id);
    const quantity = Math.max(0, item.quantity ?? 0);
    if (quantity === 0) continue;

    const pool = await db.keyPool.findFirst({ where: { shop, variantId } });
    if (!pool) continue; // no key pool for this variant — nothing to deliver

    await db.$transaction(async (tx) => {
      // Backfill buyer-identity stamps on keys assigned before they
      // existed, so a webhook retry makes those deliveries viewable by
      // the customer too.
      await tx.licenseKey.updateMany({
        where: {
          poolId: pool.id,
          orderId,
          lineItemId,
          status: "assigned",
          confirmationNumber: null,
        },
        data: { customerId, confirmationNumber },
      });

      const alreadyAssigned = await tx.licenseKey.count({
        where: { poolId: pool.id, orderId, lineItemId, status: "assigned" },
      });
      const needed = quantity - alreadyAssigned;
      if (needed <= 0) return; // retry of a fully delivered line item

      const available = await tx.licenseKey.findMany({
        where: { poolId: pool.id, status: "available" },
        orderBy: { createdAt: "asc" },
        take: needed,
      });

      for (const key of available) {
        await tx.licenseKey.update({
          where: { id: key.id },
          data: {
            status: "assigned",
            orderId,
            orderName,
            lineItemId,
            customerId,
            confirmationNumber,
            assignedAt: new Date(),
          },
        });
      }

      if (available.length < needed) {
        // Flag the gap exactly once per order + line item (unique
        // constraint + skipDuplicates via upsert on the pair).
        await tx.keyShortfall.upsert({
          where: { orderId_lineItemId: { orderId, lineItemId } },
          create: {
            shop,
            orderId,
            orderName,
            lineItemId,
            productId: item.product_id != null ? String(item.product_id) : "",
            variantId,
            productTitle: item.title ?? pool.productTitle,
            requested: needed,
            delivered: available.length,
            customerId,
            confirmationNumber,
          },
          update: {},
        });
        console.log(
          `[license-keys] pool ${pool.id} ran short for order ${orderName}: ` +
            `needed ${needed}, delivered ${available.length}`,
        );
      }
    });
  }

  return new Response();
};
