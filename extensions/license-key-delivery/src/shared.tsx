import { useEffect, useState } from "preact/hooks";

// Shared block for the thank-you and order-status surfaces. It fetches the
// buyer's assigned license keys from the app backend
// (app/routes/api.license-keys.tsx), authenticated with a Shopify session
// token. The backend additionally verifies the order belongs to this
// buyer (customer id in the token and/or the order's random confirmation
// number), so keys are never shown to anyone else.
//
// Render states:
//  delivered  -> the key(s), each with a copy button
//  shortfall  -> honest "merchant will follow up" notice
//  pending    -> webhook still in flight; poll a few times, then give up
//                quietly (the order status page will show the key later)
//  none/error -> render nothing (orders without keys stay clean)

export type Surface = "thank-you" | "order-status";

type DeliveredKey = {
  key: string;
  productTitle: string;
  variantTitle: string;
};

type DeliveryResponse =
  | { status: "delivered"; keys: DeliveredKey[]; shortfall: boolean }
  | { status: "shortfall" }
  | { status: "pending" }
  | { status: "none" };

export interface DeliveryBlockProps {
  surface: Surface;
  orderId: string | undefined;
  confirmationNumber: string | undefined;
  variantIds: string[];
  /** App backend origin from the block setting; empty until configured. */
  backendUrl: string | undefined;
  getSessionToken: () => Promise<string>;
}

const MAX_POLLS = 6;
const POLL_INTERVAL_MS = 5000;

export function DeliveryBlock(props: DeliveryBlockProps) {
  const [result, setResult] = useState<DeliveryResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const { surface, orderId, confirmationNumber, backendUrl } = props;
  const variantIdsKey = props.variantIds.join(",");

  useEffect(() => {
    if (!orderId || !backendUrl) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let polls = 0;

    const load = async () => {
      try {
        const token = await props.getSessionToken();
        const response = await fetch(
          `${backendUrl.replace(/\/$/, "")}/api/license-keys?surface=${surface}`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              orderId,
              confirmationNumber,
              variantIds: variantIdsKey ? variantIdsKey.split(",") : [],
            }),
          },
        );
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as DeliveryResponse;
        if (cancelled) return;
        setResult(data);
        if (data.status === "pending" && polls < MAX_POLLS) {
          polls += 1;
          timer = setTimeout(load, POLL_INTERVAL_MS);
        }
      } catch {
        // Network/auth failure: render nothing rather than an error on the
        // buyer's confirmation page. The key remains visible later on the
        // order status page and in the merchant's Assignments page.
        if (!cancelled) setResult({ status: "none" });
      }
    };

    load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surface, orderId, confirmationNumber, backendUrl, variantIdsKey]);

  if (!result || result.status === "none") return null;

  if (result.status === "pending") {
    return (
      <s-section heading="Your license key">
        <s-text>
          Your key is being prepared and will appear here shortly. If you
          leave this page, you can find it any time on your order status
          page.
        </s-text>
      </s-section>
    );
  }

  if (result.status === "shortfall") {
    return (
      <s-section heading="Your license key">
        <s-text>
          We are preparing your key and the store will follow up with it
          shortly. Sorry for the wait — no action is needed from you.
        </s-text>
      </s-section>
    );
  }

  return (
    <s-section heading="Your license key">
      <s-stack direction="block" gap="base">
        <s-text>
          {result.keys.length === 1
            ? "Here is the key for your order — keep it somewhere safe:"
            : "Here are the keys for your order — keep them somewhere safe:"}
        </s-text>
        {result.keys.map((item, index) => {
          const clipboardId = `license-key-${index}`;
          const label = item.variantTitle
            ? `${item.productTitle} — ${item.variantTitle}`
            : item.productTitle;
          return (
            <s-stack key={clipboardId} direction="block" gap="small-200">
              {label ? <s-text type="strong">{label}</s-text> : null}
              <s-stack direction="inline" gap="base" alignItems="center">
                <s-text>{item.key}</s-text>
                <s-clipboard-item
                  id={clipboardId}
                  text={item.key}
                  onCopy={() => setCopiedKey(item.key)}
                />
                <s-button commandFor={clipboardId} command="--copy">
                  {copiedKey === item.key ? "Copied" : "Copy"}
                </s-button>
              </s-stack>
            </s-stack>
          );
        })}
        {result.shortfall ? (
          <s-text>
            One or more keys for this order are still being prepared — the
            store will follow up with the rest shortly.
          </s-text>
        ) : null}
      </s-stack>
    </s-section>
  );
}
