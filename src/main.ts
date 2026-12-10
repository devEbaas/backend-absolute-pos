import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { version } = require('../../package.json') as { version: string };

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // En producción la app corre detrás de nginx (TLS), así que la IP del socket es la del proxy. `trust proxy` hace que
  // req.ip tome la IP real de X-Forwarded-For — sin esto el límite de intentos (common/throttle) metería a TODOS los
  // clientes en el mismo contador. Por defecto solo se confía en un proxy en la misma máquina ('loopback'); si nginx
  // vive en otro host, poner su IP/subred en TRUST_PROXY. Ojo: confiar en más de lo necesario deja que cualquiera
  // falsifique su IP con el header.
  app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));

  // pos-root-dashboard es un SPA servido desde un origen distinto (no hay
  // reverse proxy compartido) — sin esto, cualquier fetch desde el
  // navegador falla en preflight. DASHBOARD_ORIGINS: lista separada por
  // comas (ej. "https://dashboard.tu-dominio.com,http://localhost:5174").
  // MARKETING_ORIGINS: mismo mecanismo para el sitio público
  // (absolute-systems-web), que llama POST /demo-requests sin auth desde el
  // navegador. Sin ninguna de las dos variables, CORS queda deshabilitado
  // (comportamiento previo).
  const parseOrigins = (value: string | undefined) =>
    (value ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
  const allowedOrigins = [
    ...parseOrigins(process.env.DASHBOARD_ORIGINS),
    ...parseOrigins(process.env.MARKETING_ORIGINS),
  ];
  if (allowedOrigins.length > 0) {
    app.enableCors({ origin: allowedOrigins });
  }

  configureApp(app);

  // Swagger expone el mapa completo de la API: apagado en producción salvo que SWAGGER_ENABLED=true. Sin la variable,
  // queda prendido fuera de producción (desarrollo local).
  const swaggerEnabled = process.env.SWAGGER_ENABLED
    ? process.env.SWAGGER_ENABLED === 'true'
    : process.env.NODE_ENV !== 'production';
  if (swaggerEnabled) {
    setupSwagger(app);
  }

  // HOST=127.0.0.1 hace que el puerto solo se alcance desde la misma máquina (nginx), no desde internet: sin eso,
  // cualquiera puede saltarse nginx (TLS y la IP real para el límite de intentos). Sin la variable escucha en todas las
  // interfaces, como antes.
  const port = process.env.PORT ?? 3000;
  const host = process.env.HOST?.trim();
  if (host) {
    await app.listen(port, host);
  } else {
    await app.listen(port);
  }
}

function parseTrustProxy(value: string | undefined): boolean | number | string {
  const trimmed = value?.trim();
  if (!trimmed) return 'loopback';
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

function setupSwagger(app: NestExpressApplication) {
  const config = new DocumentBuilder()
    .setTitle('Absolute POS — Cloud API')
    .setDescription(
      'Backend remoto: sincronización, estadísticas y administración multi-sucursal para Absolute POS.',
    )
    .setVersion(version)
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        description: 'Device API key o master key',
      },
      'bearer',
    )
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);
}

void bootstrap();
