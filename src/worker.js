// Backend seguro: autenticação PBKDF2 + sessões HttpOnly + D1
const enc = new TextEncoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function pbkdf2(password, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name:'PBKDF2', salt, iterations:100000, hash:'SHA-256'}, key, 256);
  return new Uint8Array(bits);
}
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
async function sha256(text) {
  return b64(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}
const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), {status, headers:{'Content-Type':'application/json', ...headers}});
async function currentUser(request, env) {
  const cookie = request.headers.get('Cookie') || '';
  const token = cookie.match(/(?:^|;\s*)session=([^;]+)/)?.[1];
  if (!token) return null;
  const row = await env.DB.prepare(
    'SELECT u.id,u.role,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>datetime(\'now\')'
  ).bind(await sha256(token)).first();
  return row || null;
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/auth/login' && request.method === 'POST') {
      const {email, password} = await request.json().catch(()=>({}));
      if (!email || !password) return json({error:'Informe e-mail e senha.'}, 400);
      const user = await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(String(email).toLowerCase()).first();
      if (!user) return json({error:'Credenciais inválidas.'}, 401);
      const hash = await pbkdf2(password, unb64(user.password_salt));
      if (!timingSafeEqual(hash, unb64(user.password_hash))) return json({error:'Credenciais inválidas.'}, 401);
      const token = b64(crypto.getRandomValues(new Uint8Array(32)));
      const expires = new Date(Date.now() + 7*24*3600*1000).toISOString();
      await env.DB.prepare('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)')
        .bind(await sha256(token), user.id, expires).run();
      return json({id:user.id, role:user.role, name:user.name, email:user.email}, 200,
        {'Set-Cookie':`session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${7*24*3600}`});
    }
    if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
      const cookie = request.headers.get('Cookie') || '';
      const token = cookie.match(/(?:^|;\s*)session=([^;]+)/)?.[1];
      if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha256(token)).run();
      return json({ok:true}, 200, {'Set-Cookie':'session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0'});
    }
    if (url.pathname === '/api/auth/me' && request.method === 'GET') {
      const user = await currentUser(request, env);
      return user ? json(user) : json({error:'Não autenticado.'}, 401);
    }
    if (url.pathname.startsWith('/api/')) {
      const user = await currentUser(request, env);
      if (!user) return json({error:'Não autenticado.'}, 401);
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS app_state (id INTEGER PRIMARY KEY CHECK (id=1), data TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
      if (url.pathname === '/api/state' && request.method === 'GET') {
        const row = await env.DB.prepare('SELECT data FROM app_state WHERE id=1').first();
        return json(row ? JSON.parse(row.data) : {});
      }
      if (url.pathname === '/api/state' && request.method === 'PUT') {
        if (user.role !== 'adm') return json({error:'Somente ADM pode alterar os dados.'}, 403);
        const data = await request.json().catch(()=>null);
        if (!data) return json({error:'Dados inválidos.'}, 400);
        delete data.admin;
        await env.DB.prepare("INSERT INTO app_state (id,data,updated_at) VALUES (1,?,datetime('now')) ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated_at=datetime('now')").bind(JSON.stringify(data)).run();
        return json({ok:true});
      }
      return json({error:'Rota não implementada.'}, 404);
    }
    return env.ASSETS.fetch(request);
  }
};
