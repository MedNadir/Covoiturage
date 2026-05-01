import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Server } from 'http';
import request from 'supertest';
import { AppModule } from '../src/app.module';

const futureIso = (daysFromNow: number): string =>
  new Date(Date.now() + daysFromNow * 24 * 3600 * 1000).toISOString();

// Payload de trajet valide réutilisable dans tous les tests
const tripPayload = {
  departureLabel: 'Ottawa',
  departureLat: 45.4215,
  departureLng: -75.6972,
  destinationLabel: 'Collège La Cité',
  destinationLat: 45.4312,
  destinationLng: -75.6089,
  routeGeometry: {},
  departureTime: futureIso(30),
  availableSeats: 3,
};

// Extrait le cookie access_token depuis le header set-cookie
const extractAccessToken = (
  cookies: string | string[] | undefined,
): string | null => {
  const all = Array.isArray(cookies) ? cookies.join(';') : (cookies ?? '');
  const match = all.match(/access_token=([^;]+)/);
  return match ? match[1] : null;
};

// Crée un utilisateur via /auth/register, retourne le JWT (cookie access_token)
const getToken = async (
  server: Server,
  isDriverMode = true,
): Promise<string | null> => {
  const email = `test${Date.now()}-${Math.random().toString(36).slice(2)}@mail.com`;
  const password = 'test1234';
  // Enregistrement de l'utilisateur
  const regRes = await request(server)
    .post('/api/v1/auth/register')
    .send({ email, password, firstName: 'Test', lastName: 'User' });
  const token = extractAccessToken(regRes.headers['set-cookie']);
  // Activation du mode conducteur via la route dédiée
  if (isDriverMode && token) {
    await request(server)
      .patch('/api/v1/users/me/driver-mode')
      .set('Cookie', `access_token=${token}`)
      .send({ enabled: true });
  }
  return token;
};

describe('POST /api/v1/trips — API création trajet', () => {
  let app: INestApplication;
  let server: Server;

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
    server = app.getHttpServer() as Server;
  }, 30000);

  afterAll(async () => {
    await app.close();
  });

  it('201 — conducteur authentifié, données valides', async () => {
    const token = await getToken(server, true);
    const res = await request(server)
      .post('/api/v1/trips')
      .set('Cookie', `access_token=${token}`)
      .send(tripPayload);
    expect(res.status).toBe(201);
    expect((res.body as { driverId: string }).driverId).toBeDefined();
    expect((res.body as { departureLabel: string }).departureLabel).toBe(
      tripPayload.departureLabel,
    );
    expect((res.body as { routeGeometry: object }).routeGeometry).toBeDefined();
  });

  it('201 — création multi-dates avec departureTimes[]', async () => {
    const token = await getToken(server, true);
    const { departureTime: _omit, ...rest } = tripPayload;
    void _omit;
    const first = futureIso(31);
    const second = futureIso(38);
    const res = await request(server)
      .post('/api/v1/trips')
      .set('Cookie', `access_token=${token}`)
      .send({
        ...rest,
        departureTimes: [first, second],
      });

    expect(res.status).toBe(201);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body as { departureTime: string }[]).toHaveLength(2);
    const [tripA, tripB] = res.body as { departureTime: string }[];
    expect(tripA.departureTime).toBe(first);
    expect(tripB.departureTime).toBe(second);
  });

  it('401 — aucun token fourni', async () => {
    const res = await request(server).post('/api/v1/trips').send(tripPayload);
    expect(res.status).toBe(401);
  });

  it('403 — utilisateur sans mode conducteur', async () => {
    const token = await getToken(server, false);
    const res = await request(server)
      .post('/api/v1/trips')
      .set('Cookie', `access_token=${token}`)
      .send(tripPayload);
    expect(res.status).toBe(403);
  });

  it('400 — données invalides', async () => {
    const token = await getToken(server, true);
    const res = await request(server)
      .post('/api/v1/trips')
      .set('Cookie', `access_token=${token}`)
      .send({
        departureLabel: '',
        departureLat: 'not-a-number',
        departureLng: -75.6972,
        destinationLabel: '',
        destinationLat: 45.4312,
        destinationLng: -75.6089,
        routeGeometry: {},
        departureTime: 'invalid-date',
        availableSeats: 0,
      });
    expect(res.status).toBe(400);
  });
});
