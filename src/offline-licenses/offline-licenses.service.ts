import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOfflineLicenseRequestDto } from './dto/create-offline-license-request.dto';
import { generateOfflineLicenseKey } from '../common/license-signing.util';
import { DEFAULT_APP, isAppSlug, type AppSlug } from '../apps/apps.catalog';

@Injectable()
export class OfflineLicensesService {
  constructor(private readonly prisma: PrismaService) {}

  // Llamado sin auth desde el botón "Solicitar Licencia" de absolute-pos-app
  // (ver LicenseView.jsx) — el hardwareId es la única identidad, no hace
  // falta emparejar la instalación primero. Idempotente: una solicitud
  // pending/approved existente se devuelve tal cual; una rejected puede
  // volver a pedirse (reinicia a pending), mismo patrón que LicensesService.
  async request(dto: CreateOfflineLicenseRequestDto) {
    const hardwareId = dto.hardwareId.toUpperCase();
    const app = dto.app ?? DEFAULT_APP;
    const key = { app_hardwareId: { app, hardwareId } };
    const existing = await this.prisma.offlineLicenseRequest.findUnique({
      where: key,
    });

    if (!existing) {
      return this.prisma.offlineLicenseRequest.create({
        data: {
          app,
          hardwareId,
          contactName: dto.contactName,
          businessName: dto.businessName,
        },
      });
    }

    if (existing.status === 'rejected') {
      return this.prisma.offlineLicenseRequest.update({
        where: key,
        data: {
          status: 'pending',
          contactName: dto.contactName ?? existing.contactName,
          businessName: dto.businessName ?? existing.businessName,
          requestedAt: new Date(),
          resolvedAt: null,
          resolvedBy: null,
          licenseKey: null,
        },
      });
    }

    return existing;
  }

  // Público — respuesta mínima a propósito (solo lo que la app necesita
  // para activarse), no expone contactName/businessName/id.
  async getStatus(hardwareId: string, app: AppSlug = DEFAULT_APP) {
    const request = await this.prisma.offlineLicenseRequest.findUnique({
      where: {
        app_hardwareId: { app, hardwareId: hardwareId.toUpperCase() },
      },
    });
    if (!request) {
      return { status: 'none', licenseKey: null };
    }
    return { status: request.status, licenseKey: request.licenseKey };
  }

  findAll(status?: string, app?: AppSlug) {
    return this.prisma.offlineLicenseRequest.findMany({
      where: { ...(status ? { status } : {}), ...(app ? { app } : {}) },
      orderBy: { requestedAt: 'desc' },
    });
  }

  // updateMany + count como guarda atómica contra doble aprobación
  // concurrente, mismo patrón que LicensesService.approve.
  async approve(id: string, adminId: string | null) {
    const request = await this.prisma.offlineLicenseRequest.findUnique({
      where: { id },
    });
    if (!request) {
      throw new NotFoundException(
        'Solicitud de licencia offline no encontrada',
      );
    }

    const licenseKey = generateOfflineLicenseKey(
      request.hardwareId,
      isAppSlug(request.app) ? request.app : DEFAULT_APP,
    );

    const claim = await this.prisma.offlineLicenseRequest.updateMany({
      where: { id, status: 'pending' },
      data: {
        status: 'approved',
        licenseKey,
        resolvedAt: new Date(),
        resolvedBy: adminId,
      },
    });
    if (claim.count === 0) {
      throw new NotFoundException(
        'Solicitud de licencia offline no encontrada o ya procesada',
      );
    }
    return this.prisma.offlineLicenseRequest.findUniqueOrThrow({
      where: { id },
    });
  }

  async reject(id: string, adminId: string | null) {
    const claim = await this.prisma.offlineLicenseRequest.updateMany({
      where: { id, status: 'pending' },
      data: { status: 'rejected', resolvedAt: new Date(), resolvedBy: adminId },
    });
    if (claim.count === 0) {
      throw new NotFoundException(
        'Solicitud de licencia offline no encontrada o ya procesada',
      );
    }
    return this.prisma.offlineLicenseRequest.findUniqueOrThrow({
      where: { id },
    });
  }

  // Corrige de qué app es una solicitud: las de instalaciones de Comanda
  // anteriores a v1.0.0-15 llegaron sin `app` y quedaron como de POS. No
  // toca estado ni clave (la clave ya emitida sigue valiendo: la app de
  // Comanda acepta la llave compartida). Si esa PC ya tiene solicitud en la
  // app destino, 409: hay que resolver una de las dos a mano.
  async moveToApp(id: string, app: AppSlug) {
    const request = await this.prisma.offlineLicenseRequest.findUnique({
      where: { id },
    });
    if (!request) {
      throw new NotFoundException(
        'Solicitud de licencia offline no encontrada',
      );
    }
    if (request.app === app) return request;
    try {
      return await this.prisma.offlineLicenseRequest.update({
        where: { id },
        data: { app },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException(
          'Esa PC ya tiene una solicitud de licencia en la app destino',
        );
      }
      throw err;
    }
  }
}
