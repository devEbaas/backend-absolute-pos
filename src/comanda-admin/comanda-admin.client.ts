import {
  BadGatewayException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';

const TIMEOUT_MS = 10_000;
const UNREACHABLE = 'No se pudo contactar al servidor de comandas';
const ACTOR_PATTERN = /^[A-Za-z0-9._@-]{1,64}$/;

export interface ComandaRequest {
  method?: 'GET' | 'POST';
  body?: unknown;
  /** username del platform admin — solo auditoría del lado de comandas. */
  actor?: string;
  /** Por defecto 10 s; el hub de apps usa menos para no esperar a comandas. */
  timeoutMs?: number;
}

/**
 * Cliente server-to-server de la API admin del servidor de comandas
 * (absolute-comanda, `/comanda/v1/admin`). La credencial de servicio
 * (COMANDA_ADMIN_API_KEY) vive solo aquí y allá: el dashboard nunca la ve, solo
 * su JWT de platform admin contra este backend.
 *
 * Errores: comandas responde `{error:{code,message}}` con mensajes en español;
 * se reenvían con su status y en la forma de Nest (`statusCode`, `message`,
 * `code`) que ya lee el dashboard. Excepción: un 401/403/503 de comandas
 * significa que la credencial de servicio falta o es inválida — NO es culpa del
 * admin, y reenviar un 401 haría que el dashboard cierre su sesión. Se
 * convierten en 502.
 */
@Injectable()
export class ComandaAdminClient {
  private readonly logger = new Logger(ComandaAdminClient.name);

  async request<T>(path: string, opts: ComandaRequest = {}): Promise<T> {
    const baseUrl = (process.env.COMANDA_API_URL ?? '').replace(/\/+$/, '');
    const apiKey = (process.env.COMANDA_ADMIN_API_KEY ?? '').trim();
    if (!baseUrl || !apiKey) {
      throw new ServiceUnavailableException(
        'La integración con Absolute Comanda no está configurada',
      );
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      Accept: 'application/json',
    };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.actor && ACTOR_PATTERN.test(opts.actor)) {
      headers['X-Admin-Actor'] = opts.actor;
    }

    let res: Response;
    try {
      res = await fetch(`${baseUrl}/comanda/v1/admin${path}`, {
        method: opts.method ?? 'GET',
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: AbortSignal.timeout(opts.timeoutMs ?? TIMEOUT_MS),
      });
    } catch (err) {
      this.logger.warn(
        `${opts.method ?? 'GET'} ${path}: ${(err as Error).name}`,
      );
      throw new BadGatewayException(UNREACHABLE);
    }

    const data: unknown = await res.json().catch(() => undefined);
    if (res.ok) return data as T;

    const upstream = (data as { error?: { code?: unknown; message?: unknown } })
      ?.error;
    const code = typeof upstream?.code === 'string' ? upstream.code : undefined;
    const message =
      typeof upstream?.message === 'string' ? upstream.message : undefined;

    // Comandas sin COMANDA_ADMIN_API_KEY configurada: su mensaje dice justo eso.
    if (res.status === 503 && code === 'ADMIN_NO_CONFIGURADO' && message) {
      this.logger.error(`Comandas: ${message}`);
      throw new BadGatewayException(message);
    }
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      this.logger.error(
        `El servidor de comandas rechazó la credencial de servicio (${res.status} ${code ?? ''})`,
      );
      throw new BadGatewayException(
        'El servidor de comandas rechazó la credencial del admin. Revisa COMANDA_ADMIN_API_KEY.',
      );
    }
    if (res.status >= 500 || !message) {
      this.logger.warn(`${path}: comandas respondió ${res.status}`);
      throw new BadGatewayException(UNREACHABLE);
    }
    throw new HttpException(
      { statusCode: res.status, message, ...(code ? { code } : {}) },
      res.status,
    );
  }
}
