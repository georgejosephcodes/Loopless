const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const testEnv = require('./helpers/testEnv');

let app;
let redisClient;
let llm;

before(async () => {
  ({ app, redisClient } = await testEnv.start());
  llm = require('../src/config/llm');
});

beforeEach(async () => {
  await testEnv.reset(redisClient);
});

after(async () => {
  await testEnv.stop(redisClient);
});

function parseSSE(rawText) {
  return rawText
    .split('\n\n')
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const dataLine = block
        .split('\n')
        .find((line) => line.startsWith('data:'));
      return dataLine ? JSON.parse(dataLine.slice(5).trim()) : null;
    })
    .filter(Boolean);
}

test('POST /api/ai-plan rejects blank or missing prompt with 400', async () => {
  const res = await request(app).post('/api/ai-plan').send({ prompt: '   ' });
  assert.equal(res.status, 400);
  assert.ok(res.body.error);
});

test('POST /api/ai-plan rejects prompts exceeding 500 chars and enforces aiLimiter', async () => {
  const longRes = await request(app).post('/api/ai-plan').send({ prompt: 'a'.repeat(501) });
  assert.equal(longRes.status, 400);
  assert.match(longRes.body.error, /500 characters/i);

  // Exhaust remaining 14 requests in the 15-req/15-min AI rate limit window
  for (let i = 0; i < 14; i++) {
    await request(app).post('/api/ai-autofill').send({});
  }
  const limited = await request(app).post('/api/ai-plan').send({ prompt: 'Cafes in Kochi' });
  assert.equal(limited.status, 429);
  assert.match(limited.body.error, /rate limit/i);
});

test('invokeLlm rejects when an LLM call exceeds timeoutMs', async () => {
  const { invokeLlm } = require('../src/utils/llm');
  const slowLlm = {
    invoke: () => new Promise(() => {}),
  };
  await assert.rejects(() => invokeLlm(slowLlm, 'hello', 25), /timed out/i);
});

test('POST /api/ai-plan streams steps 1-6, retries rejected candidates, solves with C++ TSP, and emits routeGeometry', async () => {
  let llmCall = 0;
  const prompts = [];
  llm.invoke = async (prompt) => {
    prompts.push(prompt);
    llmCall += 1;
    if (llmCall === 1) {
      // Node 1: intentParser
      return {
        content: JSON.stringify({
          city: 'Kochi',
          referenceLocation: 'Fort Kochi, Kochi',
          radiusKm: 20,
          useUserLocation: false,
          categories: ['Historical', 'Cafes'],
          pace: 'normal',
          maxStops: 3,
          dayDuration: 8,
        }),
      };
    }
    if (llmCall === 2) {
      // Node 2 (attempt 1): 2 valid + 1 out-of-radius candidate
      return {
        content: JSON.stringify([
          'Fort Kochi Beach, Kochi',
          'Mattancherry Palace, Kochi',
          'Munnar Tea Museum, Munnar',
        ]),
      };
    }
    if (llmCall === 3) {
      // Node 2 (retry): must receive rejectedNames feedback
      return {
        content: JSON.stringify(['Jew Town, Kochi']),
      };
    }
    // Node 6: itineraryNarrator
    return {
      content: JSON.stringify([
        'Historic waterfront promenade.',
        'Centuries-old murals and architecture.',
        'Spice shops and antique lanes.',
      ]),
    };
  };

  const coords = {
    'Fort Kochi, Kochi': { lat: 9.9658, lng: 76.2421, formatted: 'Fort Kochi, Kochi' },
    'Fort Kochi Beach, Kochi': { lat: 9.9665, lng: 76.2425, formatted: 'Fort Kochi Beach' },
    'Mattancherry Palace, Kochi': { lat: 9.9583, lng: 76.2593, formatted: 'Mattancherry Palace' },
    'Munnar Tea Museum, Munnar': { lat: 10.0975, lng: 77.0518, formatted: 'Munnar Tea Museum' }, // > 80 km away
    'Jew Town, Kochi': { lat: 9.9574, lng: 76.2602, formatted: 'Jew Town' },
  };
  testEnv.setGeocodeMock(async (name) => coords[name] || null);

  testEnv.setOrsMock({
    getORSMatrices: async (stops) => {
      assert.equal(stops.length, 3);
      return {
        distanceMatrix: [
          [0, 3200, 3500],
          [3200, 0, 500],
          [3500, 500, 0],
        ],
        durationMatrix: [
          [0, 420, 460],
          [420, 0, 120],
          [460, 120, 0],
        ],
        estimatedMatrix: [
          [false, false, false],
          [false, false, false],
          [false, false, false],
        ],
      };
    },
    getORSRouteGeometry: async (closedLoop) => {
      // 3 ordered stops + closed return leg
      assert.equal(closedLoop.length, 4);
      return [
        [9.9665, 76.2425],
        [9.9583, 76.2593],
        [9.9574, 76.2602],
        [9.9665, 76.2425],
      ];
    },
  });

  const res = await request(app)
    .post('/api/ai-plan')
    .send({ prompt: 'Historic day in Fort Kochi with 3 stops' });

  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /text\/event-stream/);

  const events = parseSSE(res.text);
  const stepsDone = events.filter((e) => e.status === 'done').map((e) => e.step);
  for (const s of [1, 2, 3, 4, 5, 6, 99]) {
    assert.ok(stepsDone.includes(s), `Expected SSE done event for step ${s}`);
  }

  // Verify retry prompt included the rejected out-of-radius place
  assert.ok(prompts[2].includes('Munnar Tea Museum, Munnar'));

  const finalEvt = events.find((e) => e.step === 99 && e.status === 'done');
  assert.ok(finalEvt?.data);
  assert.equal(finalEvt.data.places.length, 3);
  assert.equal(finalEvt.data.distance, '7.20');
  assert.equal(finalEvt.data.routeGeometry.length, 4);
  for (const stop of finalEvt.data.places) {
    assert.equal(typeof stop.originalIdx, 'number');
    assert.ok(stop.description.length > 0);
  }
});

