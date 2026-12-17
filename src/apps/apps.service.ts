import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ComandaAdminClient } from '../comanda-admin/comanda-admin.client';
import { APPS, AppSlug } from './apps.catalog';

/**
 * Contadores de una app para el hub. `null` = esa app no lo mide (el
 * dashboard muestra "—"), distinto de 0.
 */
export interface AppStats {
  businesses: number | null;
  activeLicenses: number | null;
  licensesToApprove: number | null;
  leadsToContact: number | null;
  /** licensesToApprove + leadsToContact, lo que va en la pastilla del selector. */
  pending: number | null;
}

const COMANDA_TIMEOUT_MS = 3000;

interface ComandaBusinessSummary {
  activeCaja: unknown;
}

const countByApp = (
  rows: { app: string; _count: { _all: number } }[],
): Map<string, number> => new Map(rows.map((r) => [r.app, r._count._all]));

@Injectable()
export class AppsService {
  private readonly logger = new Logger(AppsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly comanda: ComandaAdminClient,
  ) {}

  async overview() {
    const [
      posBusinesses,
      posActiveLicenses,
      posLicenseRequests,
      offlineRows,
      demoRows,
      comanda,
      webQuotesToContact,
    ] = await Promise.all([
      this.prisma.business.count(),
      this.prisma.device.count({ where: { revokedAt: null } }),
      this.prisma.license.count({ where: { status: 'pending' } }),
      this.prisma.offlineLicenseRequest.groupBy({
        by: ['app'],
        where: { status: 'pending' },
        _count: { _all: true },
      }),
      this.prisma.demoRequest.groupBy({
        by: ['app'],
        where: { contacted: false },
        _count: { _all: true },
      }),
      this.comandaCounts(),
      this.prisma.webQuoteRequest.count({ where: { contacted: false } }),
    ]);

    const offlineByApp = countByApp(offlineRows);
    const demosByApp = countByApp(demoRows);

    // Licencias offline y demos ya traen su app (B2); negocios y licencias
    // en la nube solo existen en POS, y los de Comanda vienen de su servidor.
    const stats = (
      slug: AppSlug,
      base: Pick<AppStats, 'businesses' | 'activeLicenses'>,
      extraLicenses = 0,
    ): AppStats => {
      const licensesToApprove = (offlineByApp.get(slug) ?? 0) + extraLicenses;
      const leadsToContact = demosByApp.get(slug) ?? 0;
      return {
        ...base,
        licensesToApprove,
        leadsToContact,
        pending: licensesToApprove + leadsToContact,
      };
    };

    const bySlug: Record<AppSlug, AppStats> = {
      'absolute-pos': stats(
        'absolute-pos',
        { businesses: posBusinesses, activeLicenses: posActiveLicenses },
        posLicenseRequests,
      ),
      'absolute-comanda': stats('absolute-comanda', comanda),
      'absolute-agro': stats('absolute-agro', {
        businesses: null,
        activeLicenses: null,
      }),
    };

    return {
      apps: APPS.map((app) => ({ ...app, stats: bySlug[app.slug] })),
      // Lo que no es de ninguna app (decidido 16/12/2026: cotizaciones web son globales).
      platform: { webQuotesToContact },
    };
  }

  // Negocios y cajas activas vienen del servidor de comandas. Si no responde
  // (o no está configurado), esos dos contadores van en null y el hub carga.
  private async comandaCounts(): Promise<
    Pick<AppStats, 'businesses' | 'activeLicenses'>
  > {
    try {
      const list = await this.comanda.request<ComandaBusinessSummary[]>(
        '/businesses',
        { timeoutMs: COMANDA_TIMEOUT_MS },
      );
      return {
        businesses: list.length,
        activeLicenses: list.filter((b) => b.activeCaja).length,
      };
    } catch (err) {
      this.logger.warn(
        `Contadores de Comanda no disponibles: ${(err as Error).message}`,
      );
      return { businesses: null, activeLicenses: null };
    }
  }
}
