import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Server } from 'http';
import request from 'supertest';
import { AppModule } from '../src/app.module';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Extrait le cookie access_token depuis le header set-cookie */
const extractAccessToken = (
  cookies: string | string[] | undefined,
): string | null => {
  const all = Array.isArray(cookies) ? cookies.join(';') : (cookies ?? '');
  const match = all.match(/access_token=([^;]+)/);
  return match ? match[1] : null;
};

/** Cree un utilisateur via /auth/register et retourne le JWT (cookie access_token) */
const getToken = async (
  server: Server,
  isDriverMode = true,
): Promise<string | null> => {
  const email = `delete-test-${Date.now()}-${Math.random().toString(36).slice(2)}@mail.com`;
  const regRes = await request(server)
    .post('/api/v1/auth/register')
    .send({ email, password: 'test1234', firstName: 'Test', lastName: 'User' });
  const token = extractAccessToken(regRes.headers['set-cookie']);
  if (isDriverMode && token) {
    await request(server)
      .patch('/api/v1/users/me/driver-mode')
      .set('Cookie', `access_token=${token}`)
      .send({ enabled: true });
  }
  return token;
};

/** Payload de trajet valide */
const tripPayload = {
  departureLabel: 'Ottawa Centre',
  departureLat: 45.4215,
  departureLng: -75.6972,
  destinationLabel: 'College La Cite',
  destinationLat: 45.4312,
  destinationLng: -75.6089,
  routeGeometry: {},
  departureTime: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
  availableSeats: 3,
  price: 10,
};

/** Cree un trajet et retourne son id */
const createTrip = async (server: Server, token: string): Promise<string> => {
  const res = await request(server)
    .post('/api/v1/trips')
    .set('Cookie', `access_token=${token}`)
    .send(tripPayload);
  expect(res.status).toBe(201);
  return (res.body as { id: string }).id;
};

// ─── Suite de tests ───────────────────────────────────────────────────────────

describe('DELETE /api/v1/trips/:id — Suppression de trajet', () => {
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
  }, 30_000);

  afterAll(async () => {
    await app.close();
  });

  // ── Cas nominal ─────────────────────────────────────────────────────────────

  it('204 — conducteur proprietaire peut supprimer son trajet', async () => {
    const token = await getToken(server, true);
    const tripId = await createTrip(server, token!);

    const res = await request(server)
      .delete(`/api/v1/trips/${tripId}`)
      .set('Cookie', `access_token=${token}`);

    expect(res.status).toBe(204);
  });

  it('le trajet supprime disparait de GET /trips (liste active)', async () => {
    const token = await getToken(server, true);
    const tripId = await createTrip(server, token!);

    // Supprimer le trajet
    await request(server)
      .delete(`/api/v1/trips/${tripId}`)
      .set('Cookie', `access_token=${token}`)
      .expect(204);

    // Verifier qu'il n'apparait plus dans la liste
    const listRes = await request(server)
      .get('/api/v1/trips')
      .set('Cookie', `access_token=${token}`);

    expect(listRes.status).toBe(200);
    const trips = listRes.body as { id: string }[];
    const found = trips.find((t) => t.id === tripId);
    expect(found).toBeUndefined();
  });

  it('le trajet supprime n est plus accessible via GET /trips/:id', async () => {
    const token = await getToken(server, true);
    const tripId = await createTrip(server, token!);

    // Supprimer
    await request(server)
      .delete(`/api/v1/trips/${tripId}`)
      .set('Cookie', `access_token=${token}`)
      .expect(204);

    // Tenter de le recuperer par ID
    const detailRes = await request(server)
      .get(`/api/v1/trips/${tripId}`)
      .set('Cookie', `access_token=${token}`);

    expect(detailRes.status).toBe(404);
  });

  // ── Securite : authentification ─────────────────────────────────────────────

  it('401 — refus si utilisateur non authentifie', async () => {
    const token = await getToken(server, true);
    const tripId = await createTrip(server, token!);

    const res = await request(server).delete(`/api/v1/trips/${tripId}`);
    expect(res.status).toBe(401);
  });

  // ── Securite : permissions ──────────────────────────────────────────────────

  it('403 — refus si un autre conducteur tente de supprimer', async () => {
    const owner = await getToken(server, true);
    const tripId = await createTrip(server, owner!);

    const other = await getToken(server, true);
    const res = await request(server)
      .delete(`/api/v1/trips/${tripId}`)
      .set('Cookie', `access_token=${other}`);

    expect(res.status).toBe(403);
  });

  it('403 — refus si utilisateur sans mode conducteur', async () => {
    const driver = await getToken(server, true);
    const tripId = await createTrip(server, driver!);

    const passenger = await getToken(server, false);
    const res = await request(server)
      .delete(`/api/v1/trips/${tripId}`)
      .set('Cookie', `access_token=${passenger}`);

    expect(res.status).toBe(403);
  });

  // ── Validation : ressource inexistante ──────────────────────────────────────

  it('404 — trajet inexistant', async () => {
    const token = await getToken(server, true);

    const res = await request(server)
      .delete('/api/v1/trips/id-inexistant-00000')
      .set('Cookie', `access_token=${token}`);

    // Prisma peut retourner 404 ou 400 selon l'UUID invalide
    expect([404, 400]).toContain(res.status);
  });

  it('404 — suppression d un trajet deja supprime (double delete)', async () => {
    const token = await getToken(server, true);
    const tripId = await createTrip(server, token!);

    // Premiere suppression
    await request(server)
      .delete(`/api/v1/trips/${tripId}`)
      .set('Cookie', `access_token=${token}`)
      .expect(204);

    // Deuxieme suppression — le trajet n'existe plus
    const res = await request(server)
      .delete(`/api/v1/trips/${tripId}`)
      .set('Cookie', `access_token=${token}`);

    expect(res.status).toBe(404);
  });
});
