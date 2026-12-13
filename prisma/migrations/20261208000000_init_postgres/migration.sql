-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "scope" TEXT,
    "expires" TIMESTAMP(3),
    "accessToken" TEXT NOT NULL,
    "userId" BIGINT,
    "firstName" TEXT,
    "lastName" TEXT,
    "email" TEXT,
    "accountOwner" BOOLEAN NOT NULL DEFAULT false,
    "locale" TEXT,
    "collaborator" BOOLEAN DEFAULT false,
    "emailVerified" BOOLEAN DEFAULT false,
    "refreshToken" TEXT,
    "refreshTokenExpires" TIMESTAMP(3),

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KeyPool" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "productTitle" TEXT NOT NULL DEFAULT '',
    "variantTitle" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KeyPool_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LicenseKey" (
    "id" TEXT NOT NULL,
    "poolId" TEXT NOT NULL,
    "keyValue" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'available',
    "orderId" TEXT,
    "orderName" TEXT,
    "lineItemId" TEXT,
    "assignedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LicenseKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KeyShortfall" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderName" TEXT NOT NULL DEFAULT '',
    "lineItemId" TEXT NOT NULL,
    "productId" TEXT NOT NULL DEFAULT '',
    "variantId" TEXT NOT NULL DEFAULT '',
    "productTitle" TEXT NOT NULL DEFAULT '',
    "requested" INTEGER NOT NULL,
    "delivered" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KeyShortfall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "KeyPool_shop_idx" ON "KeyPool"("shop");

-- CreateIndex
CREATE UNIQUE INDEX "KeyPool_shop_variantId_key" ON "KeyPool"("shop", "variantId");

-- CreateIndex
CREATE INDEX "LicenseKey_poolId_status_idx" ON "LicenseKey"("poolId", "status");

-- CreateIndex
CREATE INDEX "LicenseKey_orderId_lineItemId_idx" ON "LicenseKey"("orderId", "lineItemId");

-- CreateIndex
CREATE INDEX "KeyShortfall_shop_createdAt_idx" ON "KeyShortfall"("shop", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "KeyShortfall_orderId_lineItemId_key" ON "KeyShortfall"("orderId", "lineItemId");

-- AddForeignKey
ALTER TABLE "LicenseKey" ADD CONSTRAINT "LicenseKey_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "KeyPool"("id") ON DELETE CASCADE ON UPDATE CASCADE;
