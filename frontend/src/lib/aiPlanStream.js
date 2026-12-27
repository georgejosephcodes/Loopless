const baseURL = import.meta.env.VITE_API_URL || '';

/**
 * Streams LangGraph agent progress from POST /api/ai-plan (SSE).
 * Also handles plain JSON fallback responses gracefully.
 */
export async function streamAIPlan(prompt, { onStep, signal, userLocation } = {}) {
  const res = await fetch(`${baseURL}/api/ai-plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, userLocation: userLocation ?? null }),
    signal,
  }).catch((err) => {
    if (err.name === 'AbortError') throw err;
    throw new Error('Could not reach the server. Check your connection and try again.');
  });

  if (!res.ok) {
    let errMsg = 'Could not generate trip plan. Try again.';
    try {
      const json = await res.json();
      if (json?.error) errMsg = json.error;
    } catch {
      // Ignore parse error.
    }
    // Surface friendly messages for common HTTP errors
    if (res.status === 429) errMsg = 'AI quota exceeded. Please try again in a few minutes.';
    else if (res.status === 503) errMsg = 'AI service temporarily unavailable. Try again shortly.';
    throw new Error(errMsg);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = await res.json();
    return {
      places: data.places || [],
      validStops: data.validStops || data.places || [],
      distanceMatrix: data.distanceMatrix || [],
      durationMatrix: data.durationMatrix || [],
      estimatedMatrix: data.estimatedMatrix || [],
      orderedIndices: data.orderedIndices || [],
      intent: data.intent || null,
    };
  }

  if (!res.body) {
    throw new Error('Streaming response is not supported in this browser.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalData = null;

  const processLineBlock = (block) => {
    const lines = block.split('\n');
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const raw = line.slice(5).trim();
      if (!raw) continue;
      let evt;
      try {
        evt = JSON.parse(raw);
      } catch {
        continue;
      }

      if (evt.status === 'error' || evt.step === 0) {
        // Sanitize raw API error messages — only expose safe user-facing strings
        const rawLabel = evt.label || '';
        let friendlyMsg = 'Could not find stops for this trip.';
        if (rawLabel && !rawLabel.includes('googleapis.com') && !rawLabel.includes('http') && rawLabel.length < 200) {
          friendlyMsg = rawLabel;
        } else if (rawLabel.includes('429') || rawLabel.toLowerCase().includes('quota')) {
          friendlyMsg = 'AI quota exceeded. Please try again in a few minutes.';
        } else if (rawLabel.includes('503') || rawLabel.toLowerCase().includes('unavailable')) {
          friendlyMsg = 'AI service temporarily unavailable. Try again shortly.';
        }
        throw new Error(friendlyMsg);
      }

      if (evt.step === 99 && evt.status === 'done') {
        finalData = evt.data || {};
      } else if (typeof evt.step === 'number') {
        onStep?.(evt);
      }
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        processLineBlock(block);
        boundary = buffer.indexOf('\n\n');
      }
    }
  } catch (err) {
    // An error event ends the plan, so do not leave the connection open.
    reader.cancel().catch(() => {});
    // The browser reports a dropped connection as a TypeError with a technical message.
    if (err instanceof TypeError) throw new Error('Connection lost while planning. Try again.');
    throw err;
  }

  if (buffer.trim()) {
    processLineBlock(buffer);
  }

  if (!finalData) {
    throw new Error('Trip planning stream ended before returning results.');
  }

  return finalData;
}

