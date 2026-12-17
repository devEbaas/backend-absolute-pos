// Catálogo de apps de la consola multi-app (admin-pos-dashboard). Vive en
// código y no en una tabla: son pocas y cambian con un deploy, igual que las
// secciones que el dashboard sabe pintar. Cada app declara qué secciones
// tiene; las globales (cotizaciones web, administradores, configuración) no
// pertenecen a ninguna app.

export type AppSlug = 'absolute-pos' | 'absolute-comanda' | 'absolute-agro';

export type AppSection =
  | 'overview'
  | 'businesses'
  | 'comanda-businesses'
  | 'license-requests'
  | 'offline-licenses'
  | 'generate-key'
  | 'demo-requests'
  | 'metrics';

export interface AppDefinition {
  slug: AppSlug;
  name: string;
  tagline: string;
  /** Letra del ícono en el selector y en las tarjetas del hub. */
  letter: string;
  /** Color de acento (hex) — el dashboard lo aplica al cambiar de app. */
  accent: string;
  platforms: string[];
  sections: AppSection[];
}

export const APPS: readonly AppDefinition[] = [
  {
    slug: 'absolute-pos',
    name: 'Absolute POS',
    tagline: 'Punto de venta · escritorio y móvil',
    letter: 'P',
    accent: '#4d9cff',
    platforms: ['Escritorio', 'Móvil', 'Nube'],
    sections: [
      'overview',
      'businesses',
      'license-requests',
      'offline-licenses',
      'generate-key',
      'demo-requests',
      'metrics',
    ],
  },
  {
    slug: 'absolute-comanda',
    name: 'Absolute Comanda',
    tagline: 'Pizzería · caja y comanderas',
    letter: 'C',
    accent: '#b48cff',
    platforms: ['Windows', 'Android', 'Offline'],
    // Generar clave manual llega con la llave propia de Comanda (B3).
    sections: [
      'overview',
      'comanda-businesses',
      'offline-licenses',
      'demo-requests',
    ],
  },
  {
    slug: 'absolute-agro',
    name: 'Absolute Agro',
    tagline: 'Ganadería · Android',
    letter: 'A',
    accent: '#e0a63a',
    platforms: ['Android', 'Offline'],
    sections: ['overview'],
  },
];

export const APP_SLUGS = APPS.map((app) => app.slug);

/** La app de las filas y los clientes anteriores a la consola multi-app. */
export const DEFAULT_APP: AppSlug = 'absolute-pos';

export const isAppSlug = (value: unknown): value is AppSlug =>
  typeof value === 'string' && APPS.some((app) => app.slug === value);
