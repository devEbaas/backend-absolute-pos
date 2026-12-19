-- Foto del producto en el servicio de imágenes (R2) del POS de escritorio.
-- Solo agrega una columna opcional: no reescribe filas ni bloquea lecturas.
-- AlterTable
ALTER TABLE "products" ADD COLUMN "image_key" TEXT;
