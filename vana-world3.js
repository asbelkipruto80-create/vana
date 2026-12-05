// VANA World v3: markets site with charts, news, CSV export, Kenya NSE, smart insights and installable app (PWA).
// One file, no dependencies. Node 18+. Run: node vana-world.js  then open http://localhost:3000
// Data: Stooq (indices, stocks, commodities), CoinGecko (crypto), open.er-api.com (currencies). Free, delayed, information only.
const http = require('http');
const PORT = process.env.PORT || 3000;
const SETS = {
  world: [['^spx','S&P 500','ðŸ‡ºðŸ‡¸ USA'],['^dji','Dow Jones','ðŸ‡ºðŸ‡¸ USA'],['^ndx','Nasdaq 100','ðŸ‡ºðŸ‡¸ USA'],['^ukx','FTSE 100','ðŸ‡¬ðŸ‡§ UK'],['^dax','DAX','ðŸ‡©ðŸ‡ª Germany'],['^cac','CAC 40','ðŸ‡«ðŸ‡· France'],['^nkx','Nikkei 225','ðŸ‡¯ðŸ‡µ Japan'],['^hsi','Hang Seng','ðŸ‡­ðŸ‡° Hong Kong'],['^shc','Shanghai Composite','ðŸ‡¨ðŸ‡³ China'],['^snx','Sensex','ðŸ‡®ðŸ‡³ India'],['^aor','All Ordinaries','ðŸ‡¦ðŸ‡º Australia'],['^bvp','Bovespa','ðŸ‡§ðŸ‡· Brazil']],
  stocks: [['aapl.us','Apple','US stock'],['msft.us','Microsoft','US stock'],['nvda.us','Nvidia','US stock'],['amzn.us','Amazon','US stock'],['googl.us','Alphabet','US stock'],['meta.us','Meta','US stock'],['tsla.us','Tesla','US stock'],['jpm.us','JPMorgan','US stock'],['v.us','Visa','US stock']],
  commodities: [['xauusd','Gold','USD per oz'],['xagusd','Silver','USD per oz'],['cl.f','Crude oil (WTI)','USD per barrel'],['cb.f','Brent crude','USD per barrel'],['ng.f','Natural gas','USD per MMBtu'],['hg.f','Copper','USD per lb']],
};
const COINS = [['bitcoin','Bitcoin'],['ethereum','Ethereum'],['binancecoin','BNB'],['solana','Solana'],['ripple','XRP'],['cardano','Cardano'],['dogecoin','Dogecoin'],['litecoin','Litecoin']];
const CUR = ['KES','EUR','GBP','JPY','CNY','INR','NGN','ZAR','GHS','UGX','TZS','AED','CAD','AUD','CHF'];
let cache = { t: 0, d: null };

async function get(url) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 7000);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error(r.status); return await r.text(); }
  finally { clearTimeout(t); }
}
async function stooqSet(list) {
  try {
    const txt = await get('https://stooq.com/q/l/?s=' + list.map(x => encodeURIComponent(x[0])).join('+') + '&f=sd2t2oc&e=csv');
    const m = {};
    txt.trim().split(/\r?\n/).forEach(l => { const p = l.split(','); m[p[0].toLowerCase()] = p; });
    return list.map(x => {
      const p = m[x[0].toLowerCase()]; if (!p) return null;
      const o = parseFloat(p[3]), c = parseFloat(p[4]); if (!isFinite(c)) return null;
      return { s: x[0], name: x[1], sub: x[2] || '', price: c, changePct: isFinite(o) && o ? (c / o - 1) * 100 : null, asOf: p[1] + ' ' + p[2] };
    }).filter(Boolean);
  } catch (e) { return []; }
}
async function coins() {
  try {
    const j = JSON.parse(await get('https://api.coingecko.com/api/v3/simple/price?ids=' + COINS.map(c => c[0]).join(',') + '&vs_currencies=usd&include_24hr_change=true'));
    const t = new Date().toISOString().slice(0, 16).replace('T', ' ');
    return COINS.filter(c => j[c[0]] && isFinite(j[c[0]].usd)).map(c => ({ s: c[0], name: c[1], sub: 'Crypto Â· information only', price: j[c[0]].usd, changePct: j[c[0]].usd_24h_change == null ? null : j[c[0]].usd_24h_change, asOf: t }));
  } catch (e) { return []; }
}
async function rates() {
  try {
    const j = JSON.parse(await get('https://open.er-api.com/v6/latest/USD'));
    const r = {}; CUR.forEach(c => { if (j.rates[c]) r[c] = j.rates[c]; });
    return { rates: r, asOf: String(j.time_last_update_utc).slice(0, 16) };
  } catch (e) { return {}; }
}
async function markets() {
  if (cache.d && Date.now() - cache.t < cache.ttl) return cache.d;
  const [world, stocks, commodities, crypto, fx] = await Promise.all([stooqSet(SETS.world), stooqSet(SETS.stocks), stooqSet(SETS.commodities), coins(), rates()]);
  const d = { world, stocks, commodities, crypto, fx };
  const ok = world.length + stocks.length + commodities.length + crypto.length > 0;
  cache = { t: Date.now(), d, ttl: ok ? 60000 : 8000 };
  return d;
}

