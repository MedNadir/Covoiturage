import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Users E2E - Profile Management', () => {
  let app: INestApplication;

  const fakeRedis = {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue('OK'),
    del: jest.fn().mockResolvedValue(1),
    exists: jest.fn().mockResolvedValue(0),
    quit: jest.fn().mockResolvedValue('OK'),
    disconnect: jest.fn(),
  };

  // Helpers
  const password = 'Password123!';
  const testEmail = `e2e.user+${Date.now()}@example.com`;

  const register = async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: testEmail,
        password,
        firstName: 'Lydia',
        lastName: 'Kada',
        university: 'lacite',
      })
      .expect(201);

    return res.body.access_token as string;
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
        transform: true,
      }),
    );

    await app.init();
  }, 30000);

  afterAll(async () => {
    if (app) await app.close();
  });

  it('GET /api/v1/users/me should reject without token', async () => {
    await request(app.getHttpServer()).get('/api/v1/users/me').expect(401);
  });

  it('GET /api/v1/users/me should return profile with token', async () => {
    const token = await register();

    const res = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(res.body).toBeDefined();
    expect(res.body.email).toBe(testEmail.toLowerCase());
    expect(res.body.firstName).toBeDefined();
    expect(res.body.lastName).toBeDefined();
  });

  it('PATCH /api/v1/users/me should update profile', async () => {
    const token = await register();

    const updatePayload = {
      firstName: 'UpdatedFirst',
      lastName: 'UpdatedLast',
    };

    const res = await request(app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send(updatePayload)
      .expect(200);

    expect(res.body).toBeDefined();
    expect(res.body.firstName).toBe('UpdatedFirst');
    expect(res.body.lastName).toBe('UpdatedLast');

    // Vérifie que GET renvoie bien les updates
    const res2 = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(res2.body.firstName).toBe('UpdatedFirst');
    expect(res2.body.lastName).toBe('UpdatedLast');
  });
});
