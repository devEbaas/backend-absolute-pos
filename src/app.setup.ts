import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import helmet from 'helmet';
import type { NextFunction, Request, Response } from 'express';

// Configuración de la app que NO vive en un módulo y por eso hay que repetir en cada arranque: `main.ts` y las pruebas
// e2e la comparten para que una prueba valide exactamente lo mismo que producción (sobre todo `forbidNonWhitelisted`:
// un campo desconocido en un DTO tumba la petición con 400, ver specs/22 §1).
export function configureApp(app: INestApplication): void {
  // El worker de sync del desktop (absolute-pos-app/src/main/sync/realtime.js)
  // habla WebSocket plano (librería `ws`), no Socket.IO — este adapter expone
  // /ws con ese mismo protocolo.
  app.useWebSocketAdapter(new WsAdapter(app));

  // Headers de seguridad HTTP. `crossOriginResourcePolicy: cross-origin` porque los dashboards y la landing viven en
  // otros orígenes. La CSP por defecto de helmet rompe Swagger UI (scripts inline), así que en /docs va sin CSP — la API
  // solo devuelve JSON, la CSP que importa es la del nginx de cada SPA.
  const apiHelmet = helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });
  const docsHelmet = helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false,
  });
  app.use((req: Request, res: Response, next: NextFunction) =>
    req.path.startsWith('/docs')
      ? docsHelmet(req, res, next)
      : apiHelmet(req, res, next),
  );

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
}