test('POST /api/ai-plan handles "near me" GPS prompt using userLocation directly as anchor', async () => {
  let llmCall = 0;
  llm.invoke = async (prompt) => {
    llmCall += 1;
    if (llmCall === 1) {
      assert.ok(prompt.includes('lat=12.97160, lng=77.59460'));
      return {
        content: JSON.stringify({
          city: 'Bengaluru',
          referenceLocation: 'Bengaluru',
          radiusKm: 10,
          useUserLocation: true,
          categories: ['Cafes'],
          pace: 'quick',
          maxStops: 2,
          dayDuration: 4,
        }),
      };
    }
    if (llmCall === 2) {
      return {
        content: JSON.stringify(['Cubbon Park Cafe', 'MG Road Roastery']),
      };
    }
    return {
      content: JSON.stringify(['Morning brew by the park.', 'Artisan coffee on MG Road.']),
    };
  };

  const geocodedQueries = [];
  testEnv.setGeocodeMock(async (name) => {
    geocodedQueries.push(name);
    if (name === 'Cubbon Park Cafe') return { lat: 12.9763, lng: 77.5929, formatted: 'Cubbon Park Cafe' };
    if (name === 'MG Road Roastery') return { lat: 12.9756, lng: 77.6066, formatted: 'MG Road Roastery' };
    return null;
  });

  testEnv.setOrsMock({
    getORSMatrices: async () => ({
      distanceMatrix: [
        [0, 1800],
        [1800, 0],
      ],
      durationMatrix: [
        [0, 300],
        [300, 0],
      ],
      estimatedMatrix: [
        [false, false],
        [false, false],
      ],
    }),
    getORSRouteGeometry: async () => [
      [12.9763, 77.5929],
      [12.9756, 77.6066],
      [12.9763, 77.5929],
    ],
  });

  const res = await request(app)
    .post('/api/ai-plan')
    .send({
      prompt: 'Best cafes near me',
      userLocation: { lat: 12.9716, lng: 77.5946 },
    });

  assert.equal(res.status, 200);
  const events = parseSSE(res.text);
  const finalEvt = events.find((e) => e.step === 99 && e.status === 'done');
  assert.ok(finalEvt?.data);
  assert.equal(finalEvt.data.places.length, 2);
  assert.equal(finalEvt.data.intent.useUserLocation, true);
  // Anchor city should NOT be geocoded when useUserLocation is true
  assert.deepEqual(geocodedQueries, ['Cubbon Park Cafe', 'MG Road Roastery']);
});

