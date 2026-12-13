-- AlterTable
ALTER TABLE "LicenseKey" ADD COLUMN "customerId" TEXT;
ALTER TABLE "LicenseKey" ADD COLUMN "confirmationNumber" TEXT;

-- AlterTable
ALTER TABLE "KeyShortfall" ADD COLUMN "customerId" TEXT;
ALTER TABLE "KeyShortfall" ADD COLUMN "confirmationNumber" TEXT;
