import { JwtService } from '@nestjs/jwt';
import { hashPassword } from '../src/common/password.util';
import {
  createHarness,
  Harness,
  login,
  resetDb,
  seedBusiness,
  seedUser,
  Seed,
} from './helpers/harness';

// Revocación de sesiones sin esperar a que venza el JWT (src/common/guards/jwt-auth.guard.ts resolveBusinessSession y
// platform-admin.guard.ts isActivePlatformAdmin) y secreto propio para los tokens de plataforma (common/platform-jwt.ts).
describe('Revocación de sesiones', () => {
  let h: Harness;
  let seed: Seed;

  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(() => h.close());
  beforeEach(async () => {
    await resetDb(h.prisma);
    seed = await seedBusiness(h.prisma);
  });

  describe('token de dispositivo (mobile)', () => {
    it('sigue funcionando mientras nada cambie', async () => {
      const ana = await seedUser(h.prisma, seed.business.id);
      const s = await login(h, seed, ana);
      await h
        .http()
        .get('/products/with-stock')
        .set('Authorization', s.bearer)
        .expect(200);
    });

    it('usuario desactivado: 401 en la siguiente petición', async () => {
      const ana = await seedUser(h.prisma, seed.business.id);
      const s = await login(h, seed, ana);
      await h.prisma.user.update({
        where: { id: ana.id },
        data: { active: false },
      });
      const res = await h
        .http()
        .get('/products/with-stock')
        .set('Authorization', s.bearer)
        .expect(401);
      expect(res.body.message).toBe(
        'Usuario inactivo. Contacta al administrador',
      );
    });

    it('dispositivo revocado: 401 "Dispositivo revocado" (la app lo usa para su estado de revocado)', async () => {
      const ana = await seedUser(h.prisma, seed.business.id);
      const s = await login(h, seed, ana);
      await h.prisma.device.update({
        where: { id: seed.device.id },
        data: { revokedAt: new Date() },
      });
      const res = await h
        .http()
        .get('/products/with-stock')
        .set('Authorization', s.bearer)
        .expect(401);
      expect(res.body.message).toBe('Dispositivo revocado');
    });
  });

  describe('token del dashboard del dueño', () => {
    const ownerLogin = async () => {
      const res = await h
        .http()
        .post('/business-admin/login')
        .send({
          businessSlug: seed.business.slug,
          username: 'dueno',
          password: 'clave-dueno',
        })
        .expect(201);
      return `Bearer ${res.body.token}`;
    };

    it('si le quitan el rol admin, pierde los reportes en la siguiente petición', async () => {
      const dueno = await seedUser(h.prisma, seed.business.id, {
        username: 'dueno',
        password: 'clave-dueno',
        role: 'admin',
      });
      const bearer = await ownerLogin();
      await h
        .http()
        .get('/reports/overview')
        .set('Authorization', bearer)
        .expect(200);
      await h.prisma.user.update({
        where: { id: dueno.id },
        data: { role: 'cashier' },
      });
      await h
        .http()
        .get('/reports/overview')
        .set('Authorization', bearer)
        .expect(403);
    });
  });

  describe('administradores de plataforma', () => {
    const previous = process.env.PLATFORM_JWT_SECRET;
    afterEach(() => {
      process.env.PLATFORM_JWT_SECRET = previous;
    });

    const seedAdmin = async () =>
      h.prisma.platformAdmin.create({
        data: {
          username: 'root',
          name: 'Root',
          passwordHash: await hashPassword('clave-root'),
        },
      });
    const adminLogin = async () => {
      const res = await h
        .http()
        .post('/platform-admin/login')
        .send({ identifier: 'root', password: 'clave-root' })
        .expect(201);
      return `Bearer ${res.body.token}`;
    };

    it('admin desactivado: 401 en /platform-admins/me y en /admin/*', async () => {
      const admin = await seedAdmin();
      const bearer = await adminLogin();
      await h
        .http()
        .get('/platform-admins/me')
        .set('Authorization', bearer)
        .expect(200);
      await h.prisma.platformAdmin.update({
        where: { id: admin.id },
        data: { active: false },
      });
      await h
        .http()
        .get('/platform-admins/me')
        .set('Authorization', bearer)
        .expect(401);
      await h
        .http()
        .get('/admin/metrics')
        .set('Authorization', bearer)
        .expect(401);
    });

    it('con PLATFORM_JWT_SECRET, un token firmado con JWT_SECRET ya no entra; el login nuevo sí', async () => {
      const admin = await seedAdmin();
      process.env.PLATFORM_JWT_SECRET = 'secreto-de-plataforma-e2e';
      const viejo = await h.app.get(JwtService).signAsync({
        sub: admin.id,
        username: 'root',
        scope: 'platform-admin',
      });
      await h
        .http()
        .get('/admin/metrics')
        .set('Authorization', `Bearer ${viejo}`)
        .expect(401);
      await h
        .http()
        .get('/admin/metrics')
        .set('Authorization', await adminLogin())
        .expect(200);
    });

    it('con PLATFORM_JWT_SECRET, un token de plataforma no pasa la firma de las rutas de negocio', async () => {
      await seedAdmin();
      process.env.PLATFORM_JWT_SECRET = 'secreto-de-plataforma-e2e';
      await h
        .http()
        .get('/products/with-stock')
        .set('Authorization', await adminLogin())
        .expect(401);
    });
  });
});
