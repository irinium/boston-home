// One-click unsubscribe from optional emails (RFC 8058). GET shows a confirm button (link
// scanners prefetch GETs, so GET never changes anything); POST unsubscribes.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const page = (body: string, status = 200) =>
  new Response(
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Email</title></head><body style="font:17px/1.5 system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 16px">${body}</body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" } },
  );

export async function handleUnsubscribe(req: Request, unsubscribe: (token: string) => Promise<void>): Promise<Response> {
  const token = new URL(req.url).searchParams.get('t') ?? '';
  if (!UUID.test(token)) return page('<p>Посилання недійсне. / This link is not valid.</p>', 400);

  if (req.method === 'GET') {
    return page(
      `<p>Відписатися від листів про нові запити? / Stop emails about new requests?</p>` +
        `<form method="post"><button type="submit" style="font:inherit;padding:10px 18px">Відписатися / Unsubscribe</button></form>`,
    );
  }
  if (req.method !== 'POST') return page('', 405);
  await unsubscribe(token.toLowerCase());
  return page('<p>Готово, листів про нові запити більше не буде. / Done: no more emails about new requests.</p>');
}
