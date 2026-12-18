-- Cobranza informativa (admin móvil): plan de pago y pagos registrados por
-- negocio de cualquier app. Solo crea tablas nuevas; no toca businesses ni
-- ninguna tabla existente, y nada del resto del backend las lee (no bloquea).
-- CreateTable
CREATE TABLE "billing_plans" (
    "id" UUID NOT NULL,
    "app" TEXT NOT NULL DEFAULT 'absolute-pos',
    "business_id" TEXT NOT NULL,
    "business_name" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "frequency" TEXT NOT NULL DEFAULT 'monthly',
    "due_day" INTEGER NOT NULL,
    "start_date" DATE NOT NULL,
    "reminder_days" INTEGER NOT NULL DEFAULT 3,
    "contact_name" TEXT,
    "contact_phone" TEXT,
    "notes" TEXT,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "billing_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_payments" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "paid_at" DATE NOT NULL,
    "covers_from" DATE NOT NULL,
    "periods" INTEGER NOT NULL DEFAULT 1,
    "covers_until" DATE NOT NULL,
    "method" TEXT,
    "reference" TEXT,
    "note" TEXT,
    "recorded_by" TEXT,
    "voided_at" TIMESTAMP(3),
    "voided_by" TEXT,
    "void_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "billing_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "billing_plans_app_business_id_key" ON "billing_plans"("app", "business_id");

-- CreateIndex
CREATE INDEX "billing_payments_plan_id_covers_from_idx" ON "billing_payments"("plan_id", "covers_from");

-- AddForeignKey
ALTER TABLE "billing_payments" ADD CONSTRAINT "billing_payments_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "billing_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

