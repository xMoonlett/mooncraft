// Cloudflare Pages Function for /api/status.
//   GET  - the stats page reads the latest status
//   POST - the logger on the server PC sends it (needs the upload key)
//
// Set in the Cloudflare dashboard, for Production:
//   KV binding  STATUS_KV   where the status is stored
//   Secret      STATUS_KEY  same value as the logger's upload key

const MAX_BYTES = 200000;

function json(body, status = 200) {
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
}

async function sameKey(a, b) {
    const enc = new TextEncoder();
    const [x, y] = await Promise.all([a, b].map(async (s) =>
        new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))));
    let diff = 0;
    for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
    return diff === 0;
}

export async function onRequestGet({ env }) {
    if (!env.STATUS_KV) return json({ error: 'STATUS_KV is not set up' }, 503);
    const saved = await env.STATUS_KV.get('status');
    return saved ? json(saved) : json({ error: 'no data yet' }, 404);
}

export async function onRequestPost({ request, env }) {
    if (!env.STATUS_KV || !env.STATUS_KEY) {
        return json({ error: 'STATUS_KV or STATUS_KEY is not set up in Cloudflare' }, 503);
    }
    const auth = request.headers.get('Authorization') || '';
    if (!(await sameKey(auth, 'Bearer ' + env.STATUS_KEY))) return json({ error: 'wrong upload key' }, 401);

    const text = await request.text();
    if (text.length > MAX_BYTES) return json({ error: 'too large' }, 413);
    let d;
    try { d = JSON.parse(text); } catch (e) { return json({ error: 'bad json' }, 400); }
    const int = Number.isSafeInteger;
    if (!d || !int(d.interval) || !int(d.tracking_since) || !int(d.updated) || typeof d.online !== 'boolean' ||
        !Array.isArray(d.sessions) ||
        !d.sessions.every((s) => Array.isArray(s) && s.length === 2 && s.every(int))) {
        return json({ error: 'bad data' }, 400);
    }
    // Store only the fields the page uses
    await env.STATUS_KV.put('status', JSON.stringify({
        interval: d.interval, tracking_since: d.tracking_since,
        updated: d.updated, online: d.online, sessions: d.sessions,
    }));
    return json({ ok: true });
}