// ---- price history and news ----
const KNOWN = new Set([].concat(...Object.values(SETS).map(l => l.map(x => x[0].toLowerCase())), COINS.map(c => c[0])));
const hc = {};
async function hist(s) {
  const k = s.toLowerCase();
  if (!KNOWN.has(k)) throw new Error('unknown');
  if (hc[k] && Date.now() - hc[k].t < 6e5) return hc[k].d;
  let d = [];
  if (COINS.some(c => c[0] === k)) {
    const j = JSON.parse(await get('https://api.coingecko.com/api/v3/coins/' + k + '/market_chart?vs_currency=usd&days=180&interval=daily'));
    d = (j.prices || []).map(p => [new Date(p[0]).toISOString().slice(0, 10), p[1]]);
  } else {
    const txt = await get('https://stooq.com/q/d/l/?s=' + encodeURIComponent(k) + '&i=d');
    d = txt.trim().split(/\r?\n/).slice(1).map(l => { const p = l.split(','); return [p[0], parseFloat(p[4])]; }).filter(x => isFinite(x[1])).slice(-180);
  }
  hc[k] = { t: Date.now(), d };
  return d;
}
const FEEDS = [['BBC Business', 'https://feeds.bbci.co.uk/news/business/rss.xml'], ['CNBC', 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10001147'], ['Capital FM Kenya', 'https://www.capitalfm.co.ke/business/feed/']];
let nc = { t: 0, d: [] };
const unx = x => x.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&#39;|&apos;|&#8217;/g, "'").replace(/&quot;/g, '"').replace(/<[^>]+>/g, '').trim();
async function news() {
  if (Date.now() - nc.t < 3e5 && nc.d.length) return nc.d;
  const lists = await Promise.all(FEEDS.map(async ([src, url]) => {
    try {
      const x = await get(url);
      return (x.match(/<item[\s\S]*?<\/item>/g) || []).slice(0, 8).map(it => {
        const g = t => { const m = it.match(new RegExp('<' + t + '[^>]*>([\\s\\S]*?)</' + t + '>')); return m ? unx(m[1]) : ''; };
        return { src, title: g('title'), link: g('link'), date: g('pubDate') };
      }).filter(n => n.title && /^https?:\/\//.test(n.link));
    } catch (e) { return []; }
  }));
  const d = [].concat(...lists).sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0)).slice(0, 30);
  nc = { t: Date.now(), d };
  return d;
}

// ---- installable app (PWA): icon, manifest, service worker ----
const zlib = require('zlib');
const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); };
const icons = {};
function icon(n) {
  if (icons[n]) return icons[n];
  const row = n * 3 + 1, raw = Buffer.alloc(n * row);
  const seg = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay; let t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy); t = Math.max(0, Math.min(1, t)); return Math.hypot(px - ax - t * dx, py - ay - t * dy); };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x / n - .5) / .3, v = (y / n - .5) / .3; let c = [11, 31, 51];
    if (u * u + v * v <= 1) { c = [240, 180, 41]; if (Math.min(seg(u, v, -.5, -.45, 0, .5), seg(u, v, .5, -.45, 0, .5)) <= .17) c = [11, 31, 51]; }
    const o = y * row + 1 + x * 3; raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2];
  }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(n, 0); ih.writeUInt32BE(n, 4); ih[8] = 8; ih[9] = 2;
  return icons[n] = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const SW = String.raw`const C='vana-v3';
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.add('/')));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))));self.clients.claim()});
self.addEventListener('fetch',e=>{if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>caches.match('/')))}});`;
const MANIFEST = JSON.stringify({ name: 'VANA World Markets', short_name: 'VANA', start_url: '/', display: 'standalone', background_color: '#0b1f33', theme_color: '#0b1f33', description: 'World markets, planner and portfolio', icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] });

