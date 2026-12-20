import {MongoClient} from 'mongodb';
import {createHmac,timingSafeEqual,randomUUID,createHash} from 'node:crypto';
import {weekOf,validDate,totals,countTotal,normalizePDV,samePDV} from '../lib/core.js';
let conn;const memory=new Map(),attempts=new Map();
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
const fresh=w=>({_id:store()+':'+w,week:w,version:0,mode:'daily',records:[],counts:null,adjustment:0,adjustReason:'',closed:false,audit:[]});
async function read(w){return demo()?structuredClone(memory.get(w)||fresh(w)):await (await db()).collection('weeks').findOne({_id:store()+':'+w})||fresh(w)}
async function save(w,old){if(demo()){const now=memory.get(w.week);if((now?.version||0)!==old)throw fail('Registro atualizado em outro dispositivo. Recarregue.',409);memory.set(w.week,structuredClone(w));return}const c=(await db()).collection('weeks');try{const r=await c.replaceOne({_id:w._id,version:old},w,{upsert:old===0});if(!r.matchedCount&&!r.upsertedCount)throw fail('Registro alterado em outro dispositivo.',409)}catch(e){if(e.code===11000)throw fail('Registro alterado em outro dispositivo.',409);throw e}}
function clean(w){return {...w,records:w.records.map(({image,...r})=>({...r,hasImage:!!image}))}}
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
if(action==='history'&&req.method==='GET'){let all=demo()?[...memory.values()]:await (await db()).collection('weeks').find({_id:{$regex:'^'+store().replace(/[^a-z0-9]/gi,'')+':'}}).sort({week:-1}).limit(104).project({'records.image':0}).toArray();return send(200,all.sort((a,b)=>b.week.localeCompare(a.week)).map(w=>({week:w.week,mode:w.mode,expected:totals(w.records,w.mode)+w.adjustment,physical:w.counts?countTotal(w.counts):null,closed:w.closed,records:w.records.filter(r=>!r.voided).length})))}
const week=String(url.searchParams.get('week')||b.week||'');if(!validDate(week)||weekOf(week)!==week)throw fail('Semana deve começar na segunda-feira.');
const w=await read(week);
if(action==='state'&&req.method==='GET')return send(200,clean(w));
if(action==='image'&&req.method==='GET'){const image=w.records.find(r=>r.id===url.searchParams.get('id'))?.image;return send(200,{image:image||null})}
if(req.method!=='POST')throw fail('Método inválido.',405);
if(b.version!==w.version)throw fail('Dados desatualizados. Recarregue.',409);
if(w.closed&&action!=='reopen')throw fail('Semana fechada. Reabra com justificativa.',409);
let detail='';
switch(action){
case 'record':{
if(w.records.length>=70)throw fail('Limite de 70 registros por semana.');
const date=str(b.date,10),time=str(b.time,5),pdv=str(b.pdv,12),amount=b.amount;
if(!validDate(date)||weekOf(date)!==week||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!normalizePDV(pdv)||!Number.isSafeInteger(amount)||amount<0||amount>1e10)throw fail('Preencha PDV numérico, valor, data e horário válidos.');
const image=str(b.image,180000);if(b.image&&(String(b.image).length>180000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(image)))throw fail('Imagem inválida ou grande demais.');
const hash=image?createHash('sha256').update(image).digest('hex'):'';
const active=w.records.filter(r=>!r.voided);
if(active.some(r=>hash&&r.hash===hash))throw fail('Esta mesma foto já está registrada.',409);
if(active.some(r=>r.date===date&&r.time===time&&samePDV(r.pdv,pdv)))throw fail('Já existe um fechamento deste PDV na mesma data e horário. Confira o registro existente.',409);
const repeated=active.some(r=>r.date===date&&samePDV(r.pdv,pdv)&&r.amount===amount);
if(repeated&&b.allowRepeat!==true)throw fail('Já existe o mesmo valor neste PDV hoje. Confirme se é um novo fechamento.',409);
w.records.push({id:randomUUID(),date,time,pdv,amount,image,hash,source:b.source==='ocr'?'OCR validado':'Manual',label:str(b.label,40),by:user,createdAt:new Date().toISOString()});
detail='PDV '+pdv+' / '+amount+' centavos'+(repeated?' / repetição confirmada':'');w.counts=null;break}
case 'void':{const reason=str(b.reason,300),r=w.records.find(r=>r.id===b.id&&!r.voided);if(!r||!reason)throw fail('Registro e justificativa obrigatórios.');r.voided=true;r.voidReason=reason;detail='PDV '+r.pdv+' / '+r.date+' '+r.time+': '+reason;w.counts=null;break}
case 'settings':{if(!['daily','progressive'].includes(b.mode)||!Number.isSafeInteger(b.adjustment)||Math.abs(b.adjustment)>1e10||(b.adjustment!==0&&!str(b.reason,300)))throw fail('Configuração inválida. Justifique ajustes.');if(b.mode==='progressive'){const seen=new Set();for(const r of w.records.filter(r=>!r.voided)){const k=(normalizePDV(r.pdv)||r.pdv)+r.date+r.time;if(seen.has(k))throw fail('Horários iguais no mesmo PDV. Corrija antes de mudar.');seen.add(k)}}detail=w.mode+' → '+b.mode+'; ajuste '+w.adjustment+' → '+b.adjustment+'; '+str(b.reason,300);w.mode=b.mode;w.adjustment=b.adjustment;w.adjustReason=str(b.reason,300);w.counts=null;break}
case 'count':{if(!w.records.some(r=>!r.voided))throw fail('Registre um fechamento X antes.');const n=countTotal(b.counts),expected=totals(w.records,w.mode)+w.adjustment;if(expected<0)throw fail('Saldo esperado negativo; revise ajustes.');const reason=str(b.reason,300);if(n!==expected&&!reason)throw fail('Justifique a divergência.');w.counts=b.counts;w.countReason=reason;w.countBy=user;w.countAt=new Date().toISOString();detail='Físico '+n+'; esperado '+expected+'; '+reason+'; quantidades '+b.counts.join(',');break}
case 'close':{if(!w.counts)throw fail('Salve uma conferência antes de fechar.');w.closed=true;w.closedAt=new Date().toISOString();detail='Semana encerrada';break}
case 'reopen':{if(!w.closed||!str(b.reason,300))throw fail('Justificativa obrigatória.');w.closed=false;detail=str(b.reason,300);break}
default:throw fail('Ação inválida.',404)
}
if(w.audit.length>=1000)throw fail('Limite de auditoria desta semana atingido.');
w.audit.push({at:new Date().toISOString(),by:user,action,detail});const old=w.version++;await save(w,old);return send(200,clean(w));
}catch(e){if(!e.status)console.error(e.message);return send(e.status||400,{error:e.status?e.message:(e.name==='MongoServerError'||e.name==='MongoServerSelectionError'?'Banco de dados indisponível.':e.message?.includes('Quantidades')?e.message:'Não foi possível processar a solicitação.')})}}
