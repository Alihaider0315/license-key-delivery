import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { Form, useActionData, useLoaderData } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  BlockStack,
  Text,
  Button,
  Banner,
  TextField,
  DataTable,
  Badge,
  InlineStack,
} from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { useState } from "react";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

const CSV_HEADERS = ["key", "keys", "license key", "license_key", "license keys", "code", "codes"];

// Split raw pasted/imported text into candidate key values: one key per
// line; for CSV rows only the first column is the key.
function parseKeyLines(text: string, firstColumnOnly: boolean): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => {
      let value = firstColumnOnly ? (line.split(",")[0] ?? "") : line;
      value = value.trim();
      if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
        value = value.slice(1, -1).trim();
      }
      return value;
    })
    .filter(Boolean);
}

async function addKeysToPool(poolId: string, values: string[]) {
  const unique = [...new Set(values)];
  const existing = await prisma.licenseKey.findMany({
    where: { poolId, keyValue: { in: unique } },
    select: { keyValue: true },
  });
  const existingSet = new Set(existing.map((k) => k.keyValue));
  const fresh = unique.filter((v) => !existingSet.has(v));
  if (fresh.length > 0) {
    await prisma.licenseKey.createMany({
      data: fresh.map((keyValue) => ({ poolId, keyValue })),
    });
  }
  return { added: fresh.length, skipped: unique.length - fresh.length };
}

