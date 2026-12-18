import {
  computeStatus,
  CoverageRange,
  dueDateAt,
  dueIndexOf,
  firstDueOnOrAfter,
  isYmd,
  nearestDueDate,
  SchedulePlan,
  todayIn,
} from './billing-schedule';

const monthly = (over: Partial<SchedulePlan> = {}): SchedulePlan => ({
  frequency: 'monthly',
  dueDay: 15,
  startDate: '2026-09-15',
  reminderDays: 3,
  paused: false,
  ...over,
});

/** Rango de n periodos desde el vencimiento k (como lo guarda el servicio). */
const paid = (plan: SchedulePlan, k: number, n = 1): CoverageRange => ({
  coversFrom: dueDateAt(plan, k),
  coversUntil: dueDateAt(plan, k + n),
});

describe('billing-schedule · vencimientos', () => {
  it('día 31 se recorta al último día del mes y no se corre', () => {
    const plan = monthly({ dueDay: 31, startDate: '2027-01-01' });
    const dues = Array.from({ length: 13 }, (_, k) => dueDateAt(plan, k));
    expect(dues).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
      '2027-05-31',
      '2027-06-30',
      '2027-07-31',
      '2027-08-31',
      '2027-09-30',
      '2027-10-31',
      '2027-11-30',
      '2027-12-31',
      '2028-01-31',
    ]);
  });

  it('febrero bisiesto: 29', () => {
    const plan = monthly({ dueDay: 30, startDate: '2028-02-01' });
    expect(dueDateAt(plan, 0)).toBe('2028-02-29');
    expect(dueDateAt(plan, 1)).toBe('2028-03-30');
  });

  it('el primer vencimiento es el primero en o después de startDate', () => {
    expect(dueDateAt(monthly({ startDate: '2026-12-15' }), 0)).toBe(
      '2026-12-15',
    );
    expect(dueDateAt(monthly({ startDate: '2026-12-16' }), 0)).toBe(
      '2027-01-15',
    );
  });

  it('anual: anclado al mes de startDate', () => {
    const plan = monthly({
      frequency: 'yearly',
      dueDay: 10,
      startDate: '2026-03-01',
    });
    expect(dueDateAt(plan, 0)).toBe('2026-03-10');
    expect(dueDateAt(plan, 1)).toBe('2027-03-10');
    const late = monthly({
      frequency: 'yearly',
      dueDay: 10,
      startDate: '2026-03-11',
    });
    expect(dueDateAt(late, 0)).toBe('2027-03-10');
  });

  it('dueIndexOf y nearestDueDate', () => {
    const plan = monthly();
    expect(dueIndexOf(plan, '2026-11-15')).toBe(2);
    expect(dueIndexOf(plan, '2026-11-16')).toBeNull();
    expect(nearestDueDate(plan, '2026-11-20')).toBe('2026-11-15');
    expect(nearestDueDate(plan, '2026-12-12')).toBe('2026-12-15');
    expect(nearestDueDate(plan, '2020-01-01')).toBe('2026-09-15');
  });

  it('firstDueOnOrAfter', () => {
    expect(firstDueOnOrAfter('monthly', 15, '2026-12-18')).toBe('2027-01-15');
    expect(firstDueOnOrAfter('monthly', 31, '2027-02-01')).toBe('2027-02-28');
  });

  it('isYmd valida fechas reales', () => {
    expect(isYmd('2026-02-28')).toBe(true);
    expect(isYmd('2026-02-29')).toBe(false);
    expect(isYmd('2026-2-1')).toBe(false);
  });
});

