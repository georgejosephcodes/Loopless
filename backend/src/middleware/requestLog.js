const crypto = require('crypto');

/**
 * Writes one JSON line per request. It logs the route pattern and not the URL,
 * because URLs can hold share tokens and search text.
 */
function requestLog(req, res, next) {
  req.id = crypto.randomUUID();
  res.set('X-Request-Id', req.id);
  if (process.env.NODE_ENV === 'test') return next();

  const start = process.hrtime.bigint();
  res.on('close', () => {
    console.log(JSON.stringify({
      time: new Date().toISOString(),
      requestId: req.id,
      method: req.method,
      route: `${req.baseUrl}${req.route?.path ?? ''}` || 'unmatched',
      status: res.statusCode,
      ms: Math.round(Number(process.hrtime.bigint() - start) / 1e6),
      ...(res.writableFinished ? {} : { aborted: true }),
    }));
  });
  next();
}

module.exports = requestLog;
