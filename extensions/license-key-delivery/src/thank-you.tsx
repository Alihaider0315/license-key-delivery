import "@shopify/ui-extensions/preact";
import type { Api } from "@shopify/ui-extensions/purchase.thank-you.block.render";
import { render } from "preact";
import { DeliveryBlock } from "./shared";

// One extension, two surfaces: the global `shopify` object's type differs
// per target, so each entry casts it to its own target API.
const api = shopify as unknown as Api;

// Thank-you page block (purchase.thank-you.block.render). The order may
// not be fully created when this renders and the orders/paid webhook may
// not have landed yet — the backend answers "pending" in that window and
// the block polls briefly, then leaves the order status page to show it.
export default function ThankYouBlock() {
  const confirmation = api.orderConfirmation.value;
  const variantIds = api.lines.value
    .map((line) => line.merchandise.id)
    .filter(Boolean);
  const backendUrl = api.settings.value.app_backend_url as
    | string
    | undefined;

  return (
    <DeliveryBlock
      surface="thank-you"
      orderId={confirmation?.order?.id}
      confirmationNumber={confirmation?.number}
      variantIds={variantIds}
      backendUrl={backendUrl}
      getSessionToken={() => api.sessionToken.get()}
    />
  );
}

render(<ThankYouBlock />, document.body);
