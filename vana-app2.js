// VANA app: live markets + Grow planner + holdings + rebalance check + user accounts. One file, no dependencies. Node 18+.
// Run: node vana-app.js   then open http://localhost:3000
// Data: Stooq (indices, gold) and open.er-api.com (USD/KES). Free, delayed, information only.
const http = require('http');
const PORT = process.env.PORT || 3000;
const ASSETS = [
  { s: '^spx', n: 'S&P 500', k: 'Global shares' },
  { s: '^ndx', n: 'Nasdaq 100', k: 'Global shares' },
  { s: '^dax', n: 'DAX (Germany)', k: 'Global shares' },
  { s: '^ukx', n: 'FTSE 100 (UK)', k: 'Global shares' },
  { s: 'xauusd', n: 'Gold (USD/oz)', k: 'Gold' },
];
let cache = { t: 0, d: null };

async function get(url) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 6000);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error(r.status); return await r.text(); }
  finally { clearTimeout(t); }
}
async function stooq(a) {
  try {
    const p = (await get('https://stooq.com/q/l/?s=' + encodeURIComponent(a.s) + '&f=sd2t2oc&e=csv')).trim().split(',');
    const open = parseFloat(p[3]), close = parseFloat(p[4]);
    if (!isFinite(close)) throw new Error('no data');
    return { s: a.s, name: a.n, group: a.k, price: close, changePct: isFinite(open) && open ? (close / open - 1) * 100 : null, asOf: p[1] + ' ' + p[2] };
  } catch (e) { return { s: a.s, name: a.n, group: a.k, error: 'Unavailable' }; }
}
async function fx() {
  try {
    const j = JSON.parse(await get('https://open.er-api.com/v6/latest/USD'));
    return { s: 'fx', name: 'USD / KES', group: 'Currency', price: j.rates.KES, changePct: null, asOf: String(j.time_last_update_utc).slice(0, 16) };
  } catch (e) { return { s: 'fx', name: 'USD / KES', group: 'Currency', error: 'Unavailable' }; }
}
async function markets() {
  if (cache.d && Date.now() - cache.t < 60000) return cache.d;
  const d = await Promise.all([fx(), ...ASSETS.map(stooq)]);
  cache = { t: Date.now(), d };
  return d;
}

