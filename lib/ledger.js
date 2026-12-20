import {randomUUID} from 'node:crypto';
import {validDate,addDays,totals,countTotal,normalizePDV,samePDV} from './core.js';
const err=(message,status=400)=>Object.assign(Error(message),{status});
const str=(x,n=300)=>String(x??'').trim().slice(0,n);
export const DEFAULT_FUND=48000;
const moneyValid=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e10;
export function periodValid(start,end){return validDate(start)&&validDate(end)&&end>=start&&end<=addDays(start,365)}
const key=(s,e)=>s+'_'+e;
const inRange=(d,s,e)=>d>=s&&d<=e;
const overlap=(a,b)=>a.start<=b.end&&b.start<=a.end;
const periodDefault=(start,end)=>({start,end,mode:'daily',adjustment:0,adjustReason:'',counts:null,closed:false});
export function fromWeeks(store,weeks){
 const l={_id:store,version:0,fund:DEFAULT_FUND,records:[],periods:{},audit:[]};
 for(const w of weeks){
  const start=w.week,end=addDays(start,6);
  if(!periodValid(start,end))continue;
  const p={...periodDefault(start,end),mode:w.mode||'daily',adjustment:w.adjustment||0,adjustReason:w.adjustReason||'',closed:!!w.closed,closedAt:w.closedAt,counts:w.closed?w.counts:null,countReason:w.countReason,countBy:w.countBy,countAt:w.countAt};
  if(p.closed)p.closedFund=0; // fechamentos anteriores não incluíam o novo fundo
  l.periods[key(start,end)]=p;
  for(const {image,hash,...r} of w.records||[])l.records.push({...r,legacyWeek:start,hasImage:!!image});
  for(const a of w.audit||[])l.audit.push({...a,start,end});
 }
 return l;
}
function selected(l,start,end){if(!periodValid(start,end))throw err('Selecione datas válidas (até 366 dias).');return l.periods[key(start,end)]||periodDefault(start,end)}
function recordsFor(l,p){return l.records.filter(r=>inRange(r.date,p.start,p.end))}
function currentFund(l,p){return p.closed?p.closedFund??0:l.fund}
export function view(l,start,end){
 const p=selected(l,start,end),records=recordsFor(l,p).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
 const fund=currentFund(l,p),movement=totals(records,p.mode),expected=movement+fund+p.adjustment;
 const locked=l.periods?Object.values(l.periods).filter(q=>q.closed&&overlap(q,p)).map(q=>({start:q.start,end:q.end})): [];
 return {...p,version:l.version,fund,storeFund:l.fund,movement,expected,records:records.map(r=>({...r,locked:locked.some(q=>inRange(r.date,q.start,q.end))})),audit:l.audit.filter(a=>a.action==='fund'||(a.date?inRange(a.date,start,end):a.start&&overlap(a,p))).slice(-500),locked};
}
export function periodHistory(l){
 return Object.values(l.periods).sort((a,b)=>b.start.localeCompare(a.start)||b.end.localeCompare(a.end)).slice(0,150).map(p=>{const rs=recordsFor(l,p);return {start:p.start,end:p.end,mode:p.mode,movement:totals(rs,p.mode),fund:currentFund(l,p),expected:totals(rs,p.mode)+currentFund(l,p)+p.adjustment,physical:p.counts?countTotal(p.counts):null,closed:p.closed,records:rs.filter(r=>!r.voided).length}})
}
export function updateLedger(l,start,end,action,b,user,now=new Date().toISOString()){
 if(b.version!==l.version)throw err('Dados desatualizados. Atualize a página e tente novamente.',409);
 const p=selected(l,start,end);
 if(p.closed&&!['reopen','fund'].includes(action))throw err('Período encerrado. Reabra com justificativa.',409);
 const lockDate=d=>{if(Object.values(l.periods).some(q=>q.closed&&inRange(d,q.start,q.end)))throw err('A data pertence a um período encerrado. Reabra-o antes de alterar.',409)};
 const invalidate=(...dates)=>{for(const q of Object.values(l.periods))if(!q.closed&&dates.some(d=>inRange(d,q.start,q.end)))q.counts=null};
 let detail='',date;
 if(action==='fund'){
  if(!moneyValid(b.fund))throw err('Valor do fundo inválido.');
  if(b.fund===l.fund)return l;
  detail='Fundo de caixa: '+l.fund+' → '+b.fund+' centavos';l.fund=b.fund;
  for(const q of Object.values(l.periods))if(!q.closed)q.counts=null;
 }else{
  l.periods[key(start,end)]=p;
  switch(action){
   case 'record':case 'edit':{
    const r=action==='edit'?l.records.find(r=>r.id===b.id&&!r.voided&&inRange(r.date,start,end)):null;
    if(action==='edit'&&!r)throw err('Registro não encontrado.',404);
    const pdv=str(b.pdv,12),amount=b.amount,time=str(b.time,5),day=str(b.date,10);
    if(!validDate(day)||!inRange(day,start,end)||!normalizePDV(pdv)||!moneyValid(amount)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw err('Preencha PDV, valor e data dentro do período.');
    lockDate(day);if(r)lockDate(r.date);
    const others=l.records.filter(q=>!q.voided&&q.id!==r?.id);
    if(others.some(q=>q.date===day&&q.time===time&&samePDV(q.pdv,pdv)))throw err('Já existe este PDV na mesma data e hora.',409);
    if(others.some(q=>q.date===day&&samePDV(q.pdv,pdv)&&q.amount===amount)&&b.allowRepeat!==true)throw err('Este PDV já tem o mesmo valor neste dia. Confirme a repetição.',409);
    date=day;
    if(r){const reason=str(b.reason);if(!reason)throw err('Informe o motivo da edição.');detail='PDV '+r.pdv+' / '+r.date+' '+r.time+' / '+r.amount+' → PDV '+pdv+' / '+day+' '+time+' / '+amount+' centavos; '+reason;invalidate(r.date,day);Object.assign(r,{pdv,amount,date:day,time,editedAt:now,editedBy:user})}
    else {if(l.records.length>=25000)throw err('Limite de registros atingido. Exporte e solicite arquivamento.');l.records.push({id:randomUUID(),pdv,amount,date:day,time,source:'Manual',by:user,createdAt:now});detail='PDV '+pdv+' / '+day+' / '+amount+' centavos';invalidate(day)}
    break;
   }
   case 'void':{const r=l.records.find(r=>r.id===b.id&&!r.voided&&inRange(r.date,start,end)),reason=str(b.reason);if(!r||!reason)throw err('Registro e motivo obrigatórios.');lockDate(r.date);date=r.date;r.voided=true;r.voidReason=reason;invalidate(date);detail='PDV '+r.pdv+' / '+r.amount+' centavos; '+reason;break}
   case 'settings':{if(!['daily','progressive'].includes(b.mode)||!Number.isSafeInteger(b.adjustment)||Math.abs(b.adjustment)>1e10||(b.adjustment!==0&&!str(b.reason)))throw err('Configuração inválida. Justifique o ajuste.');detail=p.mode+' → '+b.mode+'; ajuste '+p.adjustment+' → '+b.adjustment+'; '+str(b.reason);Object.assign(p,{mode:b.mode,adjustment:b.adjustment,adjustReason:str(b.reason),counts:null});break}
   case 'count':{const n=countTotal(b.counts),expected=totals(recordsFor(l,p),p.mode)+p.adjustment+l.fund,reason=str(b.reason);if(expected<0)throw err('Saldo negativo. Revise ajustes.');if(n!==expected&&!reason)throw err('Justifique a divergência.');Object.assign(p,{counts:b.counts,countReason:reason,countBy:user,countAt:now});detail='Físico '+n+'; esperado '+expected+'; '+reason;break}
   case 'close':{if(!p.counts)throw err('Salve uma conferência antes de encerrar.');if(Object.values(l.periods).some(q=>q!==p&&q.closed&&overlap(q,p)))throw err('Existe outro período encerrado com datas em comum. Reabra-o antes de encerrar este.',409);p.closed=true;p.closedAt=now;p.closedFund=l.fund;detail='Período encerrado; fundo '+l.fund+' centavos';break}
   case 'reopen':{if(!p.closed||!str(b.reason))throw err('Justificativa obrigatória.');p.closed=false;p.counts=null;delete p.closedFund;detail=str(b.reason);break}
   default:throw err('Ação inválida.',404)
  }
 }
 l.audit.push({at:now,by:user,action,detail,start,end,...(date?{date}:{})});l.version++;
 return l;
}
