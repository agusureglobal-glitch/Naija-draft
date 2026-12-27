const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const G = require('./game');
const rooms = new Map();
const page = () => fs.readFileSync(path.join(__dirname,'index.html'));
const id = n => crypto.randomBytes(n).toString('hex');

function fresh(room) {
  Object.assign(room, {board:G.newBoard(), turn:'w', winner:null, quiet:0, last:null});
}
function view(room, token) {
  const you = room.seats.w===token ? 'w' : room.seats.b===token ? 'b' : null;
  return {chat:room.chat||[], board:room.board, turn:room.turn, winner:room.winner, last:room.last, you,
    ready: !!(room.seats.w && room.seats.b),
    moves: you===room.turn && !room.winner && room.seats.b ? G.legalMoves(room.board, room.turn) : []};
}
const push = room => room.clients.forEach(c => c.res.write(`data: ${JSON.stringify(view(room,c.token))}\n\n`));
const reply = (res, code, obj) => { res.writeHead(code, {'Content-Type':'application/json'}); res.end(JSON.stringify(obj)); };

function act(room, token, a) {
  const you = room.seats.w===token ? 'w' : room.seats.b===token ? 'b' : null;
  if (!you) return 'You are watching only';
  if (a.type==='chat') {
    const text = String(a.text||'').trim().slice(0,200);
    if (text) room.chat = [...(room.chat||[]), {by:you, text}].slice(-30);
    return;
  }
  if (a.type==='rematch' && room.winner) { const {w,b} = room.seats; room.seats = {w:b, b:w}; fresh(room); return; }
  if (room.winner || !room.seats.b) return 'Game not active';
  if (a.type==='resign') { room.winner = you==='w' ? 'b' : 'w'; return; }
  if (a.type!=='move' || you!==room.turn) return 'Not your turn';
  const m = G.legalMoves(room.board, room.turn).find(x => x.from===a.from && String(x.path)===String(a.path));
  if (!m) return 'Illegal move';
  const king = room.board[m.from] !== room.turn;
  room.quiet = king && !m.taken.length ? room.quiet+1 : 0;
  room.board = G.apply(room.board, m);
  room.turn = room.turn==='w' ? 'b' : 'w';
  room.last = m;
  if (!G.legalMoves(room.board, room.turn).length) room.winner = you;
  else if (room.quiet>=50) room.winner = 'draw';
}

const server = http.createServer((req,res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname==='/') { res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'}); return res.end(page()); }
  if (url.pathname==='/events') {
    const room = rooms.get(url.searchParams.get('room')), token = url.searchParams.get('token');
    if (!room) return reply(res, 404, {error:'No such game'});
    res.writeHead(200, {'Content-Type':'text/event-stream','Cache-Control':'no-cache','X-Accel-Buffering':'no'});
    const client = {res, token}; room.clients.add(client); room.seen = Date.now();
    res.write(`data: ${JSON.stringify(view(room,token))}\n\n`);
    const beat = setInterval(() => res.write(': ping\n\n'), 20000);
    return req.on('close', () => { clearInterval(beat); room.clients.delete(client); });
  }
  if (req.method!=='POST') return reply(res, 404, {error:'Not found'});
  let body = '';
  req.on('data', d => { body += d; if (body.length>2000) req.destroy(); });
  req.on('end', () => {
    let a; try { a = JSON.parse(body); } catch { return reply(res, 400, {error:'Bad request'}); }
    if (!a || typeof a.token!=='string' || !a.token) return reply(res, 400, {error:'Bad request'});
    if (url.pathname==='/new') {
      if (rooms.size>=5000) return reply(res, 503, {error:'Server full'});
      const code = id(4), room = {seats:{w:a.token,b:null}, clients:new Set(), seen:Date.now()};
      fresh(room); rooms.set(code, room); return reply(res, 200, {room:code});
    }
    const room = rooms.get(a.room);
    if (!room) return reply(res, 404, {error:'No such game'});
    room.seen = Date.now();
    if (url.pathname==='/join') {
      if (!room.seats.b && room.seats.w!==a.token) room.seats.b = a.token;
      push(room); return reply(res, 200, {});
    }
    const error = act(room, a.token, a);
    if (error) return reply(res, 400, {error});
    push(room); reply(res, 200, {});
  });
});
setInterval(() => rooms.forEach((r,k) => { if (!r.clients.size && Date.now()-r.seen>86400000) rooms.delete(k); }), 3600000).unref();
server.listen(process.env.PORT || 3000, () => console.log('Draft running on port', server.address().port));
