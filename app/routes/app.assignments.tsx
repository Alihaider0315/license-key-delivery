import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  BlockStack,
  Text,
  Banner,
  DataTable,
} from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);

  const assigned = await prisma.licenseKey.findMany({
    where: { status: "assigned", pool: { shop: session.shop } },
    orderBy: { assignedAt: "desc" },
    take: 100,
    include: { pool: true },
  });
  const shortfalls = await prisma.keyShortfall.findMany({
    where: { shop: session.shop },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  return json({
    assignments: assigned.map((key) => ({
      id: key.id,
      keyValue: key.keyValue,
      orderName: key.orderName ?? "",
      product:
        key.pool.variantTitle && key.pool.variantTitle !== "Default Title"
          ? `${key.pool.productTitle} — ${key.pool.variantTitle}`
          : key.pool.productTitle,
      assignedAt: key.assignedAt ? key.assignedAt.toISOString() : null,
    })),
    shortfalls: shortfalls.map((s) => ({
      id: s.id,
      orderName: s.orderName || s.orderId,
      productTitle: s.productTitle,
      requested: s.requested,
      delivered: s.delivered,
      createdAt: s.createdAt.toISOString(),
    })),
  });
};

export default function AssignmentsPage() {
  const { assignments, shortfalls } = useLoaderData<typeof loader>();

  const rows = assignments.map((a) => [
    a.orderName || "—",
    a.product,
    a.keyValue,
    a.assignedAt ? new Date(a.assignedAt).toLocaleString() : "—",
  ]);

  return (
    <Page>
      <TitleBar title="Assignments" />
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            {shortfalls.length > 0 && (
              <Banner tone="critical" title="Some orders did not get all their keys">
                <BlockStack gap="200">
                  {shortfalls.map((s) => (
                    <Text key={s.id} as="p">
                      Order {s.orderName} ({s.productTitle}): {s.delivered} of{" "}
                      {s.requested} key{s.requested === 1 ? "" : "s"} delivered
                      on {new Date(s.createdAt).toLocaleString()}. Top up the
                      pool and send the remaining key
                      {s.requested - s.delivered === 1 ? "" : "s"} to the
                      customer manually.
                    </Text>
                  ))}
                </BlockStack>
              </Banner>
            )}
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  Recent key deliveries
                </Text>
                {assignments.length === 0 ? (
                  <Text as="p" tone="subdued">
                    Nothing delivered yet. When a paid order contains a
                    variant that has a key pool, its keys appear here.
                  </Text>
                ) : (
                  <DataTable
                    columnContentTypes={["text", "text", "text", "text"]}
                    headings={["Order", "Product", "Key delivered", "When"]}
                    rows={rows}
                  />
                )}
              </BlockStack>
            </Card>
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
