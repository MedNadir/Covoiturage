import http from 'k6/http';
import { check, group, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:3000/api/v1';
const RUN_ID = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;

export const options = {
  scenarios: {
    cov6_search_smoke: {
      executor: 'ramping-vus',
      stages: [
        { duration: '15s', target: 5 },
        { duration: '30s', target: 10 },
        { duration: '15s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<800', 'p(99)<1500'],
  },
};

export function setup() {
  const email = `k6-${RUN_ID}@example.com`;
  const password = 'Password123!';

  const registerRes = http.post(
    `${BASE_URL}/auth/register`,
    JSON.stringify({
      email,
      password,
      firstName: 'Perf',
      lastName: 'Tester',
      university: 'COV6',
    }),
    { headers: { 'Content-Type': 'application/json' } },
  );

  check(registerRes, {
    'register returns 201 or existing account conflict': (res) =>
      res.status === 201 || res.status === 409,
  });

  const loginRes = http.post(
    `${BASE_URL}/auth/login`,
    JSON.stringify({ email, password }),
    { headers: { 'Content-Type': 'application/json' } },
  );

  check(loginRes, {
    'login returns 201': (res) => res.status === 201,
    'login sets access cookie': (res) =>
      String(res.headers['Set-Cookie'] || '').includes('access_token='),
  });

  return {
    cookie: loginRes.headers['Set-Cookie'] || '',
  };
}

export default function (data) {
  const headers = {
    Cookie: data.cookie,
    Accept: 'application/json',
  };

  group('COV6-95 search and dashboard read paths', () => {
    const searchRes = http.get(
      `${BASE_URL}/trips?from=Orleans&to=College&page=1&limit=20&sort=departure_asc`,
      { headers },
    );

    check(searchRes, {
      'trip search returns 200': (res) => res.status === 200,
      'trip search responds under 800ms': (res) => res.timings.duration < 800,
    });

    const dashboardRes = http.get(`${BASE_URL}/trips/dashboard?page=1&limit=20`, {
      headers,
    });

    check(dashboardRes, {
      'trip dashboard returns 200': (res) => res.status === 200,
      'trip dashboard responds under 800ms': (res) =>
        res.timings.duration < 800,
    });
  });

  sleep(1);
}
