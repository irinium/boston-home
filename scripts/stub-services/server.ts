// Stand-in for Daily, Expo push and Resend on the local stack (docs/local-stack.md). Every request
// is printed and kept; GET /requests lists them, DELETE /requests clears them (for API tests).
//
//   npm run stub:services     # port 54330, or STUB_PORT
import { createServer } from 'node:http';

import { answer, type StubRequest } from './routes.ts';

const port = Number(process.env.STUB_PORT ?? 54330);
const seen: (StubRequest & { at: string })[] = [];

createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on('data', (chunk: Buffer) => chunks.push(chunk));
  req.on('end', () => {
    const path = new URL(req.url ?? '/', 'http://stub').pathname;
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (path === '/requests') {
      if (req.method === 'DELETE') seen.length = 0;
      return send(200, seen);
    }
    const text = Buffer.concat(chunks).toString('utf8');
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      // Not JSON: keep the text.
    }
    const request = { method: req.method ?? 'GET', path, body };
    seen.push({ ...request, at: new Date().toISOString() });
    const reply = answer(request, `http://${req.headers.host ?? `127.0.0.1:${port}`}`);
    console.log(`${request.method} ${path} -> ${reply.status}`);
    send(reply.status, reply.body);
  });
}).listen(port, () => console.log(`stub services on http://127.0.0.1:${port}`));
