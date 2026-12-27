const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const testEnv = require('./helpers/testEnv');

let app;
let redisClient;

before(async () => {
  ({ app, redisClient } = await testEnv.start());
  require('../src/config/llm').invoke = async () => {
    throw new Error('The scheduler must not call the AI.');
  };
});

beforeEach(() => testEnv.reset(redisClient));
after(() => testEnv.stop(redisClient));

/** Stops in a row, with the same drive time between all of them. */
function payload(stopCount, driveMinutes, overrides = {}) {
  return {
    optimizedRoute: Array.from({ length: stopCount }, (_, i) => ({ name: `S${i + 1}`, originalIdx: i })),
    durationMatrix: Array.from({ length: stopCount }, (_, i) => (
      Array.from({ length: stopCount }, (_, j) => (i === j ? 0 : driveMinutes * 60))
    )),
    startTime: '09:00',
    endTime: '18:00',
    stayMinutes: 60,
    ...overrides,
  };
}

const post = (body) => request(app).post('/api/itinerary').send(body);
const short = (rows) => rows.map((r) => [r.day, r.place, r.arrival, r.departure]);

test('puts stops one after another with their drive times', async () => {
  const { status, body } = await post(payload(2, 30));
  assert.equal(status, 200);
  assert.deepEqual(short(body.itinerary), [
    [1, 'S1', '09:00', '10:00'],
    [1, 'S2', '10:30', '11:30'],
  ]);
  assert.equal(body.itinerary[1].travelMinutes, 30);
});

test('nine 1-hour stops with 2-minute drives need two days, not three', async () => {
  const { body } = await post(payload(9, 2));
  assert.equal(body.itinerary.length, 9);
  assert.deepEqual(short(body.itinerary).at(-2), [1, 'S8', '16:14', '17:14']);
  assert.deepEqual(short(body.itinerary).at(-1), [2, 'S9', '09:00', '10:00']);
});

test('a visit that ends exactly at closing time stays on that day', async () => {
  const { body } = await post(payload(2, 0, { stayMinutes: 270 }));
  assert.deepEqual(short(body.itinerary), [
    [1, 'S1', '09:00', '13:30'],
    [1, 'S2', '13:30', '18:00'],
  ]);
});

test('a visit longer than a day continues on the next days', async () => {
  const { body } = await post(payload(2, 30, { stayMinutesByStop: { 0: 1200 } }));
  assert.deepEqual(short(body.itinerary), [
    [1, 'S1', '09:00', '18:00'],
    [2, 'Staying at S1', '09:00', '18:00'],
    [3, 'Staying at S1', '09:00', '11:00'],
    [3, 'S2', '11:30', '12:30'],
  ]);
  assert.equal(body.itinerary.reduce((sum, r) => sum + r.stayMinutes, 0), 1260);
});

test('a drive longer than a day gets travel days and keeps its total time', async () => {
  const { body } = await post(payload(2, 1200));
  assert.deepEqual(short(body.itinerary), [
    [1, 'S1', '09:00', '10:00'],
    [1, 'Traveling to S2', null, null],
    [2, 'Traveling to S2', null, null],
    [3, 'S2', '12:00', '13:00'],
  ]);
  assert.equal(body.itinerary.reduce((sum, r) => sum + r.travelMinutes, 0), 1200);
});

test('keeps the mark on estimated drive times', async () => {
  const { body } = await post(payload(2, 30, { estimatedMatrix: [[false, true], [false, false]] }));
  assert.deepEqual(body.itinerary.map((r) => r.estimatedTravel), [false, true]);
});

test('rejects missing routes, wrong hours and trips without an end', async () => {
  assert.equal((await post({ ...payload(2, 30), optimizedRoute: undefined })).status, 400);
  assert.equal((await post(payload(2, 30, { startTime: '18:00', endTime: '09:00' }))).status, 400);
  const endless = await post(payload(2, 1e9));
  assert.equal(endless.status, 400);
  assert.match(endless.body.error, /too many days/i);
});