const PAGE = String.raw`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>VANA World Markets</title><link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#0b1f33"><link rel="apple-touch-icon" href="/icon-192.png">
<style>
:root{--bg:#f3f6f8;--sf:#fff;--ink:#0f2233;--mu:#64788b;--ac:#0b7a75;--gd:#c98a00;--ok:#15803d;--bad:#c0392b;--bd:#dde5ea;--hd:#0b1f33}
@media(prefers-color-scheme:dark){:root{--bg:#08141d;--sf:#10212d;--ink:#e8f0f3;--mu:#8aa0ad;--ac:#3ccfc1;--gd:#f0b429;--ok:#4cc38a;--bad:#ff7a6b;--bd:#223845;--hd:#050e15}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif}
header{background:var(--hd);color:#fff;position:sticky;top:0;z-index:5}
.top{display:flex;align-items:center;gap:10px;padding:10px 14px;max-width:760px;margin:auto}
.brand{color:#fff;text-decoration:none;font-weight:800;font-size:24px;letter-spacing:-.5px;line-height:1.1;flex:1}.brand span{display:block;color:var(--gd);font-size:11px;font-weight:500;letter-spacing:.3px}
#chip a{color:#cfe0e8;font-size:13px;text-decoration:none;border:1px solid #2b4659;border-radius:999px;padding:5px 10px}
#cur{width:78px;padding:6px;font-size:13px;background:#14304a;color:#fff;border:1px solid #2b4659}
.tkr{overflow:hidden;background:#071827;border-top:1px solid #1d3547}.mq{display:flex;width:max-content;animation:mq 45s linear infinite}
.ti{padding:6px 14px;font-size:13px;color:#cfe0e8;white-space:nowrap}.ti b{color:#fff}
@keyframes mq{to{transform:translateX(-50%)}}@media(prefers-reduced-motion:reduce){.mq{animation:none}.tkr{overflow-x:auto}}
nav{display:flex;gap:6px;overflow-x:auto;padding:8px 12px;max-width:760px;margin:auto}
nav a{color:#cfe0e8;text-decoration:none;padding:6px 13px;border-radius:999px;font-size:14px;white-space:nowrap;border:1px solid #2b4659}
nav a.on{background:var(--gd);color:#0b1f33;border-color:var(--gd);font-weight:700}
main{max-width:760px;margin:auto;padding:14px 14px 30px}
h1{font-size:26px;margin:6px 0 2px;letter-spacing:-.5px}h2{font-size:18px;margin:22px 0 8px}p{margin:4px 0}.mu{color:var(--mu);font-size:13px}
.hero{background:linear-gradient(135deg,#0b1f33,#0b5c63);color:#fff;border-radius:14px;padding:20px 18px;margin-bottom:12px}.hero h1{font-size:30px;margin:0 0 6px}.hero p{color:#cfe0e8}
.c{background:var(--sf);border:1px solid var(--bd);border-radius:12px;padding:6px 12px;margin:8px 0}
.row{display:flex;gap:8px;flex-wrap:wrap}.row>*{flex:1;min-width:110px}
.r{display:flex;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid var(--bd)}.r:last-child{border:0}
.rn{flex:1;min-width:0}.rp{text-align:right;display:flex;flex-direction:column;align-items:flex-end}
.t{display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid var(--bd)}.t:last-child{border:0}
.pl{font-size:12px;font-weight:600}.up,.pos{color:var(--ok)}.dn,.neg{color:var(--bad)}.big{font-size:22px;font-weight:700}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.tile,a.card{background:var(--sf);border:1px solid var(--bd);border-radius:12px;padding:12px;color:var(--ink);text-decoration:none;display:block}
a.card b{display:block;color:var(--ac)}
input,select,button{font:inherit;padding:10px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--ink);width:100%}
button.b{background:var(--ac);color:var(--bg);border:0;font-weight:600;margin-top:8px}
button.x,button.star{width:auto;border:0;background:none;color:var(--mu);padding:4px 8px;font-size:18px}button.star.on{color:var(--gd)}
.bar{height:8px;background:var(--bd);border-radius:4px;overflow:hidden;margin-top:4px}.bar i{display:block;height:100%;background:var(--ac)}
.note{border-left:3px solid var(--gd);padding:6px 10px;font-size:13px;color:var(--mu);margin:12px 0}
#bn .note{max-width:760px;margin:8px auto;background:var(--sf);color:var(--ink)}
#ov{display:none;position:fixed;inset:0;background:rgba(5,14,21,.7);z-index:20;align-items:flex-end}
.sheet{background:var(--sf);width:100%;max-width:760px;margin:0 auto;border-radius:16px 16px 0 0;padding:12px 16px 20px;max-height:88vh;overflow:auto}
.lk{cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px}
footer{max-width:760px;margin:auto;padding:0 14px 40px}
</style></head><body>
<header><div class="top"><a class="brand" href="/">VANA<span>Small capital. Intelligent growth.</span></a><span id="chip"></span>
<select id="cur" aria-label="Currency" onchange="S.cur=this.value;save();R()"><option>KSh</option><option>USD</option></select></div>
<div id="tkr" class="tkr"></div><nav id="nav"></nav></header>
<div id="bn"></div><main id="v"></main><div id="ov" onclick="if(event.target==this)cx()"></div>
<footer><div class="note">Prices come from Stooq, CoinGecko and open.er-api.com, are delayed, and are for information only. Not investment advice, no guaranteed returns. Crypto is shown for information only. VANA never holds or moves your money: invest through a CMA-licensed provider.</div></footer>
<script>
var S={cur:'KSh',i:0,m:5000,y:10,fee:1,r:'bal',H:[],W:['^spx','xauusd','bitcoin'],AL:[]},D={world:[],stocks:[],commodities:[],crypto:[],fx:{}},FX=130,ME=null,st=null,loaded=false;
var PATH=location.pathname.replace(/\/$/,'')||'/';
try{var d0=localStorage.getItem('vana3');if(d0)S=Object.assign(S,JSON.parse(d0))}catch(e){}
function $(i){return document.getElementById(i)}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function save(){try{localStorage.setItem('vana3',JSON.stringify(S))}catch(e){}
if(ME){clearTimeout(st);st=setTimeout(function(){fetch('/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(S)}).catch(function(){})},800)}}
async function api(p,m,b){var r=await fetch(p,{method:m,headers:{'Content-Type':'application/json'},body:b?JSON.stringify(b):undefined});var j={};try{j=await r.json()}catch(e){}if(!r.ok)throw new Error(j.error||'Something went wrong. Try again.');return j}
var NAV=[['/','Home'],['/world','World'],['/stocks','Stocks'],['/forex','Forex'],['/commodities','Commodities'],['/crypto','Crypto'],['/nse','Kenya NSE'],['/insights','Insights'],['/news','News'],['/watchlist','Watchlist'],['/planner','Planner'],['/portfolio','Portfolio'],['/account','Account']];
var CARDS=[['/world','World indices','12 markets across every region'],['/stocks','Stocks','Big US companies'],['/forex','Forex','Currency rates and converter'],['/commodities','Commodities','Gold, silver, oil, gas, copper'],['/crypto','Crypto','Top coins, information only'],['/nse','Kenya NSE','Track Safaricom, Equity and more'],['/insights','Market insights','Plain-language summary of today'],['/news','Market news','Latest business headlines'],['/watchlist','Watchlist and alerts','Follow prices, get alerted'],['/planner','Grow planner','See how regular saving can grow'],['/portfolio','Portfolio','Track holdings, check balance']];
var N=['Money market funds','Bonds & T-bills','Global index funds','Gold'];
var PM={cons:[40,40,10,10],bal:[20,30,40,10],gro:[5,15,70,10]};
var A=[[5,9,11],[4,12,14],[-2,9,14],[-2,5,10]],LB=['Bad case','Expected','Good case'];
function all(){return [].concat(D.world,D.stocks,D.commodities,D.crypto)}
function find(s){return all().find(function(x){return x.s==s})}
function px(s){var x=find(s);return x?x.price:null}
function cv(k){return S.cur=='USD'?k/FX:k}
function f(n){return S.cur+' '+Math.round(n).toLocaleString('en-US')}
function fmt(n){return n.toLocaleString('en-US',{maximumFractionDigits:n<1?6:n<100?4:2})}
function pill(c){return c==null?'':'<span class="pl '+(c>=0?'up':'dn')+'">'+(c>=0?'+':'')+c.toFixed(2)+'%</span>'}
function row(x){var w=S.W.indexOf(x.s)>=0;return '<div class="r"><div class="rn"><b class="lk" onclick="ch(\''+x.s+'\')">'+esc(x.name)+'</b><div class="mu">'+esc(x.sub||'')+'</div></div><div class="rp"><b>'+fmt(x.price)+'</b>'+pill(x.changePct)+'</div><button class="star'+(w?' on':'')+'" onclick="tw(\''+x.s+'\')" aria-label="Watch '+esc(x.name)+'">'+(w?'â˜…':'â˜†')+'</button></div>'}
function tw(s){var i=S.W.indexOf(s);if(i<0)S.W.push(s);else S.W.splice(i,1);save();U()}
function lp(key,t,d){return{b:function(){$('v').innerHTML='<h1>'+t+'</h1><p class="mu">'+d+' Tap a name for its chart, â˜† to watch.</p><div id="L" class="c"></div><button class="b" onclick="expL(\''+key+'\')">Export CSV</button>'},u:function(){var a=D[key];$('L').innerHTML=!loaded?'<p class="mu">Loading live prices...</p>':a.length?a.map(row).join(''):'<p class="mu">Prices are not available right now. Check your connection and try again in a minute.</p>'}}}
var KEY=['^spx','^ndx','xauusd','cl.f','bitcoin'];
var home={b:function(){$('v').innerHTML='<div class="hero"><h1>World markets, live.</h1><p>Indices, stocks, currencies, commodities and crypto in one place. Plan your growth and track what you hold.</p></div><div id="hk" class="grid"></div><div id="inst" class="c"><p style="margin-top:8px"><b>Install VANA on your phone</b></p><p class="mu">Open it from your home screen like an app. In Chrome tap â‹® then <b>Install app</b> or <b>Add to Home screen</b>.</p><button class="b" id="ib" style="display:none" onclick="inst()">Install now</button><div style="height:8px"></div></div><h2>Explore</h2><div class="grid">'+CARDS.map(function(c){return '<a class="card" href="'+c[0]+'"><b>'+c[1]+'</b><span class="mu">'+c[2]+'</span></a>'}).join('')+'</div>'},
u:function(){var t=KEY.map(find).filter(Boolean).map(function(x){return '<div class="tile"><div class="mu">'+esc(x.name)+'</div><div class="big">'+fmt(x.price)+'</div>'+pill(x.changePct)+'</div>'});var r=D.fx.rates;if(r&&r.KES)t.push('<div class="tile"><div class="mu">US dollar</div><div class="big">KSh '+fmt(r.KES)+'</div><span class="mu">per 1 USD</span></div>');$('hk').innerHTML=t.length?t.join(''):'<p class="mu">'+(loaded?'Prices are not available right now.':'Loading live prices...')+'</p>'}};
var fxp={b:function(){$('v').innerHTML='<h1>Forex</h1><p class="mu">Currency rates against the US dollar, and a converter.</p><div class="c"><div class="row"><input id="fa" type="number" value="100" inputmode="decimal" oninput="fxc()"><select id="ff" onchange="fxc()"></select><select id="ft" onchange="fxc()"></select></div><p class="big" id="fo" style="margin:8px 0"></p></div><div id="L" class="c"></div>'},
u:function(){var r=D.fx.rates;if(!r){$('L').innerHTML='<p class="mu">'+(loaded?'Rates are not available right now.':'Loading rates...')+'</p>';return}
if(!$('ff').options.length){var o=['USD'].concat(Object.keys(r)).map(function(c){return '<option>'+c+'</option>'}).join('');$('ff').innerHTML=o;$('ft').innerHTML=o;$('ff').value='USD';$('ft').value='KES'}
$('L').innerHTML=Object.keys(r).map(function(c){return '<div class="r"><div class="rn"><b>'+c+'</b>'+(c!='KES'?'<div class="mu">1 '+c+' = KSh '+fmt(r.KES/r[c])+'</div>':'')+'</div><div class="rp"><span>1 USD = <b>'+fmt(r[c])+'</b></span></div></div>'}).join('')+'<p class="mu" style="padding:8px 0">Updated '+esc(D.fx.asOf||'')+' UTC</p>';fxc()}};
function fxc(){var r=D.fx.rates;if(!r)return;var a=+$('fa').value||0,fr=$('ff').value,to=$('ft').value,rf=fr=='USD'?1:r[fr],rt=to=='USD'?1:r[to];$('fo').textContent=fmt(a)+' '+fr+' = '+fmt(a/rf*rt)+' '+to}
var wl={b:function(){$('v').innerHTML='<h1>Watchlist</h1><p class="mu">Prices you follow. Add more with â˜† on any market page.</p><div id="L" class="c"></div><button class="b" onclick="expW()">Export watchlist CSV</button><h2>Price alerts</h2><div class="c"><div class="row" style="margin-top:8px"><select id="as"></select><select id="ad"><option value="above">goes above</option><option value="below">falls below</option></select><input id="ap2" type="number" inputmode="decimal" placeholder="Price"></div><button class="b" onclick="addAL()">Add alert</button><p class="mu">Alerts are checked while VANA is open on your phone.</p><div id="AL"></div></div>'},
u:function(){var a=S.W.map(find).filter(Boolean),cs=$('as').value;$('L').innerHTML=a.length?a.map(row).join(''):'<p class="mu" style="padding:8px 0">'+(loaded?'Nothing watched yet. Tap â˜† on any price to add it.':'Loading...')+'</p>';
$('as').innerHTML=a.map(function(x){return '<option value="'+x.s+'">'+esc(x.name)+' ('+fmt(x.price)+')</option>'}).join('');if(cs)$('as').value=cs;
$('AL').innerHTML=S.AL.length?S.AL.map(function(a,i){var x=find(a.s);return '<div class="r"><div class="rn"><b>'+esc(x?x.name:a.s)+'</b><div class="mu">'+(a.d=='above'?'goes above ':'falls below ')+fmt(a.p)+(a.done?' Â· triggered':'')+'</div></div><button class="x" onclick="delAL('+i+')" aria-label="Remove">âœ•</button></div>'}).join(''):'<p class="mu">No alerts yet.</p>'}};
function addAL(){var s=$('as').value,p=+$('ap2').value;if(!s||!(p>0))return alert('Pick a price from your watchlist and enter a price above zero.');S.AL.push({s:s,d:$('ad').value,p:p,done:false});save();U()}
function delAL(i){S.AL.splice(i,1);save();U()}
function banner(t){var d=document.createElement('div');d.className='note';d.textContent='Alert: '+t;d.onclick=function(){d.remove()};$('bn').prepend(d)}
function checkAL(){var ch=false;S.AL.forEach(function(a){if(a.done)return;var x=find(a.s);if(!x)return;if(a.d=='above'?x.price>=a.p:x.price<=a.p){a.done=true;ch=true;banner(x.name+' is '+a.d+' '+fmt(a.p)+' (now '+fmt(x.price)+'). Tap to close.')}});if(ch)save()}
function sg(k,x){S[k]=k=='r'?x:Math.max(0,+x||0);save();R()}
function gi(k,l){return '<label class="mu">'+l+'<input type="number" inputmode="decimal" value="'+S[k]+'" onchange="sg(\''+k+'\',this.value)"></label>'}
var pln={b:function(){var g=S,P=PM[g.r],put=g.i+g.m*g.y*12,out=[],mx=1;
for(var k=0;k<3;k++){var r=P.reduce(function(s,p,j){return s+p*A[j][k]},0)/100-g.fee,mr=Math.pow(1+r/100,1/12)-1,b=g.i;for(var n=0;n<g.y*12;n++)b=b*(1+mr)+g.m;out.push({l:LB[k],b:b,r:r});mx=Math.max(mx,b)}
var real=out[1].b/Math.pow(1.05,g.y);
var h='<h1>Grow planner</h1><p class="mu">See how regular saving could grow under different outcomes.</p><div class="c"><div class="row" style="margin:8px 0">'+gi('i','Starting amount ('+S.cur+')')+gi('m','Add each month ('+S.cur+')')+gi('y','Years')+gi('fee','Yearly fees %')+'</div>';
h+='<label class="mu">Risk level<select onchange="sg(\'r\',this.value)"><option value="cons"'+(g.r=='cons'?' selected':'')+'>Cautious</option><option value="bal"'+(g.r=='bal'?' selected':'')+'>Balanced</option><option value="gro"'+(g.r=='gro'?' selected':'')+'>Growth</option></select></label><div style="height:8px"></div></div>';
h+='<div class="c"><p class="mu" style="margin-top:8px">You put in '+f(put)+' over '+g.y+' years</p>'+out.map(function(o){return '<div style="margin:8px 0"><div class="t" style="border:0"><span>'+o.l+' <span class="mu">('+o.r.toFixed(1)+'%/yr)</span></span><b>'+f(o.b)+'</b></div><div class="bar"><i style="width:'+o.b/mx*100+'%"></i></div></div>'}).join('')+'<p class="mu" style="margin-bottom:8px">Expected case after 5% yearly inflation is worth about '+f(real)+' in today\'s money. Projections use assumed average returns, not guarantees. You can lose money.</p></div>';
h+='<h2>Global mix for this risk level</h2><div class="c">'+P.map(function(p,j){return '<div class="t"><span>'+N[j]+'</span><b>'+p+'%</b></div>'}).join('')+'<p class="mu" style="padding:6px 0">Assumed yearly return (bad/expected/good): '+A.map(function(a,j){return N[j].split(' ')[0]+' '+a.join('/')+'%'}).join(' Â· ')+'</p></div>';
$('v').innerHTML=h},u:function(){}};
function usdA(s){var x=find(s);return !!x&&(D.commodities.indexOf(x)>=0||D.crypto.indexOf(x)>=0||/\.us$/.test(s)||['^spx','^dji','^ndx'].indexOf(s)>=0)}
function val(h){if(!h.a)return h.q;var n=px(h.a);if(n==null||!h.e)return h.q;return h.q*(n/h.e)*(h.u?FX/h.fx:1)}
function autoB(){var s=$('hl').value;if(s)$('hb').value=(s=='xauusd'||s=='xagusd')?3:2}
function addH(){var q=+$('ha').value;if(!$('hn').value||!(q>0))return alert('Enter a name and an amount above zero.');var s=$('hl').value;
if(s&&px(s)==null)return alert('Live price not available yet. Try again in a minute.');
S.H.push({n:$('hn').value,b:+$('hb').value,a:s,q:q,e:s?px(s):0,fx:FX,u:s&&usdA(s)?1:0});save();$('hn').value='';$('ha').value='';hold()}
function delH(i){S.H.splice(i,1);save();hold()}
var pf={b:function(){$('v').innerHTML='<h1>Portfolio</h1><p class="mu">Track what you hold. Sign in on the Account page to keep it on any device.</p><div class="c"><div class="row" style="margin-top:8px"><input id="hn" placeholder="Name (e.g. Money market fund)"><select id="hb">'+N.map(function(n,i){return '<option value="'+i+'">'+n+'</option>'}).join('')+'</select></div><div class="row" style="margin-top:8px"><select id="hl" onchange="autoB()"><option value="">Manual (no live link)</option></select><input id="ha" type="number" inputmode="decimal" placeholder="Amount invested (KSh)"></div><button class="b" onclick="addH()">Add holding</button><p class="mu" style="padding:6px 0">Linked holdings move with the live price from the moment you add them. Manual holdings keep the amount you enter. Currency effects are counted for USD assets only.</p></div><div id="hd"></div><button class="b" onclick="expH()">Export holdings CSV</button>'},
u:function(){var a=all();if($('hl').options.length<a.length+1){var cs=$('hl').value;$('hl').innerHTML='<option value="">Manual (no live link)</option>'+a.map(function(x){return '<option value="'+x.s+'">'+esc(x.name)+'</option>'}).join('');$('hl').value=cs}hold()}};
function hold(){var v=S.H.map(val),tot=v.reduce(function(a,b){return a+b},0),P=PM[S.r],bt=[0,0,0,0];S.H.forEach(function(h,i){bt[h.b]+=v[i]});
var h='<div class="c"><div class="mu" style="margin-top:8px">Total value now</div><div class="big">'+f(cv(tot))+'</div>';
h+=S.H.length?S.H.map(function(x,i){var g=v[i]-x.q;return '<div class="t"><span>'+esc(x.n)+' <span class="mu">'+N[x.b]+(x.a?' Â· live':'')+'</span></span><span>'+f(cv(v[i]))+(x.a?' <span class="'+(g>=0?'pos':'neg')+'">('+(g>=0?'+':'')+Math.round(g/x.q*100)+'%)</span>':'')+' <button class="x" onclick="delH('+i+')" aria-label="Remove">âœ•</button></span></div>'}).join(''):'<p class="mu" style="padding:6px 0">No holdings yet. Add one above.</p>';
h+='</div><h2>Rebalance check</h2><div class="c">';
if(tot>0)h+=P.map(function(p,j){var cur=bt[j]/tot*100,mv=p*tot/100-bt[j],ok=Math.abs(cur-p)<=5;return '<div class="t"><span>'+N[j]+' <span class="mu">'+Math.round(cur)+'% vs '+p+'%</span></span><b class="'+(ok?'pos':'neg')+'">'+(ok?'On target':(mv>0?'Add ':'Reduce ')+f(cv(Math.abs(mv))))+'</b></div>'}).join('')+'<p class="mu" style="padding:6px 0">Targets follow your risk level on the Planner page. Drift over 5 points is flagged.</p>';
else h+='<p class="mu" style="padding:6px 0">Add holdings to see what to adjust.</p>';
$('hd').innerHTML=h+'</div>'}
var acc={b:function(){$('v').innerHTML='<h1>Account</h1><div id="au" class="c"></div><p class="mu">We store only your email, a scrambled password and your plan: watchlist, alerts and holdings. Accounts live on the server that runs VANA.</p>';authUI()},u:function(){}};
function authUI(){var ch='<a href="/account">'+(ME?esc(ME.split('@')[0].slice(0,12)):'Sign in')+'</a>';$('chip').innerHTML=ch;var a=$('au');if(!a)return;
a.innerHTML=ME?'<div class="t" style="border:0"><span>Signed in as <b>'+esc(ME)+'</b><div class="mu">Your plan and holdings are saved to your account.</div></span><button class="x" style="font-size:14px" onclick="out()">Log out</button></div>':'<p style="margin-top:8px"><b>Save your plan</b></p><div class="mu">Sign in to keep your watchlist, alerts and holdings on any device. Without an account they stay on this phone only.</div><div class="row" style="margin-top:8px"><input id="ae" type="email" placeholder="Email" autocomplete="email"><input id="ap" type="password" placeholder="Password (8+ characters)" autocomplete="current-password"></div><div class="row"><button class="b" onclick="auth(\'login\')">Log in</button><button class="b" onclick="auth(\'signup\')">Create account</button></div><div id="am" class="mu" role="alert" style="padding:6px 0"></div>'}
async function auth(k){try{var j=await api('/api/'+k,'POST',{email:$('ae').value,password:$('ap').value});ME=j.email;if(j.state)S=Object.assign(S,j.state);R();save()}catch(e){$('am').textContent=e.message}}
async function out(){try{await api('/api/logout','POST')}catch(e){}ME=null;S={cur:S.cur,i:0,m:5000,y:10,fee:1,r:'bal',H:[],W:['^spx','xauusd','bitcoin'],AL:[]};try{localStorage.removeItem('vana3')}catch(e){}R()}
function csv(file,rows){var t=rows.map(function(r){return r.map(function(c){c=String(c==null?'':c);return /[",\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c}).join(',')}).join('\n');var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/csv'}));a.download=file;document.body.appendChild(a);a.click();a.remove()}
function pr(x){return [x.name,x.s,x.price,x.changePct==null?'':x.changePct.toFixed(2),x.asOf]}
function expL(k){csv('vana-'+k+'.csv',[['Name','Symbol','Price','Change %','As of']].concat(D[k].map(pr)))}
function expW(){csv('vana-watchlist.csv',[['Name','Symbol','Price','Change %','As of']].concat(S.W.map(find).filter(Boolean).map(pr)))}
function expH(){csv('vana-holdings.csv',[['Name','Bucket','Live link','Invested KSh','Value now KSh','Gain %']].concat(S.H.map(function(h){var v=val(h);return [h.n,N[h.b],h.a,Math.round(h.q),Math.round(v),((v/h.q-1)*100).toFixed(1)]})))}
function expN(){csv('vana-nse.csv',[['Ticker','Name','Price KSh','Previous KSh','Updated']].concat((S.N||[]).map(function(n){return [n.t,n.n,n.p,n.pv,n.d]})))}
var HC={};
async function ch(s,rg){rg=rg||90;var x=find(s),o=$('ov');o.style.display='flex';o.innerHTML='<div class="sheet"><div class="t" style="border:0"><b>'+esc(x?x.name:s)+'</b><button class="x" onclick="cx()" aria-label="Close">âœ•</button></div><div id="cb" class="mu">Loading chart...</div></div>';
try{var d=HC[s]||(HC[s]=await api('/api/hist?s='+encodeURIComponent(s),'GET'));var p=d.slice(-rg);if(p.length<2)throw new Error('no data');
var ys=p.map(function(a){return a[1]}),lo=Math.min.apply(null,ys),hi=Math.max.apply(null,ys),W=320,H=140,
pts=p.map(function(a,i){return (i/(p.length-1)*W).toFixed(1)+','+(H-(a[1]-lo)/((hi-lo)||1)*(H-10)-5).toFixed(1)}).join(' '),c=(ys[ys.length-1]/ys[0]-1)*100;
$('cb').innerHTML='<svg viewBox="0 0 '+W+' '+H+'" width="100%" role="img" aria-label="Price chart"><polyline points="'+pts+'" fill="none" stroke="'+(c>=0?'var(--ok)':'var(--bad)')+'" stroke-width="2"/></svg><div class="t" style="border:0"><span class="mu">'+p[0][0]+'</span><span class="mu">'+p[p.length-1][0]+'</span></div><div class="row"><div><div class="mu">Low</div><b>'+fmt(lo)+'</b></div><div><div class="mu">High</div><b>'+fmt(hi)+'</b></div><div><div class="mu">Change</div>'+pill(c)+'</div></div><div class="row" style="margin-top:8px">'+[[30,'1M'],[90,'3M'],[180,'6M']].map(function(r){return '<button class="b" style="margin:0'+(r[0]==rg?'':';background:var(--bd);color:var(--ink)')+'" onclick="ch(\''+s+'\','+r[0]+')">'+r[1]+'</button>'}).join('')+'</div><button class="b" onclick="expC(\''+s+'\')">Export this chart CSV</button>'}
catch(e){$('cb').textContent='Chart data is not available for this price right now.'}}
function cx(){$('ov').style.display='none'}
function expC(s){csv('vana-'+s.replace(/[^a-z0-9]/gi,'')+'-history.csv',[['Date','Close']].concat(HC[s]||[]))}
var nws={b:function(){$('v').innerHTML='<h1>Market news</h1><p class="mu">Headlines from BBC, CNBC and Capital FM. Tap one to read it at the source.</p><div id="L" class="c"><p class="mu" style="padding:8px 0">Loading headlines...</p></div>';
api('/api/news','GET').then(function(n){$('L').innerHTML=n.length?n.map(function(x){return '<div class="r"><div class="rn"><a href="'+esc(x.link)+'" target="_blank" rel="noopener noreferrer" style="color:var(--ink);text-decoration:none"><b>'+esc(x.title)+'</b></a><div class="mu">'+esc(x.src)+(x.date?' Â· '+esc(x.date.slice(0,22)):'')+'</div></div></div>'}).join(''):'<p class="mu" style="padding:8px 0">Headlines are not available right now.</p>'}).catch(function(){$('L').innerHTML='<p class="mu" style="padding:8px 0">Headlines are not available right now.</p>'})},u:function(){}};
var NSE0=[['SCOM','Safaricom'],['EQTY','Equity Group'],['KCB','KCB Group'],['EABL','East African Breweries'],['COOP','Co-operative Bank'],['ABSA','Absa Bank Kenya'],['SCBK','Standard Chartered Kenya'],['NCBA','NCBA Group'],['KEGN','KenGen'],['BAT','BAT Kenya']];
function nl(){$('L').innerHTML=S.N.length?S.N.map(function(n,i){return '<div class="r"><div class="rn"><b>'+esc(n.n)+'</b><div class="mu">'+esc(n.t)+(n.d?' Â· updated '+esc(n.d):'')+'</div></div><div class="rp"><input type="number" inputmode="decimal" value="'+(n.p||'')+'" placeholder="KSh" aria-label="Price of '+esc(n.n)+'" style="width:100px;padding:6px" onchange="setN('+i+',this.value)">'+(n.pv&&n.p?pill((n.p/n.pv-1)*100):'')+'</div><button class="x" onclick="delN('+i+')" aria-label="Remove">âœ•</button></div>'}).join(''):'<p class="mu" style="padding:8px 0">No stocks yet. Add one below.</p>'}
function setN(i,v){v=+v;if(!(v>0))return;var n=S.N[i];if(v!=n.p){n.pv=n.p;n.p=v;n.d=new Date().toISOString().slice(0,10)}save();nl()}
function delN(i){S.N.splice(i,1);save();nl()}
function addN(){var t=$('nt').value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,10);if(!t)return alert('Enter a ticker, for example KPLC.');S.N.push({t:t,n:$('nn').value.slice(0,40)||t,p:0,pv:0,d:''});save();$('nt').value='';$('nn').value='';nl()}
var nse={b:function(){if(!S.N||!S.N.length){S.N=NSE0.map(function(a){return {t:a[0],n:a[1],p:0,pv:0,d:''}});save()}
$('v').innerHTML='<h1>Kenya NSE</h1><p class="mu">There is no free live NSE price feed, so type in prices from your broker or the NSE website. VANA keeps them and shows the change since your last update.</p><div id="L" class="c"></div><div class="c"><div class="row" style="margin-top:8px"><input id="nt" placeholder="Ticker (e.g. KPLC)"><input id="nn" placeholder="Name"></div><button class="b" onclick="addN()">Add stock</button><div style="height:8px"></div></div><a class="card" href="https://www.nse.co.ke" target="_blank" rel="noopener noreferrer"><b>Open the NSE website</b><span class="mu">Check official prices</span></a><button class="b" onclick="expN()">Export NSE CSV</button>';nl()},u:function(){}};
var IP=null;
function inst(){if(IP){IP.prompt();IP=null;$('ib').style.display='none'}}
if(typeof window!='undefined'&&window.addEventListener)window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();IP=e;var b=$('ib');if(b)b.style.display='block'});
function chg(a){return a.filter(function(x){return x.changePct!=null})}
function sgn(c){return (c>=0?'+':'')+c.toFixed(2)+'%'}
function card(t,x){return '<div class="c"><p style="margin-top:8px"><b>'+t+'</b></p><p class="mu" style="margin-bottom:8px">'+x+'</p></div>'}
var ins={b:function(){$('v').innerHTML='<h1>Market insights</h1><p class="mu">A plain-language summary of today\'s data. Rules-based: not a forecast and not advice.</p><div id="is"></div><h2>Check one asset</h2><div class="c"><div class="row" style="margin-top:8px"><select id="ia"></select><button class="b" style="margin:0" onclick="an()">Check</button></div><div id="io" class="mu" style="padding:8px 0"></div></div>'},
u:function(){var h='';if(!loaded){$('is').innerHTML=card('Loading','Getting live prices...');return}
var w=chg(D.world);if(w.length){var up=w.filter(function(x){return x.changePct>0}).length,r=up/w.length;h+=card('Market mood: '+(r>=.65?'mostly rising':r<=.35?'mostly falling':'mixed'),up+' of '+w.length+' world indices are up today.')}
var a=chg(all()).sort(function(x,y){return y.changePct-x.changePct});if(a.length>3){var t=a.slice(0,2).map(function(x){return esc(x.name)+' '+sgn(x.changePct)}),b=a.slice(-2).reverse().map(function(x){return esc(x.name)+' '+sgn(x.changePct)});h+=card('Biggest movers today','Up: '+t.join(', ')+'. Down: '+b.join(', ')+'.')}
[['xauusd','Gold','Gold often attracts investors looking for safety, though it moves for many reasons.'],['cl.f','Oil (WTI)','Oil prices feed into fuel and transport costs, including in Kenya.'],['bitcoin','Bitcoin','Crypto swings widely. This is for information only.']].forEach(function(k){var x=find(k[0]);if(x&&x.changePct!=null)h+=card(k[1]+' is '+(x.changePct>=0?'up ':'down ')+Math.abs(x.changePct).toFixed(2)+'% today',k[2])});
var r2=D.fx.rates;if(r2&&r2.KES)h+=card('The dollar: KSh '+fmt(r2.KES),'KSh 10,000 is about $'+(10000/r2.KES).toFixed(2)+', and $100 is about KSh '+fmt(100*r2.KES)+'.');
var wm=S.W.map(find).filter(function(x){return x&&x.changePct!=null}).sort(function(x,y){return Math.abs(y.changePct)-Math.abs(x.changePct)})[0];if(wm)h+=card('Your biggest watchlist move',esc(wm.name)+' is '+sgn(wm.changePct)+' today.');
if(S.H.length){var v=S.H.map(val),tot=v.reduce(function(p,q){return p+q},0),bt=[0,0,0,0],P=PM[S.r];S.H.forEach(function(x,i){bt[x.b]+=v[i]});if(tot>0){var worst=0,wd=0;P.forEach(function(p,j){var d=bt[j]/tot*100-p;if(Math.abs(d)>Math.abs(wd)){wd=d;worst=j}});h+=card('Your portfolio',Math.abs(wd)>5?N[worst]+' is '+Math.abs(wd).toFixed(0)+' points '+(wd>0?'above':'below')+' your target. See Portfolio for how to rebalance.':'Your mix is within 5 points of your target. Nothing to rebalance.')}}
var al=S.AL.filter(function(x){return !x.done}).length;if(al)h+=card('Price alerts','You have '+al+' active alert'+(al>1?'s':'')+'.');
$('is').innerHTML=h||card('No data yet','Prices are not available right now. Try again in a minute.');
var all2=all(),cs=$('ia').value;if($('ia').options.length!=all2.length){$('ia').innerHTML=all2.map(function(x){return '<option value="'+x.s+'">'+esc(x.name)+'</option>'}).join('');if(cs)$('ia').value=cs}}};
async function an(){var s=$('ia').value;if(!s)return;$('io').textContent='Checking...';try{var d=HC[s]||(HC[s]=await api('/api/hist?s='+encodeURIComponent(s),'GET')),p=d.slice(-90),y=d.slice(-180).map(function(a){return a[1]}),q=p.map(function(a){return a[1]});if(q.length<20)throw new Error('short');
var ret=(q[q.length-1]/q[0]-1)*100,hi=Math.max.apply(null,y),fh=(q[q.length-1]/hi-1)*100,rs=[];for(var i=1;i<q.length;i++)rs.push(q[i]/q[i-1]-1);var m=rs.reduce(function(a,b){return a+b},0)/rs.length,sd=Math.sqrt(rs.reduce(function(a,b){return a+(b-m)*(b-m)},0)/rs.length),vol=sd*Math.sqrt(252)*100,x=find(s);
$('io').innerHTML='<b>'+esc(x?x.name:s)+'</b><br>3 months: '+sgn(ret)+'<br>From its 6-month high: '+fh.toFixed(1)+'%<br>Swings: '+(vol<15?'calm':vol<30?'moderate':'volatile')+' (about '+vol.toFixed(0)+'% a year)<br><span class="mu">Past moves do not predict future prices.</span>'}catch(e){$('io').textContent='History is not available for this price right now.'}}
var PG={'/':home,'/world':lp('world','World indices','Major stock indices from every region.'),'/stocks':lp('stocks','Stocks','Big US companies.'),'/forex':fxp,'/commodities':lp('commodities','Commodities','Metals, energy and more.'),'/crypto':lp('crypto','Crypto','Top coins by size. Information only: VANA does not trade crypto.'),'/watchlist':wl,'/planner':pln,'/portfolio':pf,'/insights':ins,'/news':nws,'/nse':nse,'/account':acc};
var CUR=PG[PATH]||home;
function U(){CUR.u()}
function R(){$('cur').value=S.cur;authUI();CUR.b();CUR.u()}
function tick(){var t=KEY.map(find).filter(Boolean).map(function(x){return '<span class="ti"><b>'+esc(x.name)+'</b> '+fmt(x.price)+' '+pill(x.changePct)+'</span>'});if(D.fx.rates&&D.fx.rates.KES)t.push('<span class="ti"><b>USD/KES</b> '+fmt(D.fx.rates.KES)+'</span>');var s=t.join('');$('tkr').innerHTML=s?'<div class="mq">'+s+s+'</div>':''}
async function mk(){try{var r=await fetch('/api/all');var j=await r.json();D=Object.assign(D,j);if(D.fx.rates&&D.fx.rates.KES)FX=D.fx.rates.KES;loaded=true;tick();checkAL();U()}catch(e){loaded=true;U()}}
$('nav').innerHTML=NAV.map(function(n){return '<a href="'+n[0]+'"'+(n[0]==PATH?' class="on"':'')+'>'+n[1]+'</a>'}).join('');
R();mk();setInterval(mk,60000);
if(typeof navigator!='undefined'&&navigator.serviceWorker)navigator.serviceWorker.register('/sw.js').catch(function(){});
api('/api/me','GET').then(function(j){ME=j.email;if(j.state)S=Object.assign(S,j.state);R()}).catch(function(){});
</script></body></html>`;

