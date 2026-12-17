import { BadGatewayException, Logger } from '@nestjs/common';
import { AppsService } from './apps.service';
import { APPS, isAppSlug } from './apps.catalog';
import type { PrismaService } from '../prisma/prisma.service';
import type { ComandaAdminClient } from '../comanda-admin/comanda-admin.client';

describe('AppsService', () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  const prisma = {
    business: { count: jest.fn().mockResolvedValue(24) },
    device: { count: jest.fn().mockResolvedValue(61) },
    license: { count: jest.fn().mockResolvedValue(3) },
    offlineLicenseRequest: {
      groupBy: jest.fn().mockResolvedValue([
        { app: 'absolute-pos', _count: { _all: 1 } },
        { app: 'absolute-comanda', _count: { _all: 2 } },
      ]),
    },
    demoRequest: {
      groupBy: jest.fn().mockResolvedValue([
        { app: 'absolute-pos', _count: { _all: 2 } },
        { app: 'absolute-comanda', _count: { _all: 1 } },
      ]),
    },
    webQuoteRequest: { count: jest.fn().mockResolvedValue(4) },
  };
  const comanda = { request: jest.fn() };
  const service = new AppsService(
    prisma as unknown as PrismaService,
    comanda as unknown as ComandaAdminClient,
  );

  beforeEach(() => comanda.request.mockReset());

  const statsOf = async (slug: string) =>
    (await service.overview()).apps.find((a) => a.slug === slug)!.stats;

  it('devuelve las tres apps del catálogo, en orden, con sus secciones', async () => {
    comanda.request.mockResolvedValue([]);
    const res = await service.overview();
    expect(res.apps.map((a) => a.slug)).toEqual([
      'absolute-pos',
      'absolute-comanda',
      'absolute-agro',
    ]);
    expect(res.apps[0].sections).toContain('businesses');
    expect(res.apps[1].sections).toContain('comanda-businesses');
  });

  it('POS: suma licencias por aprobar (en la nube + offline) y leads', async () => {
    comanda.request.mockResolvedValue([]);
    expect(await statsOf('absolute-pos')).toEqual({
      businesses: 24,
      activeLicenses: 61,
      licensesToApprove: 4,
      leadsToContact: 2,
      pending: 6,
    });
  });

  it('Comanda: negocios y cajas activas desde el servidor de comandas, con timeout corto', async () => {
    comanda.request.mockResolvedValue([
      { activeCaja: { id: 'c1' } },
      { activeCaja: null },
    ]);
    const stats = await statsOf('absolute-comanda');
    expect(stats).toEqual({
      businesses: 2,
      activeLicenses: 1,
      licensesToApprove: 2,
      leadsToContact: 1,
      pending: 3,
    });
    expect(comanda.request).toHaveBeenCalledWith('/businesses', {
      timeoutMs: 3000,
    });
  });

  it('Comanda caído: el hub carga igual con contadores en null', async () => {
    comanda.request.mockRejectedValue(new BadGatewayException('caído'));
    const res = await service.overview();
    expect(res.apps[1].stats.businesses).toBeNull();
    // Lo que sí vive en esta base se sigue contando.
    expect(res.apps[1].stats.licensesToApprove).toBe(2);
    expect(res.apps[0].stats.businesses).toBe(24);
  });

  it('Agro: sin negocios propios, pendientes en 0 si no tiene solicitudes', async () => {
    comanda.request.mockResolvedValue([]);
    expect(await statsOf('absolute-agro')).toEqual({
      businesses: null,
      activeLicenses: null,
      licensesToApprove: 0,
      leadsToContact: 0,
      pending: 0,
    });
  });

  it('cotizaciones web son globales, no de una app', async () => {
    comanda.request.mockResolvedValue([]);
    expect((await service.overview()).platform).toEqual({
      webQuotesToContact: 4,
    });
  });

  it('isAppSlug reconoce solo slugs del catálogo', () => {
    expect(APPS.every((a) => isAppSlug(a.slug))).toBe(true);
    expect(isAppSlug('otra')).toBe(false);
  });
});
