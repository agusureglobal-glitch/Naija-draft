// 10x10 draughts rules. Board: 100 cells, '' | 'w' | 'b' | 'W' | 'B' (capital = king).
const N = 10, DIRS = [[-1,-1],[-1,1],[1,-1],[1,1]];
const inside = (r,c) => r>=0 && r<N && c>=0 && c<N;
function newBoard() {
  return Array.from({length:100}, (_,i) => {
    const r = i/10|0, c = i%10;
    if ((r+c)%2) return '';          // long diagonal is on each player's right
    return r<4 ? 'b' : r>5 ? 'w' : '';
  });
}
const colour = p => p.toLowerCase();
function captures(b, from, piece) {
  const out = [], king = piece !== colour(piece), me = colour(piece);
  (function walk(at, path, taken) {
    let extended = false;
    for (const [dr,dc] of DIRS) {
      let r = (at/10|0)+dr, c = at%10+dc;
      while (king && inside(r,c) && (!b[r*10+c] || r*10+c===from)) { r+=dr; c+=dc; }
      if (!inside(r,c)) continue;
      const victim = r*10+c;
      if (!b[victim] || victim===from || colour(b[victim])===me || taken.includes(victim)) continue;
      r+=dr; c+=dc;
      while (inside(r,c) && (!b[r*10+c] || r*10+c===from)) {
        extended = true;
        walk(r*10+c, [...path, r*10+c], [...taken, victim]);
        if (!king) break;
        r+=dr; c+=dc;
      }
    }
    if (!extended && taken.length) out.push({from, path, taken});
  })(from, [], []);
  return out;
}
function legalMoves(b, turn) {
  let caps = [], quiet = [];
  b.forEach((p, i) => {
    if (!p || colour(p)!==turn) return;
    caps.push(...captures(b, i, p));
    const king = p!==turn;
    for (const [dr,dc] of DIRS) {
      if (!king && dr !== (turn==='w' ? -1 : 1)) continue;
      let r=(i/10|0)+dr, c=i%10+dc;
      while (inside(r,c) && !b[r*10+c]) {
        quiet.push({from:i, path:[r*10+c], taken:[]});
        if (!king) break;
        r+=dr; c+=dc;
      }
    }
  });
  if (!caps.length) return quiet;
  const most = Math.max(...caps.map(m => m.taken.length));   // must take the most
  return caps.filter(m => m.taken.length===most);
}
function apply(b, m) {
  const n = b.slice(), to = m.path[m.path.length-1];
  let p = n[m.from]; n[m.from] = '';
  m.taken.forEach(i => n[i] = '');
  if ((p==='w' && to<10) || (p==='b' && to>=90)) p = p.toUpperCase();
  n[to] = p;
  return n;
}
module.exports = { newBoard, legalMoves, apply };