const crypto = require('crypto'), fs = require('fs'), { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);
// Accounts live in a JSON file in the folder you run from. On free hosts the disk can reset: use a persistent disk (set DATA_FILE) before real users.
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
const SYM = /^[\^a-z0-9.\-]{1,20}$/i;
function clean(s) {
  s = s && typeof s === 'object' ? s : {};
  const arr = a => Array.isArray(a) ? a : [];
  return {
    cur: s.cur === 'USD' ? 'USD' : 'KSh', i: num(s.i, 0, 1e12, 0), m: num(s.m, 0, 1e12, 5000), y: num(s.y, 0, 60, 10), fee: num(s.fee, 0, 20, 1),
    r: ['cons', 'bal', 'gro'].includes(s.r) ? s.r : 'bal',
    H: arr(s.H).slice(0, 100).map(h => ({ n: String(h.n || '').slice(0, 60), b: Math.round(num(h.b, 0, 3, 0)), a: SYM.test(h.a || '') ? h.a : '', q: num(h.q, 0, 1e12, 0), e: num(h.e, 0, 1e12, 0), fx: num(h.fx, 0, 1e6, 0), u: h.u ? 1 : 0 })),
    W: arr(s.W).filter(x => typeof x === 'string' && SYM.test(x)).slice(0, 60),
    N: arr(s.N).slice(0, 60).map(n => ({ t: String(n.t || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10), n: String(n.n || '').slice(0, 40), p: num(n.p, 0, 1e9, 0), pv: num(n.pv, 0, 1e9, 0), d: String(n.d || '').slice(0, 10) })).filter(n => n.t),
    AL: arr(s.AL).slice(0, 30).filter(a => a && SYM.test(a.s || '')).map(a => ({ s: a.s, d: a.d === 'below' ? 'below' : 'above', p: num(a.p, 0, 1e12, 0), done: !!a.done })),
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
    if (u === '/api/all') { try { return send(res, 200, await markets()); } catch (e) { return send(res, 502, {}); } }
    if (u === '/api/hist') { const q = new URL(req.url, 'http://x').searchParams.get('s') || ''; if (!SYM.test(q)) return send(res, 400, { error: 'Bad symbol' }); try { return send(res, 200, await hist(q)); } catch (e) { return send(res, 502, []); } }
    if (u === '/api/news') { try { return send(res, 200, await news()); } catch (e) { return send(res, 502, []); } }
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
    if (u === '/health') return send(res, 200, { ok: true });
    if (u === '/manifest.webmanifest') { res.writeHead(200, { 'Content-Type': 'application/manifest+json' }); return res.end(MANIFEST); }
    if (u === '/sw.js') { res.writeHead(200, { 'Content-Type': 'text/javascript', 'Service-Worker-Allowed': '/' }); return res.end(SW); }
    const im = u.match(/^\/icon-(192|512)\.png$/);
    if (im) { res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' }); return res.end(icon(+im[1])); }
    res.writeHead(200, Object.assign({ 'Content-Type': 'text/html; charset=utf-8' }, SEC)); res.end(PAGE);
  } catch (e) { send(res, 400, { error: 'Bad request' }); }
}).listen(PORT, () => console.log('VANA World running on http://localhost:' + PORT));
