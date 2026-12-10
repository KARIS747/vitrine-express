import { describe, it, expect } from 'vitest';
import { onRequestPost } from '../errors';
import { createMockD1 } from '../../_lib/__tests__/mockD1';

describe('API: POST /api/errors', () => {
  const post = (db: any, body: unknown) =>
    onRequestPost({
      request: new Request('http://localhost/api/errors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' },
        body: JSON.stringify(body),
      }),
      env: { DB: db },
    });

  it('records a client error', async () => {
    const db = createMockD1();
    const res = await post(db, {
      message: 'Cannot read properties of undefined',
      stack: 'TypeError: ... at App.tsx:12',
      url: 'https://vitrine-express.pages.dev/boutique/kamer-kicks',
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.recorded).toBe(true);
    expect(db.errorEvents).toHaveLength(1);
    expect(db.errorEvents[0]).toMatchObject({
      source: 'client',
      message: 'Cannot read properties of undefined',
    });
  });

  it('truncates oversized fields', async () => {
    const db = createMockD1();
    await post(db, { message: 'x'.repeat(2000), stack: 'y'.repeat(9000) });

    expect(db.errorEvents[0].message).toHaveLength(500);
    expect(db.errorEvents[0].stack).toHaveLength(4000);
  });

  it('rejects a payload without message', async () => {
    const db = createMockD1();
    const res = await post(db, { stack: 'no message' });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.recorded).toBe(false);
    expect(db.errorEvents).toHaveLength(0);
  });

  it('rejects an invalid JSON body', async () => {
    const db = createMockD1();
    const res = await onRequestPost({
      request: new Request('http://localhost/api/errors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'not-json',
      }),
      env: { DB: db },
    });

    expect(res.status).toBe(400);
  });
});
