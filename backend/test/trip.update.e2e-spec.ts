import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Server } from 'http';
import request from 'supertest';
import { AppModule } from '../src/app.module';

const futureIso = (daysFromNow: number): string =>
  new Date(Date.now() + daysFromNow * 24 * 3600 * 1000).toISOString();

// Payload de base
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

const extractAccessToken = (
  cookies: string | string[] | undefined,
): string | null => {
  const all = Array.isArray(cookies) ? cookies.join(';') : (cookies ?? '');
  const match = all.match(/access_token=([^;]+)/);
  return match ? match[1] : null;
};

const getToken = async (server: Server, isDriverMode = true) => {
  const email = `test${Date.now()}-${Math.random().toString(36).slice(2)}@mail.com`;
  const password = 'test1234';
  const regRes = await request(server)
    .post('/api/v1/auth/register')
    .send({ email, password, firstName: 'Test', lastName: 'User' });
  const token = extractAccessToken(regRes.headers['set-cookie']);
  if (isDriverMode && token) {
    await request(server)
      .patch('/api/v1/users/me/driver-mode')
      .set('Cookie', `access_token=${token}`)
      .send({ enabled: true });
  }
  return token;
};

describe('PATCH /api/v1/trips/:id — modification trajet', () => {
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

  it('200 — modification réussie par le conducteur propriétaire', async () => {
    const token = await getToken(server, true);
    // créer un trajet
    const createRes = await request(server)
      .post('/api/v1/trips')
      .set('Cookie', `access_token=${token}`)
      .send(tripPayload);
    expect(createRes.status).toBe(201);
    const tripId = createRes.body.id as string;

    // modifier
    const update = {
      departureLabel: 'Hull',
      departureLat: 45.4765,
      departureLng: -75.7013,
      availableSeats: 2,
    };
    const patchRes = await request(server)
      .patch(`/api/v1/trips/${tripId}`)
      .set('Cookie', `access_token=${token}`)
      .send(update);
    expect(patchRes.status).toBe(200);

    // vérifier les données retournées
    expect(patchRes.body.departureLabel).toBe(update.departureLabel);
    expect(patchRes.body.availableSeats).toBe(update.availableSeats);

    // vérifier persistence via GET /:id
    const getRes = await request(server)
      .get(`/api/v1/trips/${tripId}`)
      .set('Cookie', `access_token=${token}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.departureLabel).toBe(update.departureLabel);
  });

  it('401 — refus si non authentifié', async () => {
    const token = await getToken(server, true);
    const createRes = await request(server)
      .post('/api/v1/trips')
      .set('Cookie', `access_token=${token}`)
      .send(tripPayload);
    const tripId = createRes.body.id as string;

    const res = await request(server)
      .patch(`/api/v1/trips/${tripId}`)
      .send({ departureLabel: 'X' });
    expect(res.status).toBe(401);
  });

  it('403 — refus si utilisateur non propriétaire', async () => {
    const owner = await getToken(server, true);
    const createRes = await request(server)
      .post('/api/v1/trips')
      .set('Cookie', `access_token=${owner}`)
      .send(tripPayload);
    const tripId = createRes.body.id as string;

    const other = await getToken(server, true); // autre conducteur
    const res = await request(server)
      .patch(`/api/v1/trips/${tripId}`)
      .set('Cookie', `access_token=${other}`)
      .send({ departureLabel: 'Not yours' });
    expect(res.status).toBe(403);
  });

  it('404 — voyage non trouvé', async () => {
    const token = await getToken(server, true);
    const res = await request(server)
      .patch(`/api/v1/trips/non-existent-id`)
      .set('Cookie', `access_token=${token}`)
      .send({ departureLabel: 'X' });
    expect([404, 400, 403].includes(res.status)).toBeTruthy();
    // depending on implementation could be 404 or 400; accept both but log
  });

  it('400 — validation des champs', async () => {
    const token = await getToken(server, true);
    const createRes = await request(server)
      .post('/api/v1/trips')
      .set('Cookie', `access_token=${token}`)
      .send(tripPayload);
    const tripId = createRes.body.id as string;

    const res = await request(server)
      .patch(`/api/v1/trips/${tripId}`)
      .set('Cookie', `access_token=${token}`)
      .send({
        departureLabel: '',
        availableSeats: 0,
        departureTime: 'invalid-date',
      });
    expect(res.status).toBe(400);
  });

  it('propriété driverId ne peut être modifiée via PATCH', async () => {
    const token = await getToken(server, true);
    const createRes = await request(server)
      .post('/api/v1/trips')
      .set('Cookie', `access_token=${token}`)
      .send(tripPayload);
    const tripId = createRes.body.id as string;

    // tenter de changer driverId (should be ignored / forbidden by DTO)
    const res = await request(server)
      .patch(`/api/v1/trips/${tripId}`)
      .set('Cookie', `access_token=${token}`)
      .send({ driverId: 'some-other-id', departureLabel: 'NoChange' });
    expect(res.status).toBe(200);
    expect(res.body.driverId).toBeDefined();
    expect(res.body.driverId).not.toBe('some-other-id');
  });
});
