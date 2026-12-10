import { describe, it, expect } from 'vitest';
import { onRequestGet } from '../errors';
import { createMockD1 } from '../../../_lib/__tests__/mockD1';

describe('Admin API: GET /api/admin/errors', () => {
  const ADMIN_KEY = 'super-secret-admin-pass-2026';

  it('requires an admin key', async () => {
    const db = createMockD1();
    const res = await onRequestGet({
      request: new Request('http://localhost/api/admin/errors'),
      env: { DB: db, ADMIN_KEY },
    });
    expect(res.status).toBe(401);
  });

  it('returns the latest errors and totals', async () => {
    const db = createMockD1({
      error_events: [
        { id: 'err_1', source: 'client', message: 'Boom', created_at: '2026-12-10T09:00:00Z' },
        { id: 'err_2', source: 'server', message: 'Crash', created_at: '2026-12-09T08:00:00Z' },
      ],
    });

    const res = await onRequestGet({
      request: new Request('http://localhost/api/admin/errors', {
        headers: { 'X-Admin-Key': ADMIN_KEY },
      }),
      env: { DB: db, ADMIN_KEY },
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.errors).toHaveLength(2);
    expect(data.errors[0].id).toBe('err_1');
    expect(data.totals).toMatchObject({ total: 2, client: 1, server: 1 });
  });
});
