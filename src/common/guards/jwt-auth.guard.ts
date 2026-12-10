import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { extractBearerToken } from '../crypto.util';
import { PrismaService } from '../../prisma/prisma.service';

export interface MobileAuthPayload {
  userId: string;
  businessId: string;
  /**
   * `undefined` en el token del dashboard del dueño (`POST /business-admin/login`), que no pasa por un dispositivo.
   * Las rutas móviles usan {@link MobileAuthGuard}, que lo exige.
   */
  deviceId: string;
  role: string;
  username: string;
}

interface JwtClaims {
  sub?: string;
  businessId?: string;
  deviceId?: string;
  role: string;
  username: string;
  /** Solo lo llevan los tokens de administradores de plataforma (`POST /platform-admin/login`). */
  scope?: string;
}

declare module 'express' {
  interface Request {
    auth?: MobileAuthPayload;
  }
}

// Authenticates the JWT issued by POST /auth/login. The mobile write
// endpoints (sales, inventory, cash, products, users) trust this instead
// of DeviceAuthGuard because the token already carries businessId +
// deviceId (proven once at login) alongside the cashier identity needed
// for attribution — callers send one Bearer token per request, not a
// device key on every call.
//
// Tres tipos de JWT comparten el secreto (ver auth.module.ts): el de un dispositivo (`businessId` + `deviceId`), el del
// dashboard del dueño (`businessId`, sin `deviceId`) y el de administradores de plataforma (`scope`, sin `businessId`).
// Este guard acepta los dos de NEGOCIO y rechaza el de plataforma: con `businessId` indefinido Prisma descarta el filtro
// (`where: { businessId: undefined }` no filtra) y una lectura devolvería datos de TODOS los negocios.
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      throw new UnauthorizedException('Token requerido');
    }

    let payload: JwtClaims;
    try {
      payload = await this.jwtService.verifyAsync<JwtClaims>(token);
    } catch {
      throw new UnauthorizedException('Token inválido o expirado');
    }
    if (payload.scope || !payload.sub || !payload.businessId) {
      throw new UnauthorizedException('Token inválido o expirado');
    }

    req.auth = await resolveBusinessSession(this.prisma, {
      userId: payload.sub,
      businessId: payload.businessId,
      deviceId: payload.deviceId,
      username: payload.username,
    });
    return true;
  }
}

/**
 * Revocación sin esperar a que venza el JWT (12 h): en cada petición se confirma contra la base que el usuario sigue
 * activo y, si el token salió de un dispositivo, que ese dispositivo no fue revocado. El rol también se toma de la base
 * — si el dueño le quita "admin" a alguien, deja de valer en la siguiente petición. Son dos búsquedas por llave primaria.
 *
 * El mensaje del dispositivo revocado contiene "Dispositivo" a propósito: absolute-mobile (api_client.dart) lo usa para
 * pasar a su estado de dispositivo revocado en lugar de pedir la contraseña otra vez.
 */
export async function resolveBusinessSession(
  prisma: PrismaService,
  claims: {
    userId: string;
    businessId: string;
    deviceId?: string;
    username: string;
  },
): Promise<MobileAuthPayload> {
  const [user, device] = await Promise.all([
    prisma.user.findUnique({
      where: { id: claims.userId },
      select: { businessId: true, active: true, role: true, username: true },
    }),
    claims.deviceId
      ? prisma.device.findUnique({
          where: { id: claims.deviceId },
          select: { businessId: true, revokedAt: true },
        })
      : Promise.resolve(null),
  ]);

  if (!user || user.businessId !== claims.businessId) {
    throw new UnauthorizedException('Token inválido o expirado');
  }
  if (claims.deviceId) {
    if (!device || device.businessId !== claims.businessId) {
      throw new UnauthorizedException('Token inválido o expirado');
    }
    if (device.revokedAt) {
      throw new UnauthorizedException('Dispositivo revocado');
    }
  }
  if (!user.active) {
    throw new UnauthorizedException(
      'Usuario inactivo. Contacta al administrador',
    );
  }

  return {
    userId: claims.userId,
    businessId: claims.businessId,
    deviceId: claims.deviceId as string,
    role: user.role,
    username: user.username,
  };
}

// Las rutas de la app móvil (specs/22): además de un token de negocio exigen que venga de un DISPOSITIVO emparejado
// (`deviceId`). Sin él, "propio" (el dispositivo y el usuario del token) no significaría nada: el filtro por
// `deviceId: undefined` se descartaría y el dashboard del dueño podría escribir ventas y cajas sin dispositivo.
@Injectable()
export class MobileAuthGuard extends JwtAuthGuard {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    await super.canActivate(context);
    const req = context.switchToHttp().getRequest<Request>();
    if (!req.auth?.deviceId) {
      throw new ForbiddenException(
        'Requiere iniciar sesión desde un dispositivo emparejado',
      );
    }
    return true;
  }
}
