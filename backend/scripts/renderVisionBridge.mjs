import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';

const token = process.env.PARCEL_VISION_BRIDGE_TOKEN;
if (!/^[0-9a-f]{64}$/.test(token || '')) throw new Error('The bridge requires a 32-byte hex token.');
const expected = Buffer.from(`Bearer ${token}`);
const maxBytes = 6 * (5 * 1024 * 1024 + 4);
const target = new URL('http://parcel-vision:8088');
const routes = /^\/(?:identify(?:\?temporary-reference=1)?|describe|describe-reference|verify\/[0-3]{1,5})$/;
let active = 0;

http.createServer({ requestTimeout: 25000 }, (req, res) => {
  const finish = status => res.writeHead(status, { 'Cache-Control': 'no-store' }).end();
  const supplied = Buffer.from(req.headers.authorization || '');
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return finish(401);
  if (req.method !== 'POST' || !routes.test(req.url)) return finish(404);
  const length = Number(req.headers['content-length']);
  if (!Number.isSafeInteger(length) || length < 1 || length > maxBytes) return finish(400);
  if (active >= 2) return finish(429);
  active += 1;
  const upstream = http.request(new URL(req.url, target), {
    method: 'POST',
    headers: { 'Content-Length': length },
    timeout: 85000
  }, reply => {
    res.writeHead(reply.statusCode, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    reply.on('error', () => res.destroy());
    reply.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy());
  upstream.on('error', () => {
    if (!res.headersSent) finish(502);
    else res.destroy();
  });
  res.once('close', () => { active -= 1; upstream.destroy(); });
  req.on('error', () => upstream.destroy());
  req.pipe(upstream);
}).listen(8089, '0.0.0.0');
