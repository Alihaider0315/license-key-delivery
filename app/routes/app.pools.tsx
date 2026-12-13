import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Form, useActionData, useLoaderData } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  BlockStack,
  Text,
  Button,
  Banner,
  Select,
  DataTable,
  Badge,
  InlineStack,
} from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { useState } from "react";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

const PRODUCTS_QUERY = `#graphql
  query LicenseKeyProducts {
    products(first: 50) {
      nodes {
        id
        title
        variants(first: 100) {
          nodes { id title }
        }
      }
    }
  }`;

function numericId(gid: string) {
  return gid.split("/").pop() ?? gid;
}

type VariantOption = {
  label: string;
  value: string; // JSON: { productId, variantId, productTitle, variantTitle }
};

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);

  const response = await admin.graphql(PRODUCTS_QUERY);
  const gql: any = await response.json();
  const options: VariantOption[] = [];
  for (const product of gql?.data?.products?.nodes ?? []) {
    for (const variant of product.variants?.nodes ?? []) {
      options.push({
        label:
          variant.title && variant.title !== "Default Title"
            ? `${product.title} — ${variant.title}`
            : product.title,
        value: JSON.stringify({
          productId: numericId(product.id),
          variantId: numericId(variant.id),
          productTitle: product.title,
          variantTitle: variant.title ?? "",
        }),
      });
    }
  }

  const pools = await prisma.keyPool.findMany({
    where: { shop: session.shop },
    orderBy: { createdAt: "asc" },
  });
  const counts = await prisma.licenseKey.groupBy({
    by: ["poolId", "status"],
    where: { pool: { shop: session.shop } },
    _count: { _all: true },
  });
  const countFor = (poolId: string, status: string) =>
    counts.find((c) => c.poolId === poolId && c.status === status)?._count
      ._all ?? 0;

  return json({
    options,
    pools: pools.map((pool) => ({
      id: pool.id,
      productTitle: pool.productTitle,
      variantTitle: pool.variantTitle,
      available: countFor(pool.id, "available"),
      assigned: countFor(pool.id, "assigned"),
      lowThreshold: pool.lowThreshold,
    })),
  });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  const raw = String(form.get("variant") || "");
  let parsed: {
    productId: string;
    variantId: string;
    productTitle: string;
    variantTitle: string;
  };
  try {
    parsed = JSON.parse(raw);
  } catch {
    return json(
      { ok: false, message: "Please pick a product variant first." },
      { status: 400 },
    );
  }

  const existing = await prisma.keyPool.findFirst({
    where: { shop: session.shop, variantId: parsed.variantId },
  });
  if (existing) {
    return json(
      {
        ok: false,
        message: `A key pool already exists for ${parsed.productTitle}${
          parsed.variantTitle && parsed.variantTitle !== "Default Title"
            ? ` — ${parsed.variantTitle}`
            : ""
        }. Open it below to add keys.`,
      },
      { status: 400 },
    );
  }

  await prisma.keyPool.create({
    data: {
      shop: session.shop,
      productId: parsed.productId,
      variantId: parsed.variantId,
      productTitle: parsed.productTitle,
      variantTitle: parsed.variantTitle,
    },
  });
  return json({ ok: true, message: "Key pool created — now add keys to it." });
};

export default function PoolsPage() {
  const { options, pools } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const [variant, setVariant] = useState(options[0]?.value ?? "");

  const rows = pools.map((pool) => [
    pool.variantTitle && pool.variantTitle !== "Default Title"
      ? `${pool.productTitle} — ${pool.variantTitle}`
      : pool.productTitle,
    String(pool.available),
    String(pool.assigned),
    pool.available === 0 ? (
      <Badge tone="critical">Empty — add keys</Badge>
    ) : pool.available < pool.lowThreshold ? (
      <Badge tone="attention">{`Low pool — only ${pool.available} left`}</Badge>
    ) : (
      <Badge tone="success">Healthy</Badge>
    ),
    <Button key={pool.id} url={`/app/pools/${pool.id}`}>
      Manage keys
    </Button>,
  ]);

  return (
    <Page>
      <TitleBar title="Key pools" />
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            {result && (
              <Banner tone={result.ok ? "success" : "critical"}>
                {result.message}
              </Banner>
            )}
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  Create a key pool
                </Text>
                <Text as="p" tone="subdued">
                  A pool holds the license keys for one product variant —
                  game codes, software keys, eSIM codes, vouchers. When an
                  order for that variant is paid, keys are delivered from
                  its pool automatically. Free, with no limit on pools,
                  keys or orders.
                </Text>
                {options.length === 0 ? (
                  <Text as="p">
                    No products found in your store yet. Create a product
                    first, then come back to attach a key pool to it.
                  </Text>
                ) : (
                  <Form method="post">
                    <BlockStack gap="300">
                      <Select
                        label="Product variant"
                        name="variant"
                        options={options}
                        value={variant}
                        onChange={setVariant}
                      />
                      <InlineStack>
                        <Button submit variant="primary">
                          Create pool
                        </Button>
                      </InlineStack>
                    </BlockStack>
                  </Form>
                )}
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  Your pools
                </Text>
                {pools.length === 0 ? (
                  <Text as="p" tone="subdued">
                    No pools yet. Create your first pool above, then add
                    keys to it.
                  </Text>
                ) : (
                  <DataTable
                    columnContentTypes={["text", "numeric", "numeric", "text", "text"]}
                    headings={["Variant", "Available", "Delivered", "Status", ""]}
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
