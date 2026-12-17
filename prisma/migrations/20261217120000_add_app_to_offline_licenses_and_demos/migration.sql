-- Consola multi-app (fase 2 · B2): de qué app es cada solicitud de licencia
-- offline y cada solicitud de demo. Las filas existentes quedan como de
-- Absolute POS (el default rellena sin reescribir la tabla en Postgres 11+).

-- AlterTable
ALTER TABLE "offline_license_requests" ADD COLUMN "app" TEXT NOT NULL DEFAULT 'absolute-pos';

-- AlterTable
ALTER TABLE "demo_requests" ADD COLUMN "app" TEXT NOT NULL DEFAULT 'absolute-pos';

-- La unicidad pasa de hardware_id a (app, hardware_id): la misma PC puede
-- pedir licencia de POS y de Comanda. Se crea la nueva antes de quitar la
-- vieja para no quedar ni un momento sin restricción. Como hoy todas las
-- filas son 'absolute-pos' y hardware_id ya era único, no puede fallar.
-- CreateIndex
CREATE UNIQUE INDEX "offline_license_requests_app_hardware_id_key" ON "offline_license_requests"("app", "hardware_id");

-- DropIndex
DROP INDEX "offline_license_requests_hardware_id_key";

-- CreateIndex
CREATE INDEX "offline_license_requests_app_status_idx" ON "offline_license_requests"("app", "status");

-- CreateIndex
CREATE INDEX "demo_requests_app_contacted_idx" ON "demo_requests"("app", "contacted");
