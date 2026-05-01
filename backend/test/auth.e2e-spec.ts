import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Auth E2E', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    // mimic production dev settings used in main.ts
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: false,
        transform: true,
      }),
    );
    app.setGlobalPrefix('api/v1');
    await app.init();
  }, 30000);

  afterAll(async () => {
    await app.close();
  });

  const testEmail = `e2e.user+${Date.now()}@example.com`;
  const password = 'Password123!';

  const extractCookieValue = (
    setCookieHeader: string[] | undefined,
    name: string,
  ): string | null => {
    if (!setCookieHeader?.length) return null;
    const token = setCookieHeader
      .map((entry) => entry.split(';')[0])
      .find((entry) => entry.startsWith(`${name}=`));
    if (!token) return null;
    return token.slice(name.length + 1);
  };

  it('POST /api/v1/auth/register -> should create user and set auth cookies', async () => {
    const payload = {
      email: testEmail,
      password,
      firstName: 'E2E',
      lastName: 'Tester',
      university: 'test',
    };

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send(payload)
      .expect(201);

    expect(res.body).toBeDefined();
    expect(res.body.user).toBeDefined();
    expect(res.body.user.email).toBe(testEmail.toLowerCase());
    const setCookie = res.headers['set-cookie'] as unknown as
      | string[]
      | undefined;
    expect(setCookie).toBeDefined();
    expect(setCookie?.join(';')).toContain('access_token=');
    expect(setCookie?.join(';')).toContain('refresh_token=');
  }, 20000);

  it('POST /api/v1/auth/login -> wrong password should return 401', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: testEmail, password: 'WrongPassword' })
      .expect(401);

    expect(res.body).toBeDefined();
    expect(res.body.statusCode).toBe(401);
  }, 10000);

  it('POST /api/v1/auth/login -> correct password should return user and set cookies', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: testEmail, password })
      .expect(201);

    expect(res.body).toBeDefined();
    expect(res.body.user).toBeDefined();
    expect(res.body.user.email).toBe(testEmail.toLowerCase());
    const setCookie = res.headers['set-cookie'] as unknown as
      | string[]
      | undefined;
    expect(setCookie).toBeDefined();
    expect(setCookie?.join(';')).toContain('access_token=');
    expect(setCookie?.join(';')).toContain('refresh_token=');
  }, 10000);

  it('POST /api/v1/auth/refresh -> reuse d un ancien refresh token invalide toute la famille', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: testEmail, password })
      .expect(201);

    const initialCookies = loginRes.headers['set-cookie'] as string[] | undefined;
    const refreshA = extractCookieValue(initialCookies, 'refresh_token');
    expect(refreshA).toBeTruthy();

    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${refreshA}`])
      .expect(200);

    const rotatedCookies = refreshRes.headers['set-cookie'] as string[] | undefined;
    const refreshB = extractCookieValue(rotatedCookies, 'refresh_token');
    expect(refreshB).toBeTruthy();
    expect(refreshB).not.toEqual(refreshA);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${refreshA}`])
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${refreshB}`])
      .expect(401);
  }, 15000);
});
