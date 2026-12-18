import {
  BadGatewayException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';

const TIMEOUT_MS = 10_000;
const UNREACHABLE = 'No se pudo contactar al servicio de imágenes';

export interface ImageDevicesRequest {
  method?: 'GET' | 'POST';
}

/**
 * Cliente server-to-server de la API admin del Worker de imágenes
 * (absolute-electron-pos/r2-worker, rutas `/admin/*`). La credencial de
 * servicio (IMAGES_ADMIN_API_KEY, el ADMIN_API_KEY del Worker) vive solo aquí y
 * allá: la app admin nunca la ve, solo su JWT de platform admin.
 *
 * Errores: el Worker responde `{error: "<mensaje en español>"}`; se reenvía en
 * la forma de Nest. Excepción: un 401/503 del Worker significa que la
 * credencial de servicio falta o no coincide — no es culpa del admin, y
 * reenviar un 401 cerraría su sesión. Se convierten en 502.
 */
@Injectable()
export class ImageDevicesClient {
  private readonly logger = new Logger(ImageDevicesClient.name);

  async request<T>(path: string, opts: ImageDevicesRequest = {}): Promise<T> {
    const baseUrl = (process.env.IMAGES_WORKER_URL ?? '').replace(/\/+$/, '');
    const apiKey = (process.env.IMAGES_ADMIN_API_KEY ?? '').trim();
    if (!baseUrl || !apiKey) {
      throw new ServiceUnavailableException(
        'El servicio de imágenes no está configurado',
      );
    }

    let res: Response;
    try {
      res = await fetch(`${baseUrl}/admin${path}`, {
        method: opts.method ?? 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      this.logger.warn(
        `${opts.method ?? 'GET'} ${path}: ${(err as Error).name}`,
      );
      throw new BadGatewayException(UNREACHABLE);
    }

    const data: unknown = await res.json().catch(() => undefined);
    if (res.ok) return data as T;

    const upstream = (data as { error?: unknown })?.error;
    const message = typeof upstream === 'string' ? upstream : undefined;

    if (res.status === 401 || res.status === 403 || res.status === 503) {
      this.logger.error(
        `El Worker de imágenes rechazó la credencial de servicio (${res.status})`,
      );
      throw new BadGatewayException(
        'El servicio de imágenes rechazó la credencial. Revisa IMAGES_ADMIN_API_KEY.',
      );
    }
    if (res.status >= 500 || !message) {
      this.logger.warn(`${path}: el Worker respondió ${res.status}`);
      throw new BadGatewayException(UNREACHABLE);
    }
    throw new HttpException({ statusCode: res.status, message }, res.status);
  }
}