// CSV-escape one field: quote it only when it contains a comma, quote or
// newline, doubling any inner quotes (RFC 4180).
function csvEscape(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const pool = await prisma.keyPool.findFirst({
    where: { id: params.id, shop: session.shop },
  });
  if (!pool) throw new Response("Pool not found", { status: 404 });

  const url = new URL(request.url);
  if (url.searchParams.get("export") === "available") {
    // Export ONLY undelivered keys: they are the merchant's own unsold
    // inventory (a backup/audit copy). Delivered keys belong to customers
    // and are never bulk-exported.
    const availableKeys = await prisma.licenseKey.findMany({
      where: { poolId: pool.id, status: "available" },
      orderBy: { createdAt: "asc" },
      take: 5000,
      select: { keyValue: true },
    });
    const csv =
      ["key", ...availableKeys.map((k) => csvEscape(k.keyValue))].join(
        "\r\n",
      ) + "\r\n";
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="license-keys-${pool.id}-available.csv"`,
      },
    });
  }

  const keys = await prisma.licenseKey.findMany({
    where: { poolId: pool.id },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 500,
  });
  const available = keys.filter((k) => k.status === "available").length;
  const assigned = keys.filter((k) => k.status === "assigned").length;
  return json({
    pool: {
      id: pool.id,
      productTitle: pool.productTitle,
      variantTitle: pool.variantTitle,
      lowThreshold: pool.lowThreshold,
    },
    available,
    assigned,
    keys: keys.map((k) => ({
      id: k.id,
      keyValue: k.keyValue,
      status: k.status,
      orderName: k.orderName ?? "",
      assignedAt: k.assignedAt ? k.assignedAt.toISOString() : null,
    })),
  });
};

export const action = async ({ request, params }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const pool = await prisma.keyPool.findFirst({
    where: { id: params.id, shop: session.shop },
  });
  if (!pool) throw new Response("Pool not found", { status: 404 });

  const form = await request.formData();
  const intent = String(form.get("intent") || "");

  if (intent === "saveThreshold") {
    const raw = String(form.get("lowThreshold") || "").trim();
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 0 || value > 1000) {
      return json(
        {
          ok: false,
          message: "Low-key alert needs a whole number between 0 and 1000.",
        },
        { status: 400 },
      );
    }
    await prisma.keyPool.update({
      where: { id: pool.id },
      data: { lowThreshold: value },
    });
    return json({
      ok: true,
      message:
        value === 0
          ? "Low-key alert turned off for this pool — it will only warn when the pool is empty."
          : `Low-key alert set: this pool warns when fewer than ${value} keys are left.`,
    });
  }

  if (intent === "deletePool") {
    await prisma.keyPool.delete({ where: { id: pool.id } });
    return redirect("/app/pools");
  }

  if (intent === "deleteKey") {
    const keyId = String(form.get("keyId") || "");
    const deleted = await prisma.licenseKey.deleteMany({
      where: { id: keyId, poolId: pool.id, status: "available" },
    });
    return json({
      ok: deleted.count > 0,
      message:
        deleted.count > 0
          ? "Key deleted."
          : "Only available (undelivered) keys can be deleted.",
    });
  }

  if (intent === "addKeys") {
    const values = parseKeyLines(String(form.get("keys") || ""), false);
    if (values.length === 0) {
      return json(
        { ok: false, message: "Paste at least one key, one per line." },
        { status: 400 },
      );
    }
    const { added, skipped } = await addKeysToPool(pool.id, values);
    return json({
      ok: true,
      message: `Added ${added} key${added === 1 ? "" : "s"}${
        skipped > 0 ? `, skipped ${skipped} duplicate${skipped === 1 ? "" : "s"}` : ""
      }.`,
    });
  }

  if (intent === "importCsv") {
    const file = form.get("csvFile");
    if (!(file instanceof File) || file.size === 0) {
      return json(
        { ok: false, message: "Choose a CSV file to import." },
        { status: 400 },
      );
    }
    const text = await file.text();
    let values = parseKeyLines(text, true);
    if (values.length > 0 && CSV_HEADERS.includes(values[0].toLowerCase())) {
      values = values.slice(1); // header row
    }
    if (values.length === 0) {
      return json(
        { ok: false, message: "No keys found in that CSV — the first column should hold one key per row." },
        { status: 400 },
      );
    }
    const { added, skipped } = await addKeysToPool(pool.id, values);
    return json({
      ok: true,
      message: `Imported ${added} key${added === 1 ? "" : "s"} from CSV${
        skipped > 0 ? `, skipped ${skipped} duplicate${skipped === 1 ? "" : "s"}` : ""
      }. CSV import is free — import as often as you like.`,
    });
  }

  return json({ ok: false, message: "Unknown action." }, { status: 400 });
};

export default function PoolDetailPage() {
  const { pool, keys, available, assigned } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const [keysText, setKeysText] = useState("");
  const [threshold, setThreshold] = useState(String(pool.lowThreshold));

  const title =
    pool.variantTitle && pool.variantTitle !== "Default Title"
      ? `${pool.productTitle} — ${pool.variantTitle}`
      : pool.productTitle;

  const rows = keys.map((key) => [
    key.keyValue,
    key.status === "assigned" ? (
      <Badge tone="info">Delivered</Badge>
    ) : (
      <Badge tone="success">Available</Badge>
    ),
    key.orderName || "—",
    key.assignedAt ? new Date(key.assignedAt).toLocaleString() : "—",
    key.status === "available" ? (
      <Form key={key.id} method="post">
        <input type="hidden" name="intent" value="deleteKey" />
        <input type="hidden" name="keyId" value={key.id} />
        <Button submit tone="critical" size="slim">
          Delete
        </Button>
      </Form>
    ) : (
      "—"
    ),
  ]);

  return (
    <Page backAction={{ content: "Key pools", url: "/app/pools" }}>
      <TitleBar title={title} />
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            {result && (
              <Banner tone={result.ok ? "success" : "critical"}>
                {result.message}
              </Banner>
            )}
            {available < pool.lowThreshold && (
              <Banner tone="warning">
                {available === 0
                  ? "This pool is empty — paid orders for this variant cannot be delivered until you add keys."
                  : `Low pool: only ${available} key${available === 1 ? "" : "s"} left (alert at ${pool.lowThreshold}). Top it up before it runs out mid-order.`}
              </Banner>
            )}
            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd">
                  {title}
                </Text>
                <InlineStack gap="200">
                  <Badge tone="success">{`${available} available`}</Badge>
                  <Badge tone="info">{`${assigned} delivered`}</Badge>
                </InlineStack>
                <Text as="p" tone="subdued">
                  Keys are delivered oldest-first when an order for this
                  variant is paid. A key is never delivered twice.
                </Text>
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  Low-key alert
                </Text>
                <Text as="p" tone="subdued">
                  Warn me on the home page and here when this pool drops
                  below this many available keys. A pool that sells fast
                  needs a higher number than a slow one — 0 turns the
                  alert off (the empty-pool warning still shows).
                </Text>
                <Form method="post">
                  <input type="hidden" name="intent" value="saveThreshold" />
                  <BlockStack gap="300">
                    <TextField
                      label="Alert when fewer than this many keys are left"
                      name="lowThreshold"
                      type="number"
                      value={threshold}
                      onChange={setThreshold}
                      autoComplete="off"
                    />
                    <InlineStack>
                      <Button submit>Save alert level</Button>
                    </InlineStack>
                  </BlockStack>
                </Form>
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  Add keys
                </Text>
                <Form method="post">
                  <input type="hidden" name="intent" value="addKeys" />
                  <BlockStack gap="300">
                    <TextField
                      label="Keys — one per line"
                      name="keys"
                      value={keysText}
                      onChange={setKeysText}
                      multiline={6}
                      autoComplete="off"
                      helpText="Paste a single key or a whole batch. Duplicates already in this pool are skipped."
                    />
                    <InlineStack>
                      <Button submit variant="primary">
                        Add keys
                      </Button>
                    </InlineStack>
                  </BlockStack>
                </Form>
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  Import keys from CSV
                </Text>
                <Text as="p" tone="subdued">
                  One key per row — the first column is used as the key, so
                  exports from key generators and spreadsheets work as-is.
                  A header row (e.g. "key") is skipped automatically. Free
                  and unlimited, like everything in this app.
                </Text>
                <Form method="post" encType="multipart/form-data">
                  <input type="hidden" name="intent" value="importCsv" />
                  <BlockStack gap="300">
                    <input type="file" name="csvFile" accept=".csv,text/csv" />
                    <InlineStack>
                      <Button submit>Import CSV</Button>
                    </InlineStack>
                  </BlockStack>
                </Form>
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="300">
                <InlineStack align="space-between" blockAlign="center">
                  <Text as="h2" variant="headingMd">
                    Keys in this pool
                  </Text>
                  {available > 0 && (
                    <Button url="?export=available">Export available keys (CSV)</Button>
                  )}
                </InlineStack>
                <Text as="p" tone="subdued">
                  Export downloads the undelivered keys as a CSV backup (up
                  to 5,000 per file, oldest first). Delivered keys are never
                  included — they belong to the customers who bought them.
                </Text>
                {keys.length === 0 ? (
                  <Text as="p" tone="subdued">
                    No keys yet — add your first batch above.
                  </Text>
                ) : (
                  <DataTable
                    columnContentTypes={["text", "text", "text", "text", "text"]}
                    headings={["Key", "Status", "Order", "Delivered at", ""]}
                    rows={rows}
                  />
                )}
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  Delete this pool
                </Text>
                <Text as="p" tone="subdued">
                  Deletes the pool and all of its keys, including delivery
                  history for this variant. This cannot be undone.
                </Text>
                <Form method="post">
                  <input type="hidden" name="intent" value="deletePool" />
                  <InlineStack>
                    <Button submit tone="critical">
                      Delete pool
                    </Button>
                  </InlineStack>
                </Form>
              </BlockStack>
            </Card>
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
