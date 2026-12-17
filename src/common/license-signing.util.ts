import { sign } from 'crypto';
import { DEFAULT_APP, type AppSlug } from '../apps/apps.catalog';

// Réplica del esquema de verificación en
// absolute-pos-app/src/main/services/license.service.js (verifySignedLicense):
// firma Ed25519 del hardwareId, codificada en hex con el prefijo "POS2-".
// La llave privada es la contraparte de la pública embebida en el cliente —
// solo con ella se pueden generar licencias válidas. Ver
// absolute-pos-app/documentation/LICENSE_HARDENING_PLAN.md.
//
// Compartida entre offline-licenses (flujo "Solicitar Licencia") y licenses
// (flujo "Generar licencia manual" del dashboard).
//
// Llave por app (fase 2 · B3, decidido 16/12/2026): Absolute Comanda firma con
// OFFLINE_LICENSE_PRIVATE_KEY_COMANDA, para que una clave de POS no active
// Comanda ni al revés. El prefijo sigue siendo "POS2-" (es el formato, no el
// producto). Mientras esa variable esté vacía, Comanda firma con la llave
// compartida como hasta hoy — así este código se puede desplegar antes de
// que la app de Comanda acepte su llave nueva. Activar = poner el secret.
// Las licencias ya emitidas con la llave compartida siguen valiendo: la app
// de Comanda acepta las dos llaves públicas.
const LICENSE_KEY_V2_PREFIX = 'POS2-';

const SHARED_KEY_ENV = 'OFFLINE_LICENSE_PRIVATE_KEY';
const APP_KEY_ENV: Partial<Record<AppSlug, string>> = {
  'absolute-comanda': 'OFFLINE_LICENSE_PRIVATE_KEY_COMANDA',
};

/** Qué variable firma las licencias de esa app ahora mismo. */
export function signingKeyEnvFor(app: AppSlug = DEFAULT_APP): string {
  const own = APP_KEY_ENV[app];
  return own && process.env[own]?.trim() ? own : SHARED_KEY_ENV;
}

function loadPrivateKeyPem(app: AppSlug): string {
  const envName = signingKeyEnvFor(app);
  const base64 = process.env[envName]?.trim();
  if (!base64) {
    throw new Error(`${envName} no está configurado`);
  }
  return Buffer.from(base64, 'base64').toString('utf8');
}

export function generateOfflineLicenseKey(
  hardwareId: string,
  app: AppSlug = DEFAULT_APP,
): string {
  const privateKeyPem = loadPrivateKeyPem(app);
  const signature = sign(null, Buffer.from(hardwareId, 'utf8'), privateKeyPem);
  return `${LICENSE_KEY_V2_PREFIX}${signature.toString('hex').toUpperCase()}`;
}