describe('billing-schedule · estado', () => {
  const plan = monthly();

  it('sin pagos y con un vencimiento pasado: vencido', () => {
    // sep, oct, nov y dic (15) ya pasaron al 18 de diciembre.
    const s = computeStatus(plan, [], '2026-12-18');
    expect(s.status).toBe('overdue');
    expect(s.overduePeriods).toBe(4);
    expect(s.nextDueDate).toBe('2026-09-15');
    expect(s.upcomingDueDate).toBe('2027-01-15');
    expect(s.coveredThrough).toBeNull();
  });

  it('pagado hasta noviembre: 1 periodo vencido', () => {
    const s = computeStatus(plan, [paid(plan, 0, 3)], '2026-12-18');
    expect(s.status).toBe('overdue');
    expect(s.overduePeriods).toBe(1);
    expect(s.nextDueDate).toBe('2026-12-15');
    expect(s.daysUntilDue).toBe(-3);
    expect(s.coveredThrough).toBe('2026-11-15');
  });

  it('al corriente', () => {
    const s = computeStatus(plan, [paid(plan, 0, 4)], '2026-12-18');
    expect(s.status).toBe('current');
    expect(s.nextDueDate).toBe('2027-01-15');
    expect(s.daysUntilDue).toBe(28);
  });

  it('vence pronto dentro de reminderDays, y vence hoy no es vencido', () => {
    const ranges = [paid(plan, 0, 4)];
    expect(computeStatus(plan, ranges, '2027-01-12').status).toBe('due_soon');
    expect(computeStatus(plan, ranges, '2027-01-11').status).toBe('current');
    const today = computeStatus(plan, ranges, '2027-01-15');
    expect(today.status).toBe('due_soon');
    expect(today.daysUntilDue).toBe(0);
    expect(computeStatus(plan, ranges, '2027-01-16').status).toBe('overdue');
  });

  it('adelantado: 3 periodos a futuro', () => {
    const s = computeStatus(plan, [paid(plan, 0, 7)], '2026-12-18');
    expect(s.status).toBe('ahead');
    expect(s.periodsAhead).toBe(3);
    expect(s.coveredThrough).toBe('2027-03-15');
    expect(s.nextDueDate).toBe('2027-04-15');
  });

  it('hueco: pagado marzo pero no febrero → febrero sigue vencido', () => {
    const p = monthly({ startDate: '2027-01-15' });
    const s = computeStatus(p, [paid(p, 0), paid(p, 2)], '2027-03-20');
    expect(s.status).toBe('overdue');
    expect(s.overduePeriods).toBe(1);
    expect(s.nextDueDate).toBe('2027-02-15');
    expect(s.coveredThrough).toBe('2027-01-15');
  });

  it('startDate futuro y sin pagos: al corriente', () => {
    const p = monthly({ startDate: '2027-03-15' });
    const s = computeStatus(p, [], '2026-12-18');
    expect(s.status).toBe('current');
    expect(s.nextDueDate).toBe('2027-03-15');
    expect(s.overduePeriods).toBe(0);
  });

  it('pausado gana sobre vencido', () => {
    const s = computeStatus(monthly({ paused: true }), [], '2026-12-18');
    expect(s.status).toBe('paused');
    expect(s.overduePeriods).toBe(4);
  });

  it('cambio de día con pagos previos: cuenta por rango de fechas', () => {
    // Pagó sep–nov con día 15 (rango 2026-09-15 … 2026-12-15); ahora paga el 20.
    const ranges = [paid(plan, 0, 3)];
    const moved = monthly({ dueDay: 20 });
    const s = computeStatus(moved, ranges, '2026-12-18');
    expect(s.coveredThrough).toBe('2026-11-20');
    expect(s.nextDueDate).toBe('2026-12-20');
    expect(s.status).toBe('due_soon');
  });

  it('anual', () => {
    const p = monthly({
      frequency: 'yearly',
      dueDay: 1,
      startDate: '2026-02-01',
    });
    expect(computeStatus(p, [paid(p, 0)], '2026-12-18').status).toBe('current');
    expect(computeStatus(p, [paid(p, 0)], '2027-02-02').status).toBe('overdue');
  });
});

describe('billing-schedule · todayIn', () => {
  it('23:30 en México ya es el día siguiente en UTC, pero cuenta como hoy', () => {
    const now = new Date('2026-12-16T05:30:00Z'); // 15-dic 23:30 en CDMX
    expect(todayIn('America/Mexico_City', now)).toBe('2026-12-15');
    expect(todayIn('UTC', now)).toBe('2026-12-16');
  });
});
