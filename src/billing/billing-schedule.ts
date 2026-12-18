// Calendario de cobro y estado de pago de un negocio. Funciones puras: todo
// trabaja con fechas sin hora ("YYYY-MM-DD") para no desfasarse por zona
// horaria (el servidor está en UTC; un pago del 15 a las 20:00 en México ya
// sería el 16 en UTC). "Hoy" se calcula en BILLING_TZ (America/Mexico_City).
//
// Puramente informativo: nada de esto bloquea negocios, cajas ni licencias.

export const BILLING_FREQUENCIES = ['monthly', 'yearly'] as const;
export type BillingFrequency = (typeof BILLING_FREQUENCIES)[number];

export type BillingStatusCode =
  'no_plan' | 'paused' | 'overdue' | 'due_soon' | 'ahead' | 'current';

export interface SchedulePlan {
  frequency: BillingFrequency;
  /** 1..31; en meses más cortos vence el último día. */
  dueDay: number;
  /** YYYY-MM-DD. El primer vencimiento es el primero en o después de esta fecha. */
  startDate: string;
  reminderDays: number;
  paused: boolean;
}

/** Rango cubierto por un pago vigente: [coversFrom, coversUntil). */
export interface CoverageRange {
  coversFrom: string;
  coversUntil: string;
}

export interface BillingStatus {
  status: BillingStatusCode;
  today: string;
  /** Primer vencimiento sin cubrir (si está vencido, el más viejo). */
  nextDueDate: string | null;
  /** Primer vencimiento sin cubrir desde hoy en adelante. */
  upcomingDueDate: string | null;
  /** nextDueDate − hoy, en días (negativo si está vencido). */
  daysUntilDue: number | null;
  /** Último vencimiento cubierto de la racha que empieza en el primero. */
  coveredThrough: string | null;
  overduePeriods: number;
  /** Vencimientos ya pagados con fecha posterior a hoy. */
  periodsAhead: number;
}

/** Tope de vencimientos que se recorren (~80 años mensuales): evita bucles. */
const MAX_PERIODS = 1000;
const DAY_MS = 86_400_000;

// ---------------------------------------------------------------- fechas

export function todayIn(
  timeZone = process.env.BILLING_TZ || 'America/Mexico_City',
  now = new Date(),
): string {
  // en-CA formatea como YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isYmd(value: string): boolean {
  const m = YMD.exec(value);
  if (!m) return false;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo - 1);
}

/** Días desde 1970-01-01 (UTC) — para restar y comparar fechas. */
export function dayNumber(ymd: string): number {
  return Math.round(Date.parse(`${ymd}T00:00:00Z`) / DAY_MS);
}

export function ymdFromDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function dateFromYmd(ymd: string): Date {
  return new Date(`${ymd}T00:00:00Z`);
}

function daysInMonth(year: number, month0: number): number {
  return new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Vencimiento del mes absoluto `monthIndex` (año*12 + mes0). */
function dueInMonth(monthIndex: number, dueDay: number): string {
  const year = Math.floor(monthIndex / 12);
  const month0 = monthIndex % 12;
  const day = Math.min(dueDay, daysInMonth(year, month0));
  return `${year}-${pad(month0 + 1)}-${pad(day)}`;
}

// ---------------------------------------------------------- vencimientos

function step(frequency: BillingFrequency): number {
  return frequency === 'yearly' ? 12 : 1;
}

/** Mes absoluto del primer vencimiento (el primero en o después de startDate). */
function firstDueMonth(plan: SchedulePlan): number {
  const [y, m] = plan.startDate.split('-').map(Number);
  const startMonth = y * 12 + (m - 1);
  const candidate = dueInMonth(startMonth, plan.dueDay);
  return candidate >= plan.startDate
    ? startMonth
    : startMonth + step(plan.frequency);
}

/**
 * El k-ésimo vencimiento (k ≥ 0). Siempre se recalcula desde dueDay — nunca
 * sumando un mes a la fecha anterior —, así el 31 no se "corre" al 28.
 */
export function dueDateAt(plan: SchedulePlan, k: number): string {
  return dueInMonth(
    firstDueMonth(plan) + k * step(plan.frequency),
    plan.dueDay,
  );
}

/** Índice k de un vencimiento exacto, o null si la fecha no es un vencimiento. */
export function dueIndexOf(plan: SchedulePlan, ymd: string): number | null {
  for (let k = 0; k < MAX_PERIODS; k++) {
    const due = dueDateAt(plan, k);
    if (due === ymd) return k;
    if (due > ymd) return null;
  }
  return null;
}

/** El vencimiento más cercano a una fecha (para sugerirlo en un error). */
export function nearestDueDate(plan: SchedulePlan, ymd: string): string {
  let prev = dueDateAt(plan, 0);
  if (ymd <= prev) return prev;
  for (let k = 1; k < MAX_PERIODS; k++) {
    const due = dueDateAt(plan, k);
    if (due >= ymd) {
      return dayNumber(due) - dayNumber(ymd) < dayNumber(ymd) - dayNumber(prev)
        ? due
        : prev;
    }
    prev = due;
  }
  return prev;
}

function isCovered(due: string, ranges: CoverageRange[]): boolean {
  // Por rango de fechas, no por índice: si el plan cambia de día, los pagos
  // anteriores siguen cubriendo lo que cae dentro de su rango.
  return ranges.some((r) => r.coversFrom <= due && due < r.coversUntil);
}

// ---------------------------------------------------------------- estado

export function computeStatus(
  plan: SchedulePlan,
  ranges: CoverageRange[],
  today: string,
): BillingStatus {
  const horizon = ranges.reduce(
    (max, r) => (r.coversUntil > max ? r.coversUntil : max),
    today,
  );

  let overduePeriods = 0;
  let periodsAhead = 0;
  let nextDueDate: string | null = null;
  let upcomingDueDate: string | null = null;
  let coveredThrough: string | null = null;
  let streak = true;

  for (let k = 0; k < MAX_PERIODS; k++) {
    const due = dueDateAt(plan, k);
    const covered = isCovered(due, ranges);
    if (covered) {
      if (streak) coveredThrough = due;
      if (due > today) periodsAhead++;
    } else {
      streak = false;
      nextDueDate ??= due;
      if (due < today) overduePeriods++;
      else upcomingDueDate ??= due;
    }
    // Basta con llegar al primer pendiente desde hoy y pasar el último pagado.
    if (upcomingDueDate && due >= horizon) break;
  }

  const daysUntilDue =
    nextDueDate === null ? null : dayNumber(nextDueDate) - dayNumber(today);

  let status: BillingStatusCode;
  if (plan.paused) status = 'paused';
  else if (overduePeriods > 0) status = 'overdue';
  else if (daysUntilDue !== null && daysUntilDue <= plan.reminderDays)
    status = 'due_soon';
  else if (periodsAhead > 0) status = 'ahead';
  else status = 'current';

  return {
    status,
    today,
    nextDueDate,
    upcomingDueDate,
    daysUntilDue,
    coveredThrough,
    overduePeriods,
    periodsAhead,
  };
}

/** Primer vencimiento en o después de `from` con el día dado (default de startDate). */
export function firstDueOnOrAfter(
  frequency: BillingFrequency,
  dueDay: number,
  from: string,
): string {
  return dueDateAt(
    { frequency, dueDay, startDate: from, reminderDays: 0, paused: false },
    0,
  );
}
