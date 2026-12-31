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
const SEC={'Strict-Transport-Security':'max-age=31536000; includeSubDomains','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self' https://cdnjs.cloudflare.com; script-src-attr 'unsafe-inline'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob: https://cdnjs.cloudflare.com; frame-ancestors 'none'"};
const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), {status, headers:{'Content-Type':'application/json', ...SEC, ...headers}});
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
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS login_attempts (ip TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0, window_start TEXT NOT NULL DEFAULT (datetime('now')))").run();
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const att = await env.DB.prepare('SELECT count, window_start FROM login_attempts WHERE ip=?').bind(ip).first();
      if (att && att.count >= 10 && (Date.now() - new Date(att.window_start+'Z').getTime()) < 15*60*1000) return json({error:'Muitas tentativas. Aguarde 15 minutos.'}, 429);
      const body = await request.json().catch(()=>({})); const email = body.email || body.user; const password = body.password;
      if (typeof email !== 'string' || typeof password !== 'string' || email.length>120 || password.length>200) return json({error:'Dados inválidos.'}, 400);
      if (!email || !password) return json({error:'Informe e-mail e senha.'}, 400);
      const user = await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(String(email).toLowerCase()).first();
      if (!user) { await env.DB.prepare("INSERT INTO login_attempts (ip,count,window_start) VALUES (?,1,datetime('now')) ON CONFLICT(ip) DO UPDATE SET count=CASE WHEN (julianday('now')-julianday(window_start))*24*60>15 THEN 1 ELSE count+1 END, window_start=CASE WHEN (julianday('now')-julianday(window_start))*24*60>15 THEN datetime('now') ELSE window_start END").bind(ip).run(); return json({error:'Credenciais inválidas.'}, 401); }
      const hash = await pbkdf2(password, unb64(user.password_salt));
      if (!timingSafeEqual(hash, unb64(user.password_hash))) return json({error:'Credenciais inválidas.'}, 401);
      const token = b64(crypto.getRandomValues(new Uint8Array(32)));
      const expires = new Date(Date.now() + 7*24*3600*1000).toISOString();
      await env.DB.prepare('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)')
        .bind(await sha256(token), user.id, expires).run();
      return json({id:user.id, role:user.role, name:user.name, email:user.email}, 200,
        {'Set-Cookie':`session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${7*24*3600}`});
    }
    if (url.pathname === '/api/auth/change-password' && request.method === 'POST') {
      const user = await currentUser(request, env);
      if (!user) return json({error:'Não autenticado.'}, 401);
      const {password} = await request.json().catch(()=>({}));
      if (!password || String(password).length < 6) return json({error:'Senha deve ter pelo menos 6 caracteres.'}, 400);
      const saltBytes = crypto.getRandomValues(new Uint8Array(16)); const salt = b64(saltBytes);
      const hash = b64(new Uint8Array(await pbkdf2(String(password), saltBytes)));
      await env.DB.prepare('UPDATE users SET password_hash=?, password_salt=? WHERE id=?').bind(hash, salt, user.id).run();
      return json({ok:true});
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
        const data = row ? JSON.parse(row.data) : {};
        if (user.role === 'motorista') {
          data.routes = (data.routes||[]).filter(r => r.driverId === user.id);
          const ids = new Set(data.routes.flatMap(r => r.employeeIds||[]));
          data.employees = (data.employees||[]).filter(e => ids.has(e.id));
          data.drivers = (data.drivers||[]).filter(d => d.id === user.id).map(({password, ...rest}) => rest);
        }
        if (Array.isArray(data.drivers)) data.drivers = data.drivers.map(({password, ...rest}) => rest);
        return json(data);
      }
      if (url.pathname === '/api/state' && request.method === 'PUT') {
        if (user.role !== 'adm') return json({error:'Somente ADM pode alterar os dados.'}, 403);
        const data = await request.json().catch(()=>null);
        if (!data) return json({error:'Dados inválidos.'}, 400);
        delete data.admin;
        await env.DB.prepare("INSERT INTO app_state (id,data,updated_at) VALUES (1,?,datetime('now')) ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated_at=datetime('now')").bind(JSON.stringify(data)).run();
        return json({ok:true});
      }
      if (url.pathname === '/api/drivers/sync' && request.method === 'POST') {
        if (user.role !== 'adm') return json({error:'Acesso negado.'}, 403);
        const d = await request.json().catch(()=>({}));
        if (!d.id || !d.user || !d.password) return json({error:'Dados incompletos.'}, 400);
        const saltBytes = crypto.getRandomValues(new Uint8Array(16)); const salt = b64(saltBytes);
        const hash = b64(new Uint8Array(await pbkdf2(String(d.password), saltBytes)));
        await env.DB.prepare('INSERT INTO users (id,role,name,email,password_hash,password_salt) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,email=excluded.email,password_hash=excluded.password_hash,password_salt=excluded.password_salt')
          .bind(d.id,'motorista',d.name||d.user,String(d.user).toLowerCase(),hash,salt).run();
        return json({ok:true});
      }
      const adminOnly = ['/api/employees','/api/drivers','/api/roster','/api/audit','/api/routes'];
      if (adminOnly.some(r => url.pathname.startsWith(r)) && user.role !== 'adm') return json({error:'Acesso negado.'}, 403);
      if (url.pathname === '/api/driver-token' && request.method === 'POST') {
        if (user.role !== 'adm') return json({error:'Acesso negado.'}, 403);
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS driver_invite_tokens (token_hash TEXT PRIMARY KEY, driver_id TEXT NOT NULL, expires_at TEXT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0)").run();
        const {driverId} = await request.json().catch(()=>({}));
        if (!driverId) return json({error:'driverId obrigatório.'}, 400);
        const token = b64(crypto.getRandomValues(new Uint8Array(32)));
        const expires = new Date(Date.now() + 7*24*3600*1000).toISOString();
        await env.DB.prepare('INSERT INTO driver_invite_tokens (token_hash,driver_id,expires_at) VALUES (?,?,?)').bind(await sha256(token), driverId, expires).run();
        return json({token, expires_at: expires});
      }
      if (adminOnly.some(r => url.pathname.startsWith(r))) return json({ok:true, items:[]});
      return json({error:'Rota não implementada.'}, 404);
    }
    if (/\.(toml|sql|sh|md)$/.test(url.pathname) || url.pathname.startsWith('/src/') || url.pathname.startsWith('/migrations/')) return json({error:'Não encontrado.'}, 404);
    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    for (const [k,v] of Object.entries(SEC)) out.headers.set(k,v);
    return out;
  }
};
