import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import {
  Page,
  Layout,
  Text,
  Card,
  Button,
  BlockStack,
  List,
  InlineStack,
  Badge,
  Banner,
} from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const pools = await prisma.keyPool.findMany({
    where: { shop },
    orderBy: { createdAt: "asc" },
  });
  const counts = await prisma.licenseKey.groupBy({
    by: ["poolId", "status"],
    where: { pool: { shop } },
    _count: { _all: true },
  });
  const countFor = (poolId: string, status: string) =>
    counts.find((c) => c.poolId === poolId && c.status === status)?._count
      ._all ?? 0;

  const poolStats = pools.map((pool) => ({
    id: pool.id,
    title:
      pool.variantTitle && pool.variantTitle !== "Default Title"
        ? `${pool.productTitle} — ${pool.variantTitle}`
        : pool.productTitle,
    available: countFor(pool.id, "available"),
    assigned: countFor(pool.id, "assigned"),
    lowThreshold: pool.lowThreshold,
  }));

  return json({
    poolCount: pools.length,
    keysAvailable: poolStats.reduce((sum, p) => sum + p.available, 0),
    keysDelivered: poolStats.reduce((sum, p) => sum + p.assigned, 0),
    lowPools: poolStats.filter((p) => p.available < p.lowThreshold),
  });
};

export default function Index() {
  const { poolCount, keysAvailable, keysDelivered, lowPools } =
    useLoaderData<typeof loader>();

  return (
    <Page>
      <TitleBar title="License Key Delivery" />
      <BlockStack gap="500">
        <Layout>
          <Layout.Section>
            <BlockStack gap="400">
              {lowPools.length > 0 && (
                <Banner tone="warning" title="Key pools running low">
                  <List>
                    {lowPools.map((pool) => (
                      <List.Item key={pool.id}>
                        {pool.title}: only {pool.available} key
                        {pool.available === 1 ? "" : "s"} left — top it up
                        from the Key pools page.
                      </List.Item>
                    ))}
                  </List>
                </Banner>
              )}
              <Card>
                <BlockStack gap="400">
                  <BlockStack gap="200">
                    <Text as="h2" variant="headingMd">
                      Sell keys, codes and vouchers — delivered automatically
                    </Text>
                    <Text variant="bodyMd" as="p">
                      License Key Delivery keeps a pool of keys for each
                      product variant you sell — game codes, software
                      license keys, eSIM codes, gift vouchers. The moment an
                      order is paid, the right number of keys is assigned
                      from the pool and shown to the buyer on the thank-you
                      page and the order status page, with a copy button.
                      No copy-pasting keys into emails by hand, and a key is
                      never delivered twice. (The app does not send email —
                      buyers find their key on those two pages.)
                    </Text>
                    <Text variant="bodyMd" as="p">
                      <b>Free and unlimited.</b> Other key-delivery apps cap
                      their free plans at a handful of orders a month and
                      charge extra for CSV import. Here there are no caps:
                      unlimited pools, unlimited keys, unlimited orders,
                      and CSV import is free.
                    </Text>
                  </BlockStack>
                  <BlockStack gap="200">
                    <Text as="h3" variant="headingMd">
                      Quick start
                    </Text>
                    <List type="number">
                      <List.Item>
                        Open Key pools and create a pool for the variant
                        you sell keys for.
                      </List.Item>
                      <List.Item>
                        Add keys one by one, paste a batch, or import a
                        CSV — the first column is the key.
                      </List.Item>
                      <List.Item>
                        In the checkout editor, add the License Key Delivery
                        block to the thank-you page and the order status
                        page, and set its App backend URL to this app's
                        address — that is where buyers see their key.
                      </List.Item>
                      <List.Item>
                        Sell as usual. Paid orders are delivered from the
                        pool automatically; watch them land on the
                        Assignments page.
                      </List.Item>
                    </List>
                  </BlockStack>
                  <InlineStack gap="300">
                    <Button url="/app/pools" variant="primary">
                      Open key pools
                    </Button>
                    <Button url="/app/assignments">View assignments</Button>
                  </InlineStack>
                </BlockStack>
              </Card>
            </BlockStack>
          </Layout.Section>
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  Your delivery desk
                </Text>
                <InlineStack gap="200">
                  <Badge tone="info">{`${poolCount} pool${poolCount === 1 ? "" : "s"}`}</Badge>
                  <Badge tone="success">{`${keysAvailable} keys ready`}</Badge>
                  <Badge>{`${keysDelivered} delivered`}</Badge>
                </InlineStack>
                <Text as="p" variant="bodyMd">
                  When a pool drops below its own low-key alert threshold
                  (5 by default, changeable per pool), the app warns you
                  here and on the pool page. If a pool runs out mid-order,
                  the keys that are available are still delivered and the
                  gap is flagged on the Assignments page — an order is
                  never left silently half-delivered.
                </Text>
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>
      </BlockStack>
    </Page>
  );
}
