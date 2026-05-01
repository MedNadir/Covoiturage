import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Auth E2E', () => {
  let app: INestApplication;

  // ✅ Fake Redis (le minimum pour que AuthService ne crash pas)
  const fakeRedis = {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue('OK'),
    del: jest.fn().mockResolvedValue(1),
    exists: jest.fn().mockResolvedValue(0),
    quit: jest.fn().mockResolvedValue('OK'),
    disconnect: jest.fn(),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      // ✅ IMPORTANT: override le token STRING directement
      .overrideProvider('REDIS_CLIENT')
      .useValue(fakeRedis)
      .compile();

    app = moduleFixture.createNestApplication();

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: false,
        transform: true,
      }),
    );

    await app.init();
  }, 30000);

  afterAll(async () => {
    if (app) await app.close();
  });

  const testEmail = `e2e.user+${Date.now()}@example.com`;
  const password = 'Password123!';

  it('POST /api/v1/auth/register -> should create user and return access_token', async () => {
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
    expect(res.body.access_token).toBeDefined();
    expect(res.body.user).toBeDefined();
    expect(res.body.user.email).toBe(testEmail.toLowerCase());
  }, 20000);

  it('POST /api/v1/auth/login -> wrong password should return 401', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: testEmail, password: 'WrongPassword' })
      .expect(401);

    expect(res.body).toBeDefined();
    expect(res.body.statusCode).toBe(401);
  }, 10000);

  it('POST /api/v1/auth/login -> correct password should return access_token', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: testEmail, password })
      .expect(200);

    expect(res.body).toBeDefined();
    expect(res.body.access_token).toBeDefined();
    expect(typeof res.body.access_token).toBe('string');
    expect(res.body.access_token.split('.').length).toBe(3);
  }, 10000);
});