test('POST /api/ai-plan returns a helpful error for "near me" when userLocation is missing', async () => {
  let llmCalled = false;
  llm.invoke = async () => {
    llmCalled = true;
    return { content: '{}' };
  };

  const res = await request(app)
    .post('/api/ai-plan')
    .send({ prompt: 'Best cafes near me' });

  assert.equal(res.status, 200);
  const events = parseSSE(res.text);
  const errEvt = events.find((e) => e.status === 'error');
  assert.ok(errEvt);
  assert.match(errEvt.label, /location access|city name/i);
  assert.equal(llmCalled, false);
});

test('POST /api/ai-plan deduplicates repeated place names, falls back to Haversine matrix when ORS fails, and tolerates prose-wrapped JSON', async () => {
  let llmCall = 0;
  llm.invoke = async () => {
    llmCall += 1;
    if (llmCall === 1) {
      return {
        content: 'Here is the intent:\n{"city":"Kochi","referenceLocation":"Fort Kochi","radiusKm":20,"useUserLocation":false,"maxStops":2}',
      };
    }
    if (llmCall === 2) {
      return {
        content: '["Mattancherry Dutch Palace, Kochi", "Mattancherry Dutch Palace, Bazaar Rd", "Fort Kochi Beach, Kochi"]',
      };
    }
    return { content: '["Palace murals.", "Sunset promenade."]' };
  };

  testEnv.setGeocodeMock(async (name) => {
    if (name === 'Fort Kochi') return { lat: 9.9658, lng: 76.2421, formatted: 'Fort Kochi' };
    if (name === 'Mattancherry Dutch Palace, Kochi') return { lat: 9.9583, lng: 76.2593, formatted: 'Mattancherry Dutch Palace, Kochi' };
    if (name === 'Mattancherry Dutch Palace, Bazaar Rd') return { lat: 9.9587, lng: 76.2597, formatted: 'Mattancherry Dutch Palace, Bazaar Rd' };
    if (name === 'Fort Kochi Beach, Kochi') return { lat: 9.9665, lng: 76.2425, formatted: 'Fort Kochi Beach, Kochi' };
    return null;
  });

  // ORS returns null matrices -> roadMatrixBuilder should fall back to Haversine instead of passing null
  testEnv.setOrsMock({
    getORSMatrices: async () => ({ distanceMatrix: null, durationMatrix: null, estimatedMatrix: null }),
    getORSRouteGeometry: async () => [],
  });

  const res = await request(app)
    .post('/api/ai-plan')
    .send({ prompt: '2 heritage spots in Fort Kochi' });

  assert.equal(res.status, 200);
  const events = parseSSE(res.text);
  const finalEvt = events.find((e) => e.step === 99 && e.status === 'done');
  assert.ok(finalEvt?.data);
  assert.equal(finalEvt.data.places.length, 2);
  const names = finalEvt.data.places.map((p) => p.name);
  assert.equal(names.filter((n) => n.startsWith('Mattancherry Dutch Palace')).length, 1);
  assert.ok(Array.isArray(finalEvt.data.distanceMatrix));
  assert.ok(Array.isArray(finalEvt.data.durationMatrix));
  assert.equal(finalEvt.data.estimatedMatrix[0][1], true);
  assert.ok(Number(finalEvt.data.distance) > 0);
});

test('POST /api/ai-autofill validates inputs and filters geocoded stops by radius', async () => {
  const badRes = await request(app).post('/api/ai-autofill').send({ startPlace: 'Kochi' });
  assert.equal(badRes.status, 400);

  llm.invoke = async () => ({
    content: JSON.stringify(['Nearby Spot', 'Too Far Spot']),
  });
  testEnv.setGeocodeMock(async (name) => {
    if (name === 'Nearby Spot') return { lat: 9.97, lng: 76.25, formatted: 'Nearby Spot' };
    if (name === 'Too Far Spot') return { lat: 11.25, lng: 75.78, formatted: 'Too Far Spot' };
    return null;
  });

  const okRes = await request(app).post('/api/ai-autofill').send({
    startPlace: 'Fort Kochi',
    lat: 9.9658,
    lng: 76.2421,
    radiusKm: 15,
    maxStops: 3,
    category: 'Cafes',
  });

  assert.equal(okRes.status, 200);
  assert.equal(okRes.body.places.length, 1);
  assert.equal(okRes.body.places[0].name, 'Nearby Spot');
});

