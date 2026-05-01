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

/** Crée un utilisateur via /auth/register et retourne le JWT (cookie access_token) */
const getToken = async (
  server: Server,
  isDriverMode = true,
): Promise<string | null> => {
  const email = `cancel-test-${Date.now()}@mail.com`;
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

/** Payload de trajet valide réutilisable */
const tripPayload = {
  departureLabel: 'Ottawa Centre',
  departureLat: 45.4215,
  departureLng: -75.6972,
  destinationLabel: 'Collège La Cité',
  destinationLat: 45.4312,
  destinationLng: -75.6089,
  routeGeometry: {},
  departureTime: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
  availableSeats: 3,
  price: 10,
};

/** Crée un trajet et retourne son id */
const createTrip = async (server: Server, token: string): Promise<string> => {
  const res = await request(server)
    .post('/api/v1/trips')
    .set('Cookie', `access_token=${token}`)
    .send(tripPayload);
  expect(res.status).toBe(201);
  return (res.body as { id: string }).id;
};

// ─── Suite de tests ───────────────────────────────────────────────────────────

describe('PATCH /api/v1/trips/:id/cancel — Annulation de trajet', () => {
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

  // ── Cas nominaux ────────────────────────────────────────────────────────────

  it('200 — conducteur propriétaire peut annuler son trajet', async () => {
    const token = await getToken(server, true);
    const tripId = await createTrip(server, token!);

    const res = await request(server)
      .patch(`/api/v1/trips/${tripId}/cancel`)
      .set('Cookie', `access_token=${token}`);

    expect(res.status).toBe(200);
    expect((res.body as { status: string }).status).toBe('CANCELLED');
    expect((res.body as { id: string }).id).toBe(tripId);
  });

  it("200 — le trajet annulé n'apparaît plus dans GET /trips (liste active)", async () => {
    const token = await getToken(server, true);
    const tripId = await createTrip(server, token!);

    // Annuler le trajet
    await request(server)
      .patch(`/api/v1/trips/${tripId}/cancel`)
      .set('Cookie', `access_token=${token}`)
      .expect(200);

    // Vérifier que le trajet n'est plus dans la liste des trajets actifs
    const listRes = await request(server)
      .get('/api/v1/trips')
      .set('Cookie', `access_token=${token}`);

    expect(listRes.status).toBe(200);
    const trips = listRes.body as { id: string }[];
    const found = trips.find((t) => t.id === tripId);
    expect(found).toBeUndefined();
  });

  // ── Cas d'erreur — Authentification ─────────────────────────────────────────

  it('401 — refus si utilisateur non authentifié', async () => {
    const token = await getToken(server, true);
    const tripId = await createTrip(server, token!);

    const res = await request(server).patch(`/api/v1/trips/${tripId}/cancel`);
    expect(res.status).toBe(401);
  });

  // ── Cas d'erreur — Permissions ───────────────────────────────────────────────

  it("403 — refus si utilisateur non propriétaire tente d'annuler", async () => {
    const owner = await getToken(server, true);
    const tripId = await createTrip(server, owner!);

    const other = await getToken(server, true); // autre conducteur
    const res = await request(server)
      .patch(`/api/v1/trips/${tripId}/cancel`)
      .set('Cookie', `access_token=${other}`);

    expect(res.status).toBe(403);
  });

  it('403 — refus si utilisateur sans mode conducteur', async () => {
    const driver = await getToken(server, true);
    const tripId = await createTrip(server, driver!);

    const passenger = await getToken(server, false); // passager
    const res = await request(server)
      .patch(`/api/v1/trips/${tripId}/cancel`)
      .set('Cookie', `access_token=${passenger}`);

    expect(res.status).toBe(403);
  });

  it("403 — refus si on tente d'annuler un trajet déjà annulé", async () => {
    const token = await getToken(server, true);
    const tripId = await createTrip(server, token!);

    // Première annulation — OK
    await request(server)
      .patch(`/api/v1/trips/${tripId}/cancel`)
      .set('Cookie', `access_token=${token}`)
      .expect(200);

    // Deuxième annulation — doit être refusée
    const res = await request(server)
      .patch(`/api/v1/trips/${tripId}/cancel`)
      .set('Cookie', `access_token=${token}`);

    expect(res.status).toBe(403);
  });

  // ── Cas d'erreur — Ressource ─────────────────────────────────────────────────

  it('404 — trajet inexistant', async () => {
    const token = await getToken(server, true);

    const res = await request(server)
      .patch('/api/v1/trips/id-inexistant-00000/cancel')
      .set('Cookie', `access_token=${token}`);

    // Prisma peut retourner 404 (NotFoundException) ou 400 selon l'UUID invalide
    expect([404, 400]).toContain(res.status);
  });
});
