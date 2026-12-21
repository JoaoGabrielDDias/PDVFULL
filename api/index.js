import {MongoClient} from 'mongodb';
import {createHmac,timingSafeEqual,randomUUID,createHash} from 'node:crypto';
import {fromWeeks,view,periodHistory,updateLedger,activeCycle,fundHistory,localDay,pendingReceipts,receiptStatuses,searchLedger} from '../lib/ledger.js';
import {validateDraft} from '../lib/drafts.js';
let conn;const memory=new Map(),attempts=new Map(),draftMemory=new Map();
const demo=()=>process.env.APP_DEMO==='1'&&!process.env.VERCEL&&process.env.NODE_ENV!=='production';
async function db(){if(!conn)conn=new MongoClient(process.env.MONGODB_URI).connect().catch(e=>{conn=null;throw e});return (await conn).db(process.env.MONGODB_DB||'fundo_troco_360')}
const safe=(a,b)=>{const x=createHash('sha256').update(String(a)).digest(),y=createHash('sha256').update(String(b)).digest();return timingSafeEqual(x,y)};
const store=()=>{const s=process.env.STORE_CODE||'0254';if(!/^[A-Za-z0-9]{1,16}$/.test(s))throw fail('STORE_CODE inválido.',503);return s};
const secret=()=>process.env.SESSION_SECRET|| (demo()?'local-demo-only-secret-not-for-production':'');
const username=()=>process.env.APP_USER||(demo()?'demo':'');
const password=()=>process.env.APP_PASSWORD||(demo()?'demo123':'');
const sign=s=>createHmac('sha256',secret()).update(s).digest('base64url');
function session(req){const cookie=(req.headers.cookie||'').match(/(?:^|;\s*)ft360=([^;]+)/)?.[1];if(!cookie)return null;const [payload,sig]=cookie.split('.');if(!payload||!sig||!safe(sign(payload),sig))return null;try{const p=JSON.parse(Buffer.from(payload,'base64url').toString());return p.exp>Date.now()&&p.user===username()?p.user:null}catch{return null}}
const cookie=(value,age)=>`ft360=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${process.env.VERCEL?'; Secure':''}`;
const fail=(msg,status=400)=>Object.assign(Error(msg),{status});
const str=(x,max=120)=>String(x??'').trim().slice(0,max);
async function ledger(){
 const id=store();if(demo()){if(!memory.has(id))memory.set(id,fromWeeks(id,[]));return structuredClone(memory.get(id))}
 const database=await db(),c=database.collection('movement_ledger_v2');
 const existing=await c.findOne({_id:id});if(existing)return existing;
 const weeks=await database.collection('weeks').find({_id:{$regex:'^'+id+':'}}).toArray();
 const initial=fromWeeks(id,weeks);
 try{await c.insertOne(initial);return initial}catch(e){if(e.code===11000)return await c.findOne({_id:id});throw e}
}
async function persist(l,version){
 if(demo()){if(memory.get(l._id)?.version!==version)throw fail('Dados desatualizados.',409);memory.set(l._id,structuredClone(l));return}
 if(Buffer.byteLength(JSON.stringify(l))>13*1024*1024)throw fail('Limite de armazenamento do movimento atingido. Solicite arquivamento.',409);
 const result=await (await db()).collection('movement_ledger_v2').replaceOne({_id:l._id,version},l);
 if(!result.matchedCount)throw fail('Registro atualizado em outro dispositivo. Atualize a página.',409);
}
async function loginLimit(req){const ip=String(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'local').split(',')[0].trim();const key=createHash('sha256').update(ip+':'+Math.floor(Date.now()/900000)).digest('hex');if(demo()){let n=(attempts.get(key)||0)+1;attempts.set(key,n);return n}const c=(await db()).collection('login_attempts');await c.createIndex({expires:1},{expireAfterSeconds:0});const r=await c.findOneAndUpdate({_id:key},{$inc:{n:1},$setOnInsert:{expires:new Date(Date.now()+1800000)}},{upsert:true,returnDocument:'after'});return r.n}
export default async function handler(req,res){
res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
const send=(status,data)=>res.status(status).json(data);
try{
if(!demo()&&(!process.env.MONGODB_URI||!username()||password().length<12||secret().length<32))throw fail('Configure MongoDB, APP_USER, APP_PASSWORD (12+) e SESSION_SECRET (32+).',503);
const url=new URL(req.url,'http://local');const action=url.searchParams.get('action')||'state';let b=req.body||{};if(typeof b==='string')b=JSON.parse(b);
if(req.method==='POST'){const origin=req.headers.origin;if(origin&&new URL(origin).host!==req.headers.host)throw fail('Origem não autorizada.',403);if(!String(req.headers['content-type']||'').includes('application/json'))throw fail('Formato inválido.',415)}
if(action==='login'&&req.method==='POST'){if(await loginLimit(req)>10)throw fail('Muitas tentativas. Aguarde 15 minutos.',429);if(!safe(b.user,username())||!safe(b.password,password()))throw fail('Usuário ou senha inválidos.',401);const p=Buffer.from(JSON.stringify({user:username(),exp:Date.now()+28800000})).toString('base64url');res.setHeader('Set-Cookie',cookie(p+'.'+sign(p),28800));return send(200,{user:username(),store:store(),demo:demo()})}
const user=session(req);if(!user)throw fail('Sessão necessária.',401);
if(action==='logout'&&req.method==='POST'){res.setHeader('Set-Cookie',cookie('',0));return send(200,{ok:true})}
if(action==='me'&&req.method==='GET')return send(200,{user,store:store(),demo:demo()});
if(action==='image'&&req.method==='GET'){
 if(demo())return send(200,{image:null});
 const l=await ledger(),r=l.records.find(r=>r.id===url.searchParams.get('id'));
 if(!r?.legacyWeek||!r.hasImage)return send(200,{image:null});
 const w=await (await db()).collection('weeks').findOne({_id:store()+':'+r.legacyWeek});
 return send(200,{image:w?.records.find(x=>x.id===r.id)?.image||null});
}
if(action==='draft_get'||action==='draft_save'){
 const kind=String(req.method==='GET'?url.searchParams.get('kind'):b.kind);
 if(!['total','fund'].includes(kind))throw fail('Tipo de rascunho inválido.');
 const id=store()+':'+createHash('sha256').update(user).digest('hex')+':'+kind;
 const c=demo()?null:(await db()).collection('cash_drafts_v1');
 const existing=demo()?draftMemory.get(id):await c.findOne({_id:id});
 if(action==='draft_get'&&req.method==='GET')return send(200,{draft:existing?{...existing,_id:undefined}:null});
 if(action!=='draft_save'||req.method!=='POST')throw fail('Método inválido.',405);
 if((existing?.revision||null)!==(b.expectedRevision||null))throw fail('O rascunho foi alterado em outro dispositivo. Consulte novamente.',409);
 const doc={_id:id,...validateDraft(await ledger(),b,user),revision:randomUUID()};
 if(demo()){if((draftMemory.get(id)?.revision||null)!==(existing?.revision||null))throw fail('O rascunho mudou em outro dispositivo.',409);draftMemory.set(id,doc);}
 else if(existing){const result=await c.replaceOne({_id:id,revision:existing.revision},doc);if(!result.matchedCount)throw fail('O rascunho mudou em outro dispositivo.',409);}
 else{try{await c.insertOne(doc)}catch(e){if(e.code===11000)throw fail('Outro dispositivo salvou um rascunho. Consulte novamente.',409);throw e}}
 return send(200,{draft:{...doc,_id:undefined}});
}
const l=await ledger();
if(action==='search'&&req.method==='GET')return send(200,searchLedger(l,url.searchParams.get('q')));
if(action==='receipt_pending'&&req.method==='GET')return send(200,{pending:pendingReceipts(l),statuses:receiptStatuses(l)});
if(action==='receipt_confirm'&&req.method==='POST'){
 const start=String(b.start||''),end=String(b.end||''),old=l.version;
 // Valida o período exibido antes da gravação, sem criar períodos.
 view(l,start,end);
 updateLedger(l,String(b.targetStart||''),String(b.targetEnd||''),'dispatch_confirm',{version:b.version,dispatchKey:b.dispatchKey},user);
 if(l.version!==old)await persist(l,old);
 return send(200,view(l,start,end,{automatic:b.automatic===true}));
}
if(action==='backup'&&req.method==='GET')return send(200,{format:'ft360-ledger-v2',exportedAt:new Date().toISOString(),store:store(),ledger:l});
if(action==='history'&&req.method==='GET')return send(200,periodHistory(l));
if(action==='fund_history'&&req.method==='GET')return send(200,fundHistory(l));
if(action==='active'&&req.method==='GET'){const c=activeCycle(l);return send(200,view(l,c.start,c.end,{automatic:true}));}
const start=String(url.searchParams.get('start')||b.start||''),end=String(url.searchParams.get('end')||b.end||'');
if(!start||!end)throw fail('Atualize o aplicativo para utilizar períodos personalizados.',409);
if(action==='state'&&req.method==='GET')return send(200,view(l,start,end));
if(req.method!=='POST')throw fail('Método inválido.',405);
if(b.automatic===true&&!['fund','fund_count','dispatch','dispatch_void','reopen'].includes(action)){
 const c=activeCycle(l);if(c.start!==start||c.end!==end)throw fail('O ciclo atual mudou. Atualize o período antes de registrar.',409);
 if(c.waiting)throw fail('O próximo ciclo começa em '+c.start+'.',409);
}
if(action==='close'&&end>localDay())throw fail('Não é possível encerrar datas futuras.');
const old=l.version;
updateLedger(l,start,end,action,b,user);
if(l.version!==old)await persist(l,old);
return send(200,view(l,start,end,{automatic:b.automatic===true}));
}catch(e){if(!e.status)console.error(e.message);return send(e.status||400,{error:e.status?e.message:(e.name==='MongoServerError'||e.name==='MongoServerSelectionError'?'Banco de dados indisponível.':e.message?.includes('Quantidades')?e.message:'Não foi possível processar a solicitação.')})}}
