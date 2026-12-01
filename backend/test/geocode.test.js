const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const request = require('supertest');
const testEnv = require('./helpers/testEnv');

let app;
let redisClient;
const origAxiosGet = axios.get;

before(async () => {
  process.env.GEOAPIFY_API_KEY = 'test-geoapify-key';
  ({ app, redisClient } = await testEnv.start());
});

beforeEach(async () => {
  await testEnv.reset(redisClient);
  axios.get = origAxiosGet;
});

after(async () => {
  axios.get = origAxiosGet;
  await testEnv.stop(redisClient);
});

test('GET /api/geocode/autocomplete rejects short queries with 400', async () => {
  const res = await request(app).get('/api/geocode/autocomplete?text=a');
  assert.equal(res.status, 400);
});

test('GET /api/geocode/autocomplete proxies Geoapify and caches responses in Redis', async () => {
  let calls = 0;
  axios.get = async (url) => {
    calls += 1;
    assert.ok(url.includes('test-geoapify-key'));
    return {
      data: {
        features: [
          {
            properties: {
              name: 'Fort Kochi',
              formatted: 'Fort Kochi, Kochi, Kerala, India',
              lat: 9.9658,
              lon: 76.2421,
            },
          },
        ],
      },
    };
  };

  const first = await request(app).get('/api/geocode/autocomplete?text=Fort%20Kochi');
  assert.equal(first.status, 200);
  assert.equal(calls, 1);
  assert.deepEqual(first.body.results, [
    {
      name: 'Fort Kochi',
      subtitle: 'Fort Kochi, Kochi, Kerala, India',
      lat: 9.9658,
      lng: 76.2421,
    },
  ]);

  const second = await request(app).get('/api/geocode/autocomplete?text=fort%20kochi');
  assert.equal(second.status, 200);
  assert.equal(calls, 1);
  assert.deepEqual(second.body.results, first.body.results);
});

test('GET /api/geocode/autocomplete returns 503 when upstream geocoder fails', async () => {
  axios.get = async () => {
    throw new Error('upstream down');
  };
  const res = await request(app).get('/api/geocode/autocomplete?text=kochi');
  assert.equal(res.status, 503);
});

