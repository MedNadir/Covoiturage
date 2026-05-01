import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Admin security and functional access (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const baseEmail = `admin-security-${Date.now()}`;
  const password = 'Password123!';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: false,
        transform: true,
      }),
    );
    app.setGlobalPrefix('api/v1');
    await app.init();

    prisma = moduleFixture.get<PrismaService>(PrismaService);
  }, 30000);

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  async function registerAndLogin(email: string): Promise<string[]> {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email,
        password,
        firstName: 'Test',
        lastName: 'Security',
        university: 'COV6',
      })
      .expect(201);

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(201);

    const cookies = loginRes.headers['set-cookie'] as string[] | undefined;
    expect(cookies).toBeDefined();
    return cookies ?? [];
  }

  it('returns 401 when an admin endpoint is called without authentication', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/dashboard')
      .expect(401);

    expect(res.body.statusCode).toBe(401);
  });

  it('returns 403 when a non-admin authenticated user calls an admin endpoint', async () => {
    const cookies = await registerAndLogin(`${baseEmail}-passager@example.com`);

    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/dashboard')
      .set('Cookie', cookies)
      .expect(403);

    expect(res.body.statusCode).toBe(403);
    expect(res.body.message).toContain('admin');
  }, 20000);

  it('allows an ADMIN user to read dashboard counters', async () => {
    const email = `${baseEmail}-admin@example.com`;
    await registerAndLogin(email);

    await prisma.user.update({
      where: { email },
      data: { role: Role.ADMIN },
    });

    const reloginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(201);
    const reloginCookies = reloginRes.headers['set-cookie'] as
      | string[]
      | undefined;

    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/dashboard')
      .set('Cookie', reloginCookies ?? [])
      .expect(200);

    expect(res.body).toEqual(
      expect.objectContaining({
        totalUsers: expect.any(Number),
        totalTrips: expect.any(Number),
        totalReservations: expect.any(Number),
        totalPayments: expect.any(Number),
        activeTrips: expect.any(Number),
        pendingReservations: expect.any(Number),
        succeededPayments: expect.any(Number),
      }),
    );
  }, 20000);
});
