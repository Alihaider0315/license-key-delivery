import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  // GDPR customers/redact: Shopify asks the app to erase the personal
  // data it holds for a customer. This app stores no customer personal
  // data — key pools, license keys and assignment records are keyed by
  // shop, product variant and order id only (no customer names, emails
  // or addresses), so there is nothing to redact. Acknowledging with a
  // 200 response is all that is required.
  return new Response();
};
