import { test } from 'node:test';
import assert from 'node:assert';
import { handler } from './alexaFhemV3.mjs';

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

test('ReportState without endpoint returns INTERNAL_ERROR', async () => {
  const res = await handler(directiveEvent('Alexa', 'ReportState'));
  assert.strictEqual(res.event.payload.type, 'INTERNAL_ERROR');
});

test('PowerController without power device returns INTERNAL_ERROR', async () => {
  const res = await handler(directiveEvent('Alexa.PowerController', 'TurnOn', {}, {
    endpoint: { endpointId: 'ep1', cookie: {} },
  }));
  assert.strictEqual(res.event.payload.type, 'INTERNAL_ERROR');
});

test('SetTargetTemperature without CELSIUS scale returns TEMPERATURE_VALUE_OUT_OF_RANGE', async () => {
  const res = await handler(directiveEvent('Alexa.ThermostatController', 'SetTargetTemperature',
    { targetSetpoint: { value: 20, scale: 'FAHRENHEIT' } }, {
      endpoint: { endpointId: 'ep1', cookie: { heating: 'Heater' } },
    }));
  assert.strictEqual(res.event.payload.type, 'TEMPERATURE_VALUE_OUT_OF_RANGE');
});

test('SetThermostatMode with unsupported mode returns UNSUPPORTED_THERMOSTAT_MODE', async () => {
  const res = await handler(directiveEvent('Alexa.ThermostatController', 'SetThermostatMode',
    { thermostatMode: { value: 'SLEEP' } }, {
      endpoint: { endpointId: 'ep1', cookie: { heating: 'Heater' } },
    }));
  assert.strictEqual(res.event.payload.type, 'UNSUPPORTED_THERMOSTAT_MODE');
});