const PAGE = String.raw`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>VANA</title>
<style>
:root{--bg:#eef3f1;--sf:#fff;--ink:#12263a;--mu:#5d7083;--ac:#0e5a5a;--ok:#1f8a4c;--bad:#c0392b;--bd:#d5dfdc}
@media(prefers-color-scheme:dark){:root{--bg:#0d1a22;--sf:#15262f;--ink:#e6eef0;--mu:#8ba0ab;--ac:#4cc3b5;--ok:#4cc38a;--bad:#ff7a6b;--bd:#264049}}
*{box-sizing:border-box}body{margin:auto;max-width:720px;padding:14px 14px 40px;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif}
h1{margin:0;font-size:28px;letter-spacing:-.5px}h2{font-size:18px;margin:20px 0 8px}p{margin:4px 0}.mu{color:var(--mu);font-size:13px}
.c{background:var(--sf);border:1px solid var(--bd);border-radius:10px;padding:12px;margin:8px 0}
.row{display:flex;gap:8px;flex-wrap:wrap}.row>*{flex:1;min-width:120px}
.t{display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid var(--bd)}.t:last-child{border:0}
input,select,button{font:inherit;padding:10px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--ink);width:100%}
button.b{background:var(--ac);color:var(--bg);border:0;font-weight:600;margin-top:8px}button.x{width:auto;border:0;background:none;color:var(--mu);padding:0 6px}
.up,.pos{color:var(--ok)}.dn,.neg{color:var(--bad)}.big{font-size:22px;font-weight:700}
.bar{height:8px;background:var(--bd);border-radius:4px;overflow:hidden;margin-top:4px}.bar i{display:block;height:100%;background:var(--ac)}
.note{border-left:3px solid #d99a00;padding:6px 10px;font-size:13px;color:var(--mu);margin:12px 0}
</style></head><body>
<div class="row" style="align-items:center"><div><h1>VANA</h1><div class="mu">Small capital. Intelligent growth.</div></div>
<div style="max-width:110px"><select id="cur" onchange="S.cur=this.value;save();R()"><option>KSh</option><option>USD</option></select></div></div>
<div class="note">Planning and information only. Not investment advice, no guaranteed returns, and VANA never holds or moves your money. Invest through a CMA-licensed provider.</div>
<div id="au" class="c"></div>
<h2>Live markets</h2><div id="tk" class="c mu">Loading prices...</div>
<div id="pl"></div>
<h2>Your holdings</h2>
<div class="c"><div class="row"><input id="hn" placeholder="Name (e.g. Money market fund)"><select id="hb"></select></div>
<div class="row" style="margin-top:8px"><select id="hl" onchange="autoB()"></select><input id="ha" type="number" inputmode="decimal" placeholder="Amount invested (KSh)"></div>
<button class="b" onclick="addH()">Add holding</button>
<p class="mu">Linked holdings move with the live price from the moment you add them. Manual holdings keep the amount you enter. Currency effects are counted for USD assets only.</p></div>
<div id="hd"></div>
<script>
var S={cur:'KSh',i:0,m:5000,y:10,fee:1,r:'bal',H:[]},M=[],FX=130;
try{var d0=localStorage.getItem('vana2');if(d0)S=Object.assign(S,JSON.parse(d0))}catch(e){}
var ME=null,st=null;
function save(){try{localStorage.setItem('vana2',JSON.stringify(S))}catch(e){}
if(ME){clearTimeout(st);st=setTimeout(function(){fetch('/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(S)}).catch(function(){})},800)}}
async function api(p,m,b){var r=await fetch(p,{method:m,headers:{'Content-Type':'application/json'},body:b?JSON.stringify(b):undefined});var j={};try{j=await r.json()}catch(e){}if(!r.ok)throw new Error(j.error||'Something went wrong. Try again.');return j}
function authUI(){$('au').innerHTML=ME?'<div class="t" style="border:0"><span>Signed in as <b>'+esc(ME)+'</b><div class="mu">Your plan and holdings are saved to your account.</div></span><button class="x" onclick="out()">Log out</button></div>':'<b>Save your plan</b><div class="mu">Sign in to keep your holdings on any device. Without an account they stay on this phone only.</div><div class="row" style="margin-top:8px"><input id="ae" type="email" placeholder="Email" autocomplete="email"><input id="ap" type="password" placeholder="Password (8+ characters)" autocomplete="current-password"></div><div class="row"><button class="b" onclick="auth(\'login\')">Log in</button><button class="b" onclick="auth(\'signup\')">Create account</button></div><div id="am" class="mu" role="alert"></div><div class="mu">We store only your email, a scrambled password and your plan.</div>'}
async function auth(k){try{var j=await api('/api/'+k,'POST',{email:$('ae').value,password:$('ap').value});ME=j.email;if(j.state)S=Object.assign(S,j.state);authUI();R();save()}catch(e){$('am').textContent=e.message}}
async function out(){try{await api('/api/logout','POST')}catch(e){}ME=null;S={cur:S.cur,i:0,m:5000,y:10,fee:1,r:'bal',H:[]};try{localStorage.removeItem('vana2')}catch(e){}authUI();R()}
var N=['Money market funds','Bonds & T-bills','Global index funds','Gold'];
var PM={cons:[40,40,10,10],bal:[20,30,40,10],gro:[5,15,70,10]};
var A=[[5,9,11],[4,12,14],[-2,9,14],[-2,5,10]],LB=['Bad case','Expected','Good case'];
var LIVE=[['','Manual (no live link)'],['^spx','S&P 500'],['^ndx','Nasdaq 100'],['^dax','DAX'],['^ukx','FTSE 100'],['xauusd','Gold']];
var USDA={'^spx':1,'^ndx':1,'xauusd':1};
function $(i){return document.getElementById(i)}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function cv(k){return S.cur=='USD'?k/FX:k}
function f(n){return S.cur+' '+Math.round(n).toLocaleString('en-US')}
function px(s){var x=M.find(function(a){return a.s==s});return x&&!x.error?x.price:null}
function sg(k,x){S[k]=k=='r'?x:Math.max(0,+x||0);save();R()}
function gi(k,l){return '<label class="mu">'+l+'<input type="number" inputmode="decimal" value="'+S[k]+'" onchange="sg(\''+k+'\',this.value)"></label>'}
function val(h){if(!h.a)return h.q;var n=px(h.a);if(n==null||!h.e)return h.q;return h.q*(n/h.e)*(USDA[h.a]?FX/h.fx:1)}
function autoB(){var s=$('hl').value;if(s)$('hb').value=s=='xauusd'?3:2}
function addH(){var q=+$('ha').value;if(!$('hn').value||!(q>0))return alert('Enter a name and an amount above zero.');var s=$('hl').value;
if(s&&px(s)==null)return alert('Live price not available yet. Try again in a minute.');
S.H.push({n:$('hn').value,b:+$('hb').value,a:s,q:q,e:s?px(s):0,fx:FX});save();$('hn').value='';$('ha').value='';R()}
function delH(i){S.H.splice(i,1);save();R()}
function grow(){var g=S,P=PM[g.r],put=g.i+g.m*g.y*12,out=[],mx=1;
for(var k=0;k<3;k++){var r=P.reduce(function(s,p,j){return s+p*A[j][k]},0)/100-g.fee,mr=Math.pow(1+r/100,1/12)-1,b=g.i;for(var n=0;n<g.y*12;n++)b=b*(1+mr)+g.m;out.push({l:LB[k],b:b,r:r});mx=Math.max(mx,b)}
var real=out[1].b/Math.pow(1.05,g.y);
var h='<h2>Grow planner</h2><div class="c"><div class="row">'+gi('i','Starting amount ('+S.cur+')')+gi('m','Add each month ('+S.cur+')')+gi('y','Years')+gi('fee','Yearly fees %')+'</div>';
h+='<label class="mu">Risk level<select onchange="sg(\'r\',this.value)"><option value="cons"'+(g.r=='cons'?' selected':'')+'>Cautious</option><option value="bal"'+(g.r=='bal'?' selected':'')+'>Balanced</option><option value="gro"'+(g.r=='gro'?' selected':'')+'>Growth</option></select></label></div>';
h+='<div class="c"><div class="mu">You put in '+f(put)+' over '+g.y+' years</div>'+out.map(function(o){return '<div style="margin:8px 0"><div class="t" style="border:0"><span>'+o.l+' <span class="mu">('+o.r.toFixed(1)+'%/yr)</span></span><b>'+f(o.b)+'</b></div><div class="bar"><i style="width:'+o.b/mx*100+'%"></i></div></div>'}).join('')+'<p class="mu">Expected case after 5% yearly inflation is worth about '+f(real)+' in today\'s money. Projections use assumed average returns, not guarantees. You can lose money.</p></div>';
h+='<h2>Global mix for this risk level</h2><div class="c">'+P.map(function(p,j){return '<div class="t"><span>'+N[j]+'</span><b>'+p+'%</b></div>'}).join('')+'<p class="mu">Assumed yearly return (bad/expected/good): '+A.map(function(a,j){return N[j].split(' ')[0]+' '+a.join('/')+'%'}).join(' · ')+'</p></div>';
$('pl').innerHTML=h}
function hold(){var v=S.H.map(val),tot=v.reduce(function(a,b){return a+b},0),P=PM[S.r],bt=[0,0,0,0];S.H.forEach(function(h,i){bt[h.b]+=v[i]});
var h='<div class="c"><div class="mu">Total value now</div><div class="big">'+f(cv(tot))+'</div>';
h+=S.H.length?S.H.map(function(x,i){var g=v[i]-x.q;return '<div class="t"><span>'+esc(x.n)+' <span class="mu">'+N[x.b]+(x.a?' · live':'')+'</span></span><span>'+f(cv(v[i]))+(x.a?' <span class="'+(g>=0?'pos':'neg')+'">('+(g>=0?'+':'')+Math.round(g/x.q*100)+'%)</span>':'')+' <button class="x" onclick="delH('+i+')" aria-label="Remove">✕</button></span></div>'}).join(''):'<p class="mu">No holdings yet. Add one above.</p>';
h+='</div><h2>Rebalance check</h2><div class="c">';
if(tot>0)h+=P.map(function(p,j){var cur=bt[j]/tot*100,mv=p*tot/100-bt[j],ok=Math.abs(cur-p)<=5;return '<div class="t"><span>'+N[j]+' <span class="mu">'+Math.round(cur)+'% vs '+p+'%</span></span><b class="'+(ok?'pos':'neg')+'">'+(ok?'On target':(mv>0?'Add ':'Reduce ')+f(cv(Math.abs(mv))))+'</b></div>'}).join('')+'<p class="mu">Targets follow your risk level in the planner. Drift over 5 points is flagged.</p>';
else h+='<p class="mu">Add holdings to see what to adjust.</p>';
$('hd').innerHTML=h+'</div>'}
function R(){$('cur').value=S.cur;grow();hold()}
async function mk(){try{var r=await fetch('/api/markets');M=await r.json();var x=M.find(function(a){return a.s=='fx'});if(x&&!x.error)FX=x.price;
$('tk').className='c';$('tk').innerHTML=M.map(function(x){if(x.error)return '<div class="t"><span>'+x.name+'</span><span class="mu">Unavailable</span></div>';
var c=x.changePct==null?'':' <span class="'+(x.changePct>=0?'up':'dn')+'">'+(x.changePct>=0?'+':'')+x.changePct.toFixed(2)+'%</span>';
return '<div class="t"><span>'+x.name+'<div class="mu">'+x.asOf+'</div></span><b>'+x.price.toLocaleString('en-US',{maximumFractionDigits:2})+c+'</b></div>'}).join('');hold()}
catch(e){$('tk').textContent='Cannot reach the server. Retrying...'}}
$('hb').innerHTML=N.map(function(n,i){return '<option value="'+i+'">'+n+'</option>'}).join('');
$('hl').innerHTML=LIVE.map(function(l){return '<option value="'+l[0]+'">'+l[1]+'</option>'}).join('');
authUI();R();mk();setInterval(mk,60000);
api('/api/me','GET').then(function(j){ME=j.email;if(j.state)S=Object.assign(S,j.state);authUI();R()}).catch(function(){});
</script></body></html>`;

