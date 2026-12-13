import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  mintDiscordDeliveryToken,
  mintRenderToken,
  verifyDiscordDeliveryToken,
  verifyRenderToken,
  type DiscordDelivery,
  type RenderMessage,
} from '@tomomai/render-token';

const SECRET = 'test-secret';

const message: RenderMessage = {
  game: 'maimai',
  route: 'daily-plays',
  header: {
    scale: 1,
    exp: Math.floor(Date.now() / 1000) + 600,
    gameVersion: 0,
    region: 'intl',
    rating: 15000,
    displayName: 'TEST',
    iconUrl: '',
    title: '',
    titleType: 'normal',
    classRankUrl: '',
    courseRankUrl: '',
  },
  payload: { day: '2026-12-03', plays: [] },
} as unknown as RenderMessage;

function delivery(overrides: Partial<DiscordDelivery> = {}): DiscordDelivery {
  return {
    renderToken: mintRenderToken(message, SECRET),
    applicationId: '123456789012345678',
    interactionToken: 'aW50ZXJhY3Rpb24.abc_DEF-123',
    payloadJson: JSON.stringify({ content: 'hi' }),
    filename: 'maimai-daily-2026-12-03.webp',
    ...overrides,
  };
}

function tamper(token: string, mutate: (body: Record<string, string>) => void): string {
  const [b, sig] = token.split('.');
  const body = JSON.parse(Buffer.from(b!, 'base64url').toString('utf8'));
  mutate(body);
  return `${Buffer.from(JSON.stringify(body)).toString('base64url')}.${sig}`;
}

test('round-trips a signed delivery', () => {
  const d = delivery();
  const result = verifyDiscordDeliveryToken(mintDiscordDeliveryToken(d, SECRET), SECRET);
  assert.deepEqual(result, { ok: true, delivery: d });
});

test('rejects a bare render token (the user-facing /img token)', () => {
  const result = verifyDiscordDeliveryToken(mintRenderToken(message, SECRET), SECRET);
  assert.equal(result.ok, false);
});

test('a delivery token does not verify as a render token', () => {
  const result = verifyRenderToken(mintDiscordDeliveryToken(delivery(), SECRET), SECRET);
  assert.equal(result.ok, false);
});

test('rejects a token signed with another secret', () => {
  const result = verifyDiscordDeliveryToken(mintDiscordDeliveryToken(delivery(), 'other'), SECRET);
  assert.deepEqual(result, { ok: false, reason: 'bad-signature' });
});

for (const field of ['t', 'a', 'i', 'p', 'f']) {
  test(`rejects a tampered "${field}" field`, () => {
    const token = tamper(mintDiscordDeliveryToken(delivery(), SECRET), (b) => {
      b[field] = field === 'a' ? '999999999999999999' : `${b[field]}x`;
    });
    assert.deepEqual(verifyDiscordDeliveryToken(token, SECRET), { ok: false, reason: 'bad-signature' });
  });
}

test('rejects moving bytes between fields', () => {
  const token = tamper(mintDiscordDeliveryToken(delivery(), SECRET), (b) => {
    b.i = `${b.i}${b.f}`;
    b.f = '';
  });
  assert.deepEqual(verifyDiscordDeliveryToken(token, SECRET), { ok: false, reason: 'bad-signature' });
});

test('refuses to mint or accept a path-injecting target', () => {
  for (const bad of [
    { applicationId: '../../channels/1' },
    { applicationId: '123' },
    { interactionToken: 'abc/../../x' },
    { interactionToken: 'abc?wait=true' },
    { filename: '../evil.webp' },
  ]) {
    assert.throws(() => mintDiscordDeliveryToken(delivery(bad), SECRET));
  }
});
