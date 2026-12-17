import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ComandaAdminClient } from '../comanda-admin/comanda-admin.client';
import { APPS, AppDefinition, AppSlug } from './apps.catalog';

/**
 * Contadores de una app para el hub. `null` = esa app todavía no lo mide
 * (el dashboard muestra "—"), distinto de 0.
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

const EMPTY: AppStats = {
  businesses: null,
  activeLicenses: null,
  licensesToApprove: null,
  leadsToContact: null,
  pending: null,
};

interface ComandaBusinessSummary {
  activeCaja: unknown;
}

@Injectable()
export class AppsService {
  private readonly logger = new Logger(AppsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly comanda: ComandaAdminClient,
  ) {}

  async overview() {
    const [pos, comanda, webQuotesToContact] = await Promise.all([
      this.posStats(),
      this.comandaStats(),
      this.prisma.webQuoteRequest.count({ where: { contacted: false } }),
    ]);
    const stats: Record<AppSlug, AppStats> = {
      'absolute-pos': pos,
      'absolute-comanda': comanda,
      'absolute-agro': EMPTY,
    };
    return {
      apps: APPS.map((app: AppDefinition) => ({
        ...app,
        stats: stats[app.slug],
      })),
      // Lo que no es de ninguna app (decidido 16/12/2026: cotizaciones web son globales).
      platform: { webQuotesToContact },
    };
  }

  // Hasta que las solicitudes offline y las demos lleven `app` (fase 2, B2),
  // todas se cuentan como de Absolute POS — es lo que el backend sabe hoy.
  private async posStats(): Promise<AppStats> {
    const [
      businesses,
      activeLicenses,
      licenseRequests,
      offlineRequests,
      leadsToContact,
    ] = await Promise.all([
      this.prisma.business.count(),
      this.prisma.device.count({ where: { revokedAt: null } }),
      this.prisma.license.count({ where: { status: 'pending' } }),
      this.prisma.offlineLicenseRequest.count({ where: { status: 'pending' } }),
      this.prisma.demoRequest.count({ where: { contacted: false } }),
    ]);
    const licensesToApprove = licenseRequests + offlineRequests;
    return {
      businesses,
      activeLicenses,
      licensesToApprove,
      leadsToContact,
      pending: licensesToApprove + leadsToContact,
    };
  }

  // Negocios y cajas activas vienen del servidor de comandas. Si no responde
  // (o no está configurado), el hub sigue cargando con "—" para Comanda.
  private async comandaStats(): Promise<AppStats> {
    try {
      const list = await this.comanda.request<ComandaBusinessSummary[]>(
        '/businesses',
        { timeoutMs: COMANDA_TIMEOUT_MS },
      );
      return {
        ...EMPTY,
        businesses: list.length,
        activeLicenses: list.filter((b) => b.activeCaja).length,
      };
    } catch (err) {
      this.logger.warn(
        `Contadores de Comanda no disponibles: ${(err as Error).message}`,
      );
      return EMPTY;
    }
  }
}
