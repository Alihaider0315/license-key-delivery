import "@shopify/ui-extensions/preact";
import type { Api } from "@shopify/ui-extensions/customer-account.order-status.block.render";
import { render } from "preact";
import { DeliveryBlock } from "./shared";

// One extension, two surfaces: the global `shopify` object's type differs
// per target, so each entry casts it to its own target API.
const api = shopify as unknown as Api;

// Order status page block (customer-account.order-status.block.render).
// This is where the buyer finds their key later — from the confirmation
// email link or their account — so it must keep working long after
// checkout. The order always exists here; if no keys were assigned to it
// the block renders nothing.
export default function OrderStatusBlock() {
  const order = api.order.value;
  const backendUrl = api.settings.value.app_backend_url as
    | string
    | undefined;

  return (
    <DeliveryBlock
      surface="order-status"
      orderId={order?.id}
      confirmationNumber={order?.confirmationNumber}
      variantIds={[]}
      backendUrl={backendUrl}
      getSessionToken={() => api.sessionToken.get()}
    />
  );
}

render(<OrderStatusBlock />, document.body);
