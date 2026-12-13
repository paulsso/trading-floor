// @ts-check
/**
 * API proxy placeholder (milestone 0). Milestone 6 replaces this with the real
 * proxy (`/api/:resource/:ticker`) and an upstream adapter in server/providers/.
 */
import { createServer } from 'node:http';

const PORT = Number(process.env.PORT ?? 8787);

const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.url === '/api/health') {
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  res.statusCode = 501;
  res.end(JSON.stringify({ error: 'Not implemented yet (milestone 6)' }));
});

server.listen(PORT, () => console.log(`API proxy listening on http://localhost:${PORT}`));
