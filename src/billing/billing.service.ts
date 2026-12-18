import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { BillingPayment, BillingPlan } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ComandaAdminClient } from '../comanda-admin/comanda-admin.client';
import {
  type BillingStatus,
  computeStatus,
  dateFromYmd,
  dueDateAt,
  dueIndexOf,
  firstDueOnOrAfter,
  isYmd,
  nearestDueDate,
  type SchedulePlan,
  todayIn,
  ymdFromDate,
} from './billing-schedule';
import type { UpsertBillingPlanDto } from './dto/upsert-billing-plan.dto';
import type { CreateBillingPaymentDto } from './dto/create-billing-payment.dto';

/** Apps con negocios propios (Agro todavía no tiene). */
export const BILLING_APPS = ['absolute-pos', 'absolute-comanda'] as const;
export type BillingApp = (typeof BILLING_APPS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const money = (d: { toFixed(n: number): string }) => d.toFixed(2);

type PlanWithPayments = BillingPlan & { payments: BillingPayment[] };

/**
 * Cobranza informativa. Nada aquí bloquea negocios, cajas ni licencias, y
 * ningún otro módulo importa este servicio (ver billing.module.ts).
 */
@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly comanda: ComandaAdminClient,
  ) {}

  async getAccount(app: BillingApp, businessId: string) {
    const plan = await this.findPlan(app, businessId);
    return this.toAccount(app, businessId, plan);
  }

  async upsertPlan(
    app: BillingApp,
    businessId: string,
    dto: UpsertBillingPlanDto,
    actor?: string,
  ) {
    if (dto.startDate !== undefined && !isYmd(dto.startDate)) {
      throw new BadRequestException('startDate no es una fecha válida');
    }
    const existing = await this.prisma.billingPlan.findUnique({
      where: { app_businessId: { app, businessId } },
    });
    const businessName = await this.resolveBusinessName(
      app,
      businessId,
      dto.businessName,
      existing?.businessName,
      actor,
    );

    const startDate =
      dto.startDate ??
      (existing
        ? ymdFromDate(existing.startDate)
        : firstDueOnOrAfter(dto.frequency, dto.dueDay, todayIn()));

    const data = {
      businessName,
      amount: dto.amount,
      frequency: dto.frequency,
      dueDay: dto.dueDay,
      startDate: dateFromYmd(startDate),
      ...(dto.reminderDays !== undefined && { reminderDays: dto.reminderDays }),
      ...(dto.contactName !== undefined && { contactName: dto.contactName }),
      ...(dto.contactPhone !== undefined && { contactPhone: dto.contactPhone }),
      ...(dto.notes !== undefined && { notes: dto.notes }),
      ...(dto.paused !== undefined && { paused: dto.paused }),
    };

    await this.prisma.billingPlan.upsert({
      where: { app_businessId: { app, businessId } },
      create: { app, businessId, createdBy: actor ?? null, ...data },
      update: data,
    });
    return this.getAccount(app, businessId);
  }

  async createPayment(
    app: BillingApp,
    businessId: string,
    dto: CreateBillingPaymentDto,
    actor?: string,
  ) {
    const plan = await this.findPlan(app, businessId);
    if (!plan) {
      throw new NotFoundException('Configura primero el plan de pago');
    }
    for (const [field, value] of [
      ['paidAt', dto.paidAt],
      ['coversFrom', dto.coversFrom],
    ] as const) {
      if (value !== undefined && !isYmd(value)) {
        throw new BadRequestException(`${field} no es una fecha válida`);
      }
    }

    const schedule = toSchedule(plan);
    const today = todayIn();
    const coversFrom =
      dto.coversFrom ?? this.status(plan, today).nextDueDate ?? today;
    const k = dueIndexOf(schedule, coversFrom);
    if (k === null) {
      throw new BadRequestException(
        `${coversFrom} no es un vencimiento del plan; el más cercano es ${nearestDueDate(schedule, coversFrom)}`,
      );
    }
    const periods = dto.periods ?? 1;
    const coversUntil = dueDateAt(schedule, k + periods);

    // Dos pagos vigentes no pueden cubrir el mismo vencimiento.
    const overlap = activePayments(plan).find(
      (p) =>
        ymdFromDate(p.coversFrom) < coversUntil &&
        coversFrom < ymdFromDate(p.coversUntil),
    );
    if (overlap) {
      const free = this.status(plan, today).nextDueDate;
      throw new ConflictException(
        `Ese periodo ya está pagado (pago del ${ymdFromDate(overlap.paidAt)})` +
          (free ? `; el siguiente sin pagar es ${free}` : ''),
      );
    }

    await this.prisma.billingPayment.create({
      data: {
        planId: plan.id,
        amount: dto.amount,
        paidAt: dateFromYmd(dto.paidAt ?? today),
        coversFrom: dateFromYmd(coversFrom),
        periods,
        coversUntil: dateFromYmd(coversUntil),
        method: dto.method ?? null,
        reference: dto.reference ?? null,
        note: dto.note ?? null,
        recordedBy: actor ?? null,
      },
    });
    return this.getAccount(app, businessId);
  }

  async voidPayment(id: string, reason?: string, actor?: string) {
    const payment = UUID.test(id)
      ? await this.prisma.billingPayment.findUnique({
          where: { id },
          include: { plan: true },
        })
      : null;
    if (!payment) throw new NotFoundException('Pago no encontrado');
    if (payment.voidedAt) {
      throw new ConflictException('El pago ya estaba anulado');
    }
    await this.prisma.billingPayment.update({
      where: { id },
      data: {
        voidedAt: new Date(),
        voidedBy: actor ?? null,
        voidReason: reason?.trim() || null,
      },
    });
    return this.getAccount(
      payment.plan.app as BillingApp,
      payment.plan.businessId,
    );
  }

  /** Estado de cada negocio con plan, para los avisos en las listas. */
  async summary(app?: string) {
    const today = todayIn();
    const plans = await this.prisma.billingPlan.findMany({
      where: app ? { app } : {},
      include: { payments: { where: { voidedAt: null } } },
      orderBy: { businessName: 'asc' },
    });
    return plans.map((plan) => {
      const s = this.status(plan, today);
      return {
        app: plan.app,
        businessId: plan.businessId,
        businessName: plan.businessName,
        status: s.status,
        nextDueDate: s.nextDueDate,
        overduePeriods: s.overduePeriods,
        periodsAhead: s.periodsAhead,
      };
    });
  }

  // ------------------------------------------------------------- privados

  private findPlan(app: string, businessId: string) {
    return this.prisma.billingPlan.findUnique({
      where: { app_businessId: { app, businessId } },
      include: {
        payments: {
          // Sin límite: el estado necesita todos (son ~12 por año).
          orderBy: [{ coversFrom: 'desc' }, { createdAt: 'desc' }],
        },
      },
    });
  }

  private status(plan: PlanWithPayments, today: string): BillingStatus {
    return computeStatus(
      toSchedule(plan),
      activePayments(plan).map((p) => ({
        coversFrom: ymdFromDate(p.coversFrom),
        coversUntil: ymdFromDate(p.coversUntil),
      })),
      today,
    );
  }

  /**
   * El nombre se guarda para no depender de la app del negocio al listar.
   * POS: siempre el de la tabla businesses (y valida que exista). Comanda: el
   * que manda el admin; si no viene, se pregunta al servidor de comandas.
   */
  private async resolveBusinessName(
    app: BillingApp,
    businessId: string,
    given: string | undefined,
    current: string | undefined,
    actor?: string,
  ): Promise<string> {
    if (app === 'absolute-pos') {
      const business = UUID.test(businessId)
        ? await this.prisma.business.findUnique({
            where: { id: businessId },
            select: { name: true },
          })
        : null;
      if (!business) throw new NotFoundException('Negocio no encontrado');
      return business.name;
    }
    const name = given?.trim() || current;
    if (name) return name;
    const business = await this.comanda.request<{ name?: string }>(
      `/businesses/${encodeURIComponent(businessId)}`,
      { actor },
    );
    if (!business?.name) throw new NotFoundException('Negocio no encontrado');
    return business.name;
  }

  private toAccount(
    app: string,
    businessId: string,
    plan: PlanWithPayments | null,
  ) {
    if (!plan) {
      return {
        app,
        businessId,
        plan: null,
        status: {
          status: 'no_plan' as const,
          today: todayIn(),
          nextDueDate: null,
          upcomingDueDate: null,
          daysUntilDue: null,
          coveredThrough: null,
          overduePeriods: 0,
          periodsAhead: 0,
          amountDue: '0.00',
        },
        suggestedPayment: null,
        payments: [],
      };
    }

    const today = todayIn();
    const s = this.status(plan, today);
    const periods = Math.max(1, s.overduePeriods);
    return {
      app,
      businessId,
      plan: {
        id: plan.id,
        businessName: plan.businessName,
        amount: money(plan.amount),
        currency: 'MXN',
        frequency: plan.frequency,
        dueDay: plan.dueDay,
        startDate: ymdFromDate(plan.startDate),
        reminderDays: plan.reminderDays,
        contactName: plan.contactName,
        contactPhone: plan.contactPhone,
        notes: plan.notes,
        paused: plan.paused,
        createdBy: plan.createdBy,
        updatedAt: plan.updatedAt,
      },
      status: {
        ...s,
        amountDue: money(plan.amount.mul(s.overduePeriods)),
      },
      suggestedPayment: s.nextDueDate
        ? {
            coversFrom: s.nextDueDate,
            periods,
            amount: money(plan.amount.mul(periods)),
          }
        : null,
      payments: plan.payments.map((p) => ({
        id: p.id,
        amount: money(p.amount),
        paidAt: ymdFromDate(p.paidAt),
        coversFrom: ymdFromDate(p.coversFrom),
        periods: p.periods,
        coversUntil: ymdFromDate(p.coversUntil),
        method: p.method,
        reference: p.reference,
        note: p.note,
        recordedBy: p.recordedBy,
        voidedAt: p.voidedAt,
        voidedBy: p.voidedBy,
        voidReason: p.voidReason,
        createdAt: p.createdAt,
      })),
    };
  }
}

function toSchedule(plan: BillingPlan): SchedulePlan {
  return {
    frequency: plan.frequency === 'yearly' ? 'yearly' : 'monthly',
    dueDay: plan.dueDay,
    startDate: ymdFromDate(plan.startDate),
    reminderDays: plan.reminderDays,
    paused: plan.paused,
  };
}

function activePayments(plan: PlanWithPayments) {
  return plan.payments.filter((p) => p.voidedAt === null);
}
