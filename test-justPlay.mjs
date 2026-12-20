import { test } from 'node:test';
import assert from 'node:assert';
import { handler } from './justPlay.mjs';

process.env.URL = 'https://example.com/stream.mp3';
process.env.TOKEN = 'tok123';
process.env.SAY = 'Boystown';

const launchEvent = () => ({
  request: { type: 'LaunchRequest', requestId: 'r1', timestamp: new Date().toISOString(), locale: 'de-DE' },
});

const intentEvent = (name) => ({
  request: { type: 'IntentRequest', intent: { name }, requestId: 'r1', timestamp: new Date().toISOString(), locale: 'de-DE' },
});

test('LaunchRequest returns play directive', async () => {
  const body = await handler(launchEvent());
  assert.strictEqual(body.version, '1.0');
  assert.strictEqual(body.response.outputSpeech.text, 'Boystown');
  const play = body.response.directives.find((d) => d.type === 'AudioPlayer.Play');
  assert.ok(play, 'expected an AudioPlayer.Play directive');
  assert.strictEqual(play.audioItem.stream.url, 'https://example.com/stream.mp3');
  assert.strictEqual(play.audioItem.stream.token, 'tok123');
});

test('ResumeIntent returns play directive', async () => {
  const body = await handler(intentEvent('AMAZON.ResumeIntent'));
  const play = body.response.directives.find((d) => d.type === 'AudioPlayer.Play');
  assert.ok(play);
});

test('HelpIntent responds with help text', async () => {
  const body = await handler(intentEvent('AMAZON.HelpIntent'));
  assert.strictEqual(body.response.outputSpeech.text, 'Ich kann Boystown wiedergeben');
});

test('PauseIntent clears the queue', async () => {
  const body = await handler(intentEvent('AMAZON.PauseIntent'));
  const clear = body.response.directives.find((d) => d.type === 'AudioPlayer.ClearQueue');
  assert.ok(clear);
  assert.strictEqual(clear.clearBehavior, 'CLEAR_ALL');
});

test('NavigateHomeIntent returns nothing', async () => {
  const body = await handler(intentEvent('AMAZON.NavigateHomeIntent'));
  assert.strictEqual(body, undefined);
});

test('PlaybackStarted returns nothing', async () => {
  const body = await handler({ request: { type: 'AudioPlayer.PlaybackStarted', requestId: 'r1', timestamp: new Date().toISOString(), locale: 'de-DE' } });
  assert.strictEqual(body, undefined);
});

test('unknown intent returns fallback text', async () => {
  const body = await handler(intentEvent('AMAZON.UnknownIntent'));
  assert.match(body.response.outputSpeech.text, /AMAZON.UnknownIntent/);
});

test('unknown request type returns fallback text', async () => {
  const body = await handler({ request: { type: 'SomethingElse', requestId: 'r1', timestamp: new Date().toISOString(), locale: 'de-DE' } });
  assert.match(body.response.outputSpeech.text, /SomethingElse/);
});
