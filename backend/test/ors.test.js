const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const testEnv = require('./helpers/testEnv');

let redisClient;
let getORSMatrices;
const origAxiosPost = axios.post;

before(async () => {
  process.env.ORS_API_KEY = 'test-ors-key';
  ({ redisClient } = await testEnv.start());
  delete require.cache[require.resolve('../src/services/ors.service')];
  ({ getORSMatrices } = require('../src/services/ors.service'));
});

beforeEach(async () => {
  await testEnv.reset(redisClient);
  axios.post = origAxiosPost;
});

after(async () => {
  axios.post = origAxiosPost;
  await testEnv.stop(redisClient);
});

test('getORSMatrices caches ORS pairs in Redis and serves subsequent calls from mGetCache', async () => {
  let axiosCalls = 0;
  axios.post = async () => {
    axiosCalls += 1;
    return {
      data: {
        distances: [
          [0, 1200],
          [1300, null],
        ],
        durations: [
          [0, 120],
          [130, null],
        ],
      },
    };
  };

  const locs = [
    { lat: 10.0, lng: 76.0 },
    { lat: 10.1, lng: 76.1 },
  ];

  const first = await getORSMatrices(locs);
  assert.equal(axiosCalls, 1);
  assert.deepEqual(first.distanceMatrix, [
    [0, 1200],
    [1300, 0],
  ]);
  assert.deepEqual(first.durationMatrix, [
    [0, 120],
    [130, 0],
  ]);

  // Second call must hit Redis mGetCache with zero Axios requests.
  const second = await getORSMatrices(locs);
  assert.equal(axiosCalls, 1);
  assert.deepEqual(second, first);
});

test('getORSMatrices caches Haversine fallback estimates when ORS returns null pair cells', async () => {
  let axiosCalls = 0;
  axios.post = async () => {
    axiosCalls += 1;
    return {
      data: {
        distances: [
          [0, null],
          [1500, 0],
        ],
        durations: [
          [0, null],
          [150, 0],
        ],
      },
    };
  };

  const locs = [
    { lat: 10.0, lng: 76.0 },
    { lat: 10.1, lng: 76.1 },
  ];

  const first = await getORSMatrices(locs);
  assert.equal(axiosCalls, 1);
  assert.equal(first.estimatedMatrix[0][1], true);
  assert.equal(first.estimatedMatrix[1][0], false);
  assert.ok(first.distanceMatrix[0][1] > 0);

  const second = await getORSMatrices(locs);
  assert.equal(axiosCalls, 1);
  assert.deepEqual(second, first);
});