const crypto = require('crypto'), fs = require('fs'), { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);
// Accounts are stored in a JSON file. On free hosts the disk can reset on restart: use a persistent disk (set DATA_FILE) before real users.
const FILE = process.env.DATA_FILE || 'vana-data.json';
let DB = { users: {}, sessions: {} }, dirty = false;
try { DB = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) {}
function flush() { if (!dirty) return; dirty = false; try { fs.writeFileSync(FILE + '.tmp', JSON.stringify(DB)); fs.renameSync(FILE + '.tmp', FILE); } catch (e) { console.error('Save failed', e.message); } }
setInterval(flush, 2000);
['SIGTERM', 'SIGINT'].forEach(sg => process.on(sg, () => { flush(); process.exit(0); }));
const SEC = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' };
const send = (res, code, obj, h) => { res.writeHead(code, Object.assign({ 'Content-Type': 'application/json' }, SEC, h || {})); res.end(JSON.stringify(obj)); };
const body = req => new Promise((ok, no) => { let b = ''; req.on('data', c => { b += c; if (b.length > 100000) { no(new Error('big')); req.destroy(); } }); req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch (e) { no(e); } }); req.on('error', no); });
const cookie = (req, n) => { const m = (req.headers.cookie || '').split(/;\s*/).find(x => x.startsWith(n + '=')); return m ? m.slice(n.length + 1) : null; };
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const sess = req => { const t = cookie(req, 'vs'); if (!t) return null; const s = DB.sessions[sha(t)]; return s && s.exp > Date.now() && DB.users[s.e] ? s.e : null; };
const tries = {};
const limited = ip => { const n = Date.now(), a = (tries[ip] || []).filter(t => n - t < 9e5); a.push(n); tries[ip] = a; return a.length > 10; };
const num = (v, lo, hi, d) => { v = +v; return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
const LIVEOK = ['', '^spx', '^ndx', '^dax', '^ukx', 'xauusd'];
function clean(s) {
  s = s && typeof s === 'object' ? s : {};
  return {
    cur: s.cur === 'USD' ? 'USD' : 'KSh', i: num(s.i, 0, 1e12, 0), m: num(s.m, 0, 1e12, 5000), y: num(s.y, 0, 60, 10), fee: num(s.fee, 0, 20, 1),
    r: ['cons', 'bal', 'gro'].includes(s.r) ? s.r : 'bal',
    H: (Array.isArray(s.H) ? s.H : []).slice(0, 100).map(h => ({ n: String(h.n || '').slice(0, 60), b: Math.round(num(h.b, 0, 3, 0)), a: LIVEOK.includes(h.a) ? h.a : '', q: num(h.q, 0, 1e12, 0), e: num(h.e, 0, 1e12, 0), fx: num(h.fx, 0, 1e6, 0) })),
  };
}
async function login(req, res, u) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (limited(ip)) return send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });
  const b = await body(req), e = String(b.email || '').trim().toLowerCase(), p = String(b.password || '');
  if (e.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return send(res, 400, { error: 'Enter a valid email.' });
  if (u === '/api/signup') {
    if (p.length < 8 || p.length > 200) return send(res, 400, { error: 'Password needs 8 or more characters.' });
    if (DB.users[e]) return send(res, 409, { error: 'That email is already registered. Try logging in.' });
    if (Object.keys(DB.users).length >= 5000) return send(res, 503, { error: 'Sign-ups are full right now.' });
    const salt = crypto.randomBytes(16).toString('hex');
    DB.users[e] = { salt, hash: (await scrypt(p, salt, 64)).toString('hex'), state: null, created: Date.now() };
  } else {
    const us = DB.users[e], h = await scrypt(p, us ? us.salt : '0'.repeat(32), 64);
    if (!us || !crypto.timingSafeEqual(h, Buffer.from(us.hash, 'hex'))) return send(res, 401, { error: 'Wrong email or password.' });
  }
  const tok = crypto.randomBytes(32).toString('hex'), now = Date.now();
  Object.keys(DB.sessions).forEach(k => { if (DB.sessions[k].exp < now) delete DB.sessions[k]; });
  DB.sessions[sha(tok)] = { e, exp: now + 30 * 864e5 }; dirty = true;
  const sec = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  send(res, 200, { email: e, state: DB.users[e].state }, { 'Set-Cookie': 'vs=' + tok + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000' + sec });
}
http.createServer(async (req, res) => {
  try {
    const u = req.url.split('?')[0];
    if (u === '/api/markets') {
      try { return send(res, 200, await markets()); } catch (e) { return send(res, 502, []); }
    }
    if (u === '/api/signup' || u === '/api/login') return req.method === 'POST' ? await login(req, res, u) : send(res, 405, { error: 'Use POST' });
    if (u === '/api/me') { const e = sess(req); return e ? send(res, 200, { email: e, state: DB.users[e].state }) : send(res, 401, { error: 'Not signed in' }); }
    if (u === '/api/state' && req.method === 'PUT') {
      const e = sess(req); if (!e) return send(res, 401, { error: 'Not signed in' });
      DB.users[e].state = clean(await body(req)); dirty = true; return send(res, 200, { ok: true });
    }
    if (u === '/api/logout') {
      const t = cookie(req, 'vs'); if (t) { delete DB.sessions[sha(t)]; dirty = true; }
      return send(res, 200, { ok: true }, { 'Set-Cookie': 'vs=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' });
    }
    res.writeHead(200, Object.assign({ 'Content-Type': 'text/html; charset=utf-8' }, SEC)); res.end(PAGE);
  } catch (e) { send(res, 400, { error: 'Bad request' }); }
}).listen(PORT, () => console.log('VANA running on http://localhost:' + PORT));
