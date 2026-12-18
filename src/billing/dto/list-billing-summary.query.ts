import { OptionalAppDto } from '../../apps/app-field';

/** GET /admin/billing/summary?app= — sin `app`, todas las apps. */
export class ListBillingSummaryQuery extends OptionalAppDto {}
