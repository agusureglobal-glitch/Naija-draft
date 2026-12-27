// Player accounts. Data lives in Upstash Redis so it survives server restarts.
const crypto = require('crypto');
const URL_ = process.env.UPSTASH_REDIS_REST_URL, KEY = process.env.UPSTASH_REDIS_REST_TOKEN;
const ready = !!(URL_ && KEY) || !process.env.RENDER;   // memory is only for testing on your own computer
const memory = new Map();

async function db(...cmd) {
  if (URL_ && KEY) {
    const r = await fetch(URL_, {method:'POST', headers:{Authorization:'Bearer '+KEY}, body:JSON.stringify(cmd), signal:AbortSignal.timeout(8000)});
    const j = await r.json();
    if (j.error) throw new Error(j.error);
    return j.result;
  }
  const [op, k, a, b] = cmd, h = () => memory.get(k) || memory.set(k, {}).get(k);
  if (op==='GET') return memory.get(k) ?? null;
  if (op==='SET') return memory.set(k, a), 'OK';
  if (op==='DEL') return memory.delete(k), 1;
  if (op==='INCR') { const n = (memory.get(k)||0)+1; memory.set(k, n); return n; }
  if (op==='EXPIRE') return 1;
  if (op==='HSETNX') { if (a in h()) return 0; h()[a] = b; return 1; }
  if (op==='HSET') return h()[a] = b, 1;
  if (op==='HGET') return h()[a] ?? null;
  if (op==='HGETALL') return Object.entries(memory.get(k)||{}).flat();
  if (op==='HINCRBY') return h()[a] = Number(h()[a]||0) + b;
}

const names = new Map();   // browser token -> player name, for showing names in games
const hash = (pass, salt) => crypto.scryptSync(pass, salt, 32).toString('hex');
async function profile(name) {
  const list = await db('HGETALL', 'u:'+name.toLowerCase()), u = {};
  for (let i=0; i<list.length; i+=2) u[list[i]] = list[i+1];
  return {name:u.name, coins:+u.coins||0, wins:+u.wins||0, losses:+u.losses||0};
}

async function handle(path, {token, name, password}) {
  if (!ready) return {error:'Accounts are not set up yet'};
  const session = 's:'+token;
  if (path==='/logout') { await db('DEL', session); names.delete(token); return {}; }
  if (path==='/me') {
    const n = await db('GET', session);
    if (!n) { names.delete(token); return {}; }
    names.set(token, n); return {player: await profile(n)};
  }
  name = String(name||'').trim(); password = String(password||'');
  if (!/^\w{3,15}$/.test(name)) return {error:'Name: 3 to 15 letters or numbers, no spaces'};
  if (password.length<6 || password.length>100) return {error:'Password needs at least 6 characters'};
  const key = 'u:'+name.toLowerCase();
  if (path==='/signup') {
    const salt = crypto.randomBytes(16).toString('hex');
    // name, password and starting coins are only written if the name is free
    if (!await db('HSETNX', key, 'pass', salt+':'+hash(password, salt))) return {error:'That name is taken'};
    await db('HSET', key, 'name', name);
    await db('HSET', key, 'coins', 100);
  } else {
    const fails = 'f:'+name.toLowerCase();
    if (+(await db('GET', fails)) >= 8) return {error:'Too many tries. Wait 15 minutes'};
    const [salt, good] = String(await db('HGET', key, 'pass') || ':').split(':');
    if (!good || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(hash(password, salt)))) {
      if (await db('INCR', fails)===1) await db('EXPIRE', fails, 900);
      return {error:'Wrong name or password'};
    }
    name = await db('HGET', key, 'name');
  }
  await db('SET', session, name);
  names.set(token, name);
  return {player: await profile(name)};
}

// Free coins have no cash value: +10 for a win.
async function record(winner, loser) {
  const w = names.get(winner), l = names.get(loser);
  if (!w || !l || w.toLowerCase()===l.toLowerCase()) return;
  await db('HINCRBY', 'u:'+w.toLowerCase(), 'wins', 1);
  await db('HINCRBY', 'u:'+w.toLowerCase(), 'coins', 10);
  await db('HINCRBY', 'u:'+l.toLowerCase(), 'losses', 1);
}
module.exports = {handle, record, names};
