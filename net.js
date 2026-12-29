// Liaison directe entre téléphones (PeerJS / WebRTC) : l'hôte reçoit et relaie, les autres se connectent à lui avec le code.
(()=>{if(!window.Peer)return;
const PFX='dutch-fr-v1-',store=new Map,mine=new Map,subs=new Map,conns=new Map;let peer=null,code='',hosting=false,up=null,timer=0,seen=0,want=false;
const fail=code=>Object.assign(new Error(code),{code}),of=(m,k,f)=>{if(!m.has(k))m.set(k,f());return m.get(k)};
const R=r=>of(store,r,()=>new Map),fire=r=>{for(const f of [...(subs.get(r)||[])])queueMicrotask(()=>f({peers:peers(r)}))};
const peers=r=>[...R(r)].map(([id,x])=>({peer:id,by:null,isMe:id===peer?.id,sameTab:id===peer?.id,kind:'viewer',guest:false,presence:x.p,updatedAt:x.at}));
const put=(r,id,p)=>{R(r).set(id,{p,at:Date.now()});fire(r)},drop=id=>{for(const[r,m]of store)if(m.delete(id))fire(r)};
const tx=(c,m)=>{try{c&&c.open&&c.send(m)}catch{}},cast=(m,but)=>{for(const[id,c]of conns)if(id!==but)tx(c,m)};
// Un invité n'écrit que dans cette table et ne peut jamais se faire passer pour l'hôte.
const guest=m=>(m.r==='t-'+code||/^\.[1-3]$/.test(m.r.slice(8))&&m.r.startsWith('t-'+code))&&m.p.role!=='h';
const valid=m=>m&&typeof m==='object'&&(m.t!=='p'||typeof m.r==='string'&&/^t-[a-z0-9.]{1,20}$/.test(m.r)&&m.p&&typeof m.p==='object'&&JSON.stringify(m.p).length<8192);
function start(id){return new Promise((ok,no)=>{const p=id?new Peer(id,window.PEER_OPTS||{}):new Peer(window.PEER_OPTS||{});let done=0;const t=setTimeout(()=>{if(!done){done=1;p.destroy();no(fail('offline'))}},15e3);
 p.on('open',()=>{if(!done){done=1;clearTimeout(t);peer=p;ok(p)}});
 p.on('error',e=>{if(!done){done=1;clearTimeout(t);p.destroy();no(fail(e.type))}else if(e.type==='peer-unavailable')p.emit('nohost')});
 p.on('disconnected',()=>setTimeout(()=>{if(!p.destroyed&&p.disconnected)try{p.reconnect()}catch{}},2000))})}
function accept(c){const id=c.peer;c.last=Date.now();c.on('open',()=>{if(conns.size>=12&&!conns.has(id))return c.close();conns.get(id)?.close();conns.set(id,c);for(const[r,m]of store)for(const[i,x]of m)tx(c,{t:'p',r,id:i,p:x.p})});
 c.on('data',m=>{c.last=Date.now();if(!valid(m))return;if(m.t==='p'&&conns.get(id)===c&&guest(m)){put(m.r,id,m.p);cast({t:'p',r:m.r,id,p:m.p},id)}});
 c.on('close',()=>lost(id,c));c.on('error',()=>lost(id,c))}
function lost(id,c){if(conns.get(id)!==c)return;conns.delete(id);drop(id);cast({t:'bye',id})}
function dial(){return new Promise((ok,no)=>{const c=peer.connect(PFX+code,{reliable:true,serialization:'json'});let done=0;const end=(f,x)=>{if(!done){done=1;clearTimeout(t);peer?.off('nohost',nh);f(x)}},nh=()=>end(no,fail('no_table')),t=setTimeout(()=>{c.close();end(no,fail('offline'))},14e3);peer.on('nohost',nh);
 c.on('open',()=>{up=c;seen=Date.now();for(const[r,p]of mine)tx(c,{t:'p',r,p});end(ok)});
 c.on('data',m=>{seen=Date.now();if(up!==c||!valid(m))return;if(m.t==='p'&&typeof m.id==='string'&&m.id!==peer.id)put(m.r,m.id,m.p);else if(m.t==='bye'&&typeof m.id==='string')drop(m.id)});
 c.on('close',()=>{if(up===c){up=null;for(const id of new Set([...store.values()].flatMap(m=>[...m.keys()])))if(id!==peer?.id)drop(id)}})})}
let dialing=false;function beat(){clearInterval(timer);timer=setInterval(async()=>{const now=Date.now();
 if(hosting){for(const[id,c]of conns){tx(c,{t:'ping'});if(now-c.last>12e3){c.close();lost(id,c)}}return}
 if(up){tx(up,{t:'ping'});if(now-seen>12e3)up.close()}
 if(!up&&want&&!dialing){dialing=true;try{if(peer.destroyed)await start();await dial()}catch{}dialing=false}},3000)}
function stop(){clearInterval(timer);want=false;hosting=false;up=null;conns.clear();peer?.destroy();peer=null;store.clear();mine.clear();subs.clear()}
const mk=r=>({name:r,peers:()=>peers(r),onPeers(f){of(subs,r,()=>new Set).add(f);fire(r);return()=>subs.get(r)?.delete(f)},
 async presence(x){const n={...mine.get(r),...x};for(const k in n)if(n[k]===null)delete n[k];mine.set(r,n);put(r,peer.id,n);const m={t:'p',r,id:peer.id,p:n};hosting?cast(m):tx(up,m)},
 async leave(){if(r==='t-'+code)stop()}});
const room={codes:true,peers:()=>[],onPeers(f){queueMicrotask(()=>f({peers:[]}));return()=>{}},async presence(){},
 async open(c){stop();code=c;for(let i=0;;i++)try{await start(PFX+c);break}catch(e){if(e.code!=='unavailable-id'||i>24)throw e;await new Promise(f=>setTimeout(f,3000))}hosting=true;peer.on('connection',accept);beat()},
 async join(r){if(!hosting&&r==='t-'+r.slice(2)&&!r.includes('.')){stop();code=r.slice(2);try{await start();await dial()}catch(e){stop();throw e}want=true;beat()}const m=mk(r);await m.presence({});return m},
 async share(c){const url=location.origin+location.pathname+'#'+c,text=`Viens jouer au Dutch avec moi ! Code de la table : ${c}`;
 if(navigator.share)try{await navigator.share({title:'Dutch',text,url});return ''}catch(e){if(e.name==='AbortError')return ''}
 try{await navigator.clipboard.writeText(text+' '+url);return 'Invitation copiée.'}catch{return 'Lien : '+url}}};
window.claude={use:async n=>n==='room'?room:null}})();
