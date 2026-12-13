import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import db from "../db.server";

// Customer-facing delivery endpoint for the thank-you / order-status
// extension (extensions/license-key-delivery).
//
// Auth model — two independent checks, both required to reveal a key:
//  1. A Shopify session token (Authorization: Bearer ...) minted for THIS
//     app on THIS shop. Verified by authenticate.public.checkout /
//     .customerAccount; the shop is taken from the token's `dest` claim,
//     never from the request body, so a token from shop A can never read
//     shop B's keys.
//  2. Proof the order belongs to the buyer: either the token's customer
//     id (`sub`) matches the customer stamped on the assignment at
//     orders/paid time, or the request carries the order's random
//     confirmation number (shown only to the buyer on the thank-you /
//     order-status page). Without this, anyone who completed any checkout
//     on the shop could enumerate sequential order ids and harvest other
//     customers' keys. Guest checkouts have no customer id, so the
//     confirmation number is what authorizes them.
//
// Responses (the extension renders nothing for "none"):
//  { status: "delivered", keys: [...], shortfall: boolean }
//  { status: "shortfall" }  pool ran out; merchant follows up manually
//  { status: "pending" }    order bought a pooled variant but the
//                           orders/paid webhook has not landed yet
//  { status: "none" }       no keys for this order (or not authorized —
//                           deliberately indistinguishable)

type DeliveryRequest = {
  orderId?: string;
  confirmationNumber?: string;
  variantIds?: string[];
};

/** "gid://shopify/Order/123" -> "123"; plain numeric ids pass through. */
function numericId(value: string | undefined | null): string {
  if (!value) return "";
  const tail = value.split("/").pop() ?? "";
  return /^\d+$/.test(tail) ? tail : "";
}

function shopFromDest(dest: string): string {
  try {
    return new URL(dest).hostname;
  } catch {
    return dest;
  }
}

async function handle(request: Request) {
  const url = new URL(request.url);
  const surface = url.searchParams.get("surface");

  // Both helpers validate the same session-token JWT; pick the one that
  // matches the calling surface. OPTIONS preflight is answered inside.
  const { sessionToken, cors } =
    surface === "order-status"
      ? await authenticate.public.customerAccount(request)
      : await authenticate.public.checkout(request);

  const shop = shopFromDest(sessionToken.dest);
  const tokenCustomerId = numericId(sessionToken.sub);

  let body: DeliveryRequest = {};
  if (request.method === "POST") {
    body = (await request.json().catch(() => ({}))) as DeliveryRequest;
  }
  const orderId = numericId(body.orderId ?? url.searchParams.get("orderId"));
  const confirmationNumber = (
    body.confirmationNumber ??
    url.searchParams.get("confirmationNumber") ??
    ""
  ).trim();
  const variantIds = (body.variantIds ?? [])
    .map((id) => numericId(id))
    .filter(Boolean);

  if (!shop || !orderId) {
    return cors(json({ status: "none" as const }));
  }

  const [keys, shortfalls] = await Promise.all([
    db.licenseKey.findMany({
      where: { orderId, status: "assigned", pool: { shop } },
      include: { pool: true },
      orderBy: { assignedAt: "asc" },
    }),
    db.keyShortfall.findMany({ where: { shop, orderId } }),
  ]);

  const authorized = [...keys, ...shortfalls].some(
    (row) =>
      (tokenCustomerId &&
        row.customerId &&
        numericId(row.customerId) === tokenCustomerId) ||
      (confirmationNumber &&
        row.confirmationNumber &&
        row.confirmationNumber === confirmationNumber),
  );

  if ((keys.length > 0 || shortfalls.length > 0) && authorized) {
    if (keys.length === 0) {
      return cors(json({ status: "shortfall" as const }));
    }
    return cors(
      json({
        status: "delivered" as const,
        shortfall: shortfalls.length > 0,
        keys: keys.map((key) => ({
          key: key.keyValue,
          productTitle: key.pool.productTitle,
          variantTitle:
            key.pool.variantTitle === "Default Title"
              ? ""
              : key.pool.variantTitle,
        })),
      }),
    );
  }

  // Nothing assigned (yet). If the buyer just bought a variant that has a
  // key pool, the orders/paid webhook is probably still in flight — tell
  // the extension to show the "appears shortly" state and poll. The
  // thank-you surface sends the purchased variant ids; order-status does
  // not expose them, so there this stays "none" until keys exist.
  if (keys.length === 0 && shortfalls.length === 0 && variantIds.length > 0) {
    const pool = await db.keyPool.findFirst({
      where: { shop, variantId: { in: variantIds } },
      select: { id: true },
    });
    if (pool) return cors(json({ status: "pending" as const }));
  }

  return cors(json({ status: "none" as const }));
}

export const loader = async ({ request }: LoaderFunctionArgs) =>
  handle(request);

export const action = async ({ request }: ActionFunctionArgs) =>
  handle(request);
