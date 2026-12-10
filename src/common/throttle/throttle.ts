import {
  applyDecorators,
  ExecutionContext,
  Logger,
  UseGuards,
} from '@nestjs/common';
import {
  minutes,
  Throttle,
  ThrottlerGuard,
  ThrottlerModuleOptions,
} from '@nestjs/throttler';
import type { Request } from 'express';

// Límite de intentos para los endpoints públicos o de login. NO hay guard global a propósito: /sync/push y /sync/pull
// los llama el worker del desktop cada 30 s (y en ráfagas al sincronizar), y un 429 ahí congela su sync hasta 5 min de
// backoff. Cada endpoint que lo necesita se marca con uno de los decoradores de abajo.
//
// Dos contadores por petición:
//  - `ip`: por IP de origen (req.ip — requiere `trust proxy` en main.ts para ver la IP real detrás de nginx).
//  - `account`: por la cuenta que se intenta usar (dispositivo + usuario, slug + usuario, identifier…), para frenar la
//    fuerza bruta contra UNA cuenta aunque venga de muchas IPs.
// Los valores por defecto son holgados; cada decorador fija los suyos.
//
// Almacenamiento en memoria: basta mientras haya UNA instancia (PM2 fork). Si algún día se pasa a cluster, hace falta
// un storage compartido (Redis) — igual que para el mapa de sockets de SyncGateway.

const THROTTLE_MESSAGE =
  'Demasiados intentos. Espera un momento e inténtalo de nuevo.';

function accountTracker(req: Request): string {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const part = (value: unknown) =>
    typeof value === 'string' ? value.trim().toLowerCase() : '';
  const key = [
    req.device?.id ?? '',
    part(body.businessSlug),
    part(body.username),
    part(body.identifier),
  ].join('|');
  // Sin ningún identificador de cuenta, cae a la IP para no meter a todos en el mismo contador.
  return key.replace(/\|/g, '') ? key : `ip:${req.ip}`;
}

const throttleDisabled = () => process.env.THROTTLE_DISABLED === 'true';

/**
 * Red de seguridad para el contador por IP: si la petición trae X-Forwarded-For pero `req.ip` sigue siendo la IP del
 * socket, el proxy NO es de confianza (TRUST_PROXY mal configurado) y todas las peticiones parecen venir de la misma IP
 * — la de nginx. Contar por IP ahí bloquearía a todos los clientes a la vez, así que ese contador se salta y queda solo
 * el de cuenta. Se loguea una vez para que se corrija TRUST_PROXY.
 */
let warnedUntrustedProxy = false;
function behindUntrustedProxy(context: ExecutionContext): boolean {
  const req = context.switchToHttp().getRequest<Request>();
  if (!req.headers['x-forwarded-for']) return false;
  const untrusted = req.ip === req.socket.remoteAddress;
  if (untrusted && !warnedUntrustedProxy) {
    warnedUntrustedProxy = true;
    new Logger('Throttle').warn(
      'Llega X-Forwarded-For desde un proxy no confiable: el límite por IP queda desactivado. Revisa TRUST_PROXY.',
    );
  }
  return untrusted;
}

export function throttlerOptions(): ThrottlerModuleOptions {
  return {
    throttlers: [
      {
        name: 'ip',
        ttl: minutes(1),
        limit: 300,
        // El skipIf por contador REEMPLAZA al general, por eso repite throttleDisabled.
        skipIf: (context) =>
          throttleDisabled() || behindUntrustedProxy(context),
      },
      {
        name: 'account',
        ttl: minutes(1),
        limit: 300,
        getTracker: (req) => accountTracker(req as Request),
      },
    ],
    // Las e2e hacen login cientos de veces seguidas desde 127.0.0.1.
    skipIf: throttleDisabled,
    errorMessage: THROTTLE_MESSAGE,
  };
}

/** Login humano desde navegador (dashboards): 5/min por cuenta con bloqueo de 15 min, 30 cada 15 min por IP. */
export const ThrottleBrowserLogin = () =>
  applyDecorators(
    UseGuards(ThrottlerGuard),
    Throttle({
      account: { limit: 5, ttl: minutes(1), blockDuration: minutes(15) },
      ip: { limit: 30, ttl: minutes(15) },
    }),
  );

/**
 * POST /auth/login: ya exige la API key del dispositivo (DeviceAuthGuard corre antes), así que el contador por cuenta es
 * dispositivo + usuario. El desktop llama aquí cuando un cajero teclea mal su contraseña local, y varias cajas de una
 * tienda comparten IP pública (NAT) — por eso es más holgado que el login de navegador.
 */
export const ThrottleDeviceLogin = () =>
  applyDecorators(
    UseGuards(ThrottlerGuard),
    Throttle({
      account: { limit: 10, ttl: minutes(1), blockDuration: minutes(5) },
      ip: { limit: 60, ttl: minutes(1) },
    }),
  );

/** Endpoint público por IP (formularios, emparejamiento, licencias offline). */
export const ThrottleByIp = (limit: number, ttl: number) =>
  applyDecorators(
    UseGuards(ThrottlerGuard),
    Throttle({ ip: { limit, ttl }, account: { limit, ttl } }),
  );
