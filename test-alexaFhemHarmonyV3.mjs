import { test } from 'node:test';
import assert from 'node:assert';
import { handler } from './alexaFhemHarmonyV3.mjs';

const directiveEvent = (namespace, name, payload = {}, extra = {}) => ({
  directive: {
    header: { namespace, name, payloadVersion: '3', messageId: 'm1' },
    payload,
    ...extra,
  },
});

test('exports an async handler', () => {
  assert.strictEqual(typeof handler, 'function');
});

test('unknown namespace returns INVALID_DIRECTIVE', async () => {
  const res = await handler(directiveEvent('Something.Else', 'X'));
  assert.strictEqual(res.event.payload.type, 'INVALID_DIRECTIVE');
  assert.match(res.event.payload.message, /Something\.Else::X/);
});

test('Discover with wrong header name returns INVALID_DIRECTIVE', async () => {
  const res = await handler(directiveEvent('Alexa.Discovery', 'NotDiscover'));
  assert.strictEqual(res.event.payload.type, 'INVALID_DIRECTIVE');
  assert.match(res.event.payload.message, /Only Discover/);
});

test('Alexa::ReportState responds with StateReport', async () => {
  const res = await handler(directiveEvent('Alexa', 'ReportState'));
  assert.strictEqual(res.event.header.name, 'StateReport');
  assert.strictEqual(res.event.payload.type, undefined);
});

test('SceneController without dev in cookie returns INTERNAL_ERROR', async () => {
  const res = await handler(directiveEvent('Alexa.SceneController', 'Activate', {}, {
    endpoint: { endpointId: 'hs1', cookie: {} },
  }));
  assert.strictEqual(res.event.payload.type, 'INTERNAL_ERROR');
});
