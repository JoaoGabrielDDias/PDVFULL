import {randomUUID} from 'node:crypto';
import {validDate,addDays,totals,countTotal,normalizePDV,samePDV,rankPDVs,splitCash,DEN} from './core.js';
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
export const localDay=(now=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
function latestClosed(l){return Object.values(l.periods).filter(p=>p.closed).sort((a,b)=>b.end.localeCompare(a.end)||b.start.localeCompare(a.start))[0]||null}
export function activeCycle(l,today=localDay()){
 const last=latestClosed(l);
 const candidates=[...l.records.filter(r=>!r.voided&&r.date<=today).map(r=>r.date),...Object.values(l.periods).filter(p=>!p.closed&&p.start<=today).map(p=>p.start)].sort();
 const start=last?addDays(last.end,1):candidates[0]||today;
 return {start,end:today<start?start:today,waiting:today<start};
}
function selected(l,start,end,automatic=false){
 if(!periodValid(start,end))throw err('Selecione datas válidas (até 366 dias).');
 const exact=l.periods[key(start,end)];if(exact)return exact;
 const p=periodDefault(start,end);
 if(automatic){
  const earlier=Object.values(l.periods).filter(q=>!q.closed&&q.start===start&&q.end<end).sort((a,b)=>b.end.localeCompare(a.end))[0];
  if(earlier)Object.assign(p,{mode:earlier.mode,adjustment:earlier.adjustment,adjustReason:earlier.adjustReason});
 }
 return p;
}
function recordsFor(l,p){
 const closed=Object.values(l.periods).filter(q=>q.closed&&overlap(q,p));
 return l.records.filter(r=>inRange(r.date,p.start,p.end)&&(p.closed||!closed.some(q=>inRange(r.date,q.start,q.end))));
}
function movementCounts(p,l){
 if(!p.closed&&l&&Object.values(l.periods).some(q=>q.closed&&overlap(q,p)))return null;
 if(p.movementCounts)return p.movementCounts;
 if(p.closed&&p.counts&&p.fundCounts)return splitCash(p.counts,p.fundCounts,0,0).sendCounts;
 return null;
}
export function fundHistory(l){
 const entries=[...(l.fundEntries||[])].reverse();
 for(const p of Object.values(l.periods)){
  if(!p.fundCounts||!p.fundCountAt)continue;
  // Importa apenas conferências efetivamente registradas, sem reconstruir contagens inexistentes.
  const target=p.fundCountExpected??p.closedFund??null;
  entries.push({id:'legacy_'+key(p.start,p.end),at:p.fundCountAt,by:p.fundCountBy||'',target,counts:p.fundCounts,reason:p.fundCountReason||'',legacy:true});
 }
 return entries.sort((a,b)=>b.at.localeCompare(a.at)).map(f=>({...f,physical:countTotal(f.counts),diff:f.target===null?null:countTotal(f.counts)-f.target}));
}
function summary(l,p){
 const records=recordsFor(l,p),movement=totals(records,p.mode),expected=movement+p.adjustment,mc=movementCounts(p,l),physical=mc?countTotal(mc):null;
 return {start:p.start,end:p.end,mode:p.mode,movement,expected,movementPhysical:physical,movementDiff:physical===null?null:physical-expected,legacyPhysical:p.counts?countTotal(p.counts):null,dispatch:p.dispatch||null,closed:p.closed,records:records.filter(r=>!r.voided).length,closedAt:p.closedAt||null};
}
// Identidade por retirada: registros antigos usam a data original; novos recebem UUID.
export const dispatchKey=d=>d?.id||d?.at||'';
export function receiptStatuses(l){
 return Object.values(l.periods).filter(p=>p.closed&&p.dispatch&&!p.dispatch.voided).map(p=>({start:p.start,end:p.end,key:dispatchKey(p.dispatch),amount:p.dispatch.amount,at:p.dispatch.at,receiptConfirmedAt:p.dispatch.receiptConfirmedAt||null,receiptConfirmedBy:p.dispatch.receiptConfirmedBy||null})).sort((a,b)=>a.at.localeCompare(b.at));
}
export function pendingReceipts(l){return receiptStatuses(l).filter(r=>!r.receiptConfirmedAt)}
// Busca somente leitura, limitada à loja autenticada e a resultados resumidos.
export function searchLedger(l,query,today=localDay()){
 const q=String(query||'').trim().toLowerCase().slice(0,40),m=q.match(/^(?:pdv\s*)?(\d{1,12})$/),br=q.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
 const date=br?br[3]+'-'+br[2]+'-'+br[1]:q,day=validDate(date)?date:null;
 if(!m&&!day)return {records:[],periods:[],truncated:false};
 const closed=Object.values(l.periods).filter(p=>p.closed).sort((a,b)=>b.end.localeCompare(a.end)),cycle=activeCycle(l,today);
 const matches=l.records.filter(r=>day?r.date===day:String(r.pdv).includes(m[1])||samePDV(r.pdv,m[1])).sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
 const records=matches.slice(0,30).map(r=>{
  const range=closed.find(p=>inRange(r.date,p.start,p.end))||(!cycle.waiting&&inRange(r.date,cycle.start,cycle.end)&&periodValid(cycle.start,cycle.end)?cycle:{start:r.date,end:r.date});
  return {pdv:r.pdv,date:r.date,time:r.time,amount:r.amount,voided:!!r.voided,start:range.start,end:range.end};
 });
 const periods=day?closed.filter(p=>inRange(day,p.start,p.end)).slice(0,10).map(p=>({start:p.start,end:p.end,closed:true})):[];

 return {records,periods,truncated:matches.length>30};
}
export function view(l,start,end,{automatic=false,today=localDay()}={}){
 const p=selected(l,start,end,automatic),records=recordsFor(l,p).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
 const movement=totals(records,p.mode),movementExpected=movement+p.adjustment,mc=movementCounts(p,l);
 const movementPhysical=mc?countTotal(mc):null,history=fundHistory(l),latest=history[0]||null,fund=l.fund,fundPhysical=latest?.physical??null;
 const locked=Object.values(l.periods).filter(q=>q.closed&&overlap(q,p)).map(q=>({start:q.start,end:q.end}));
 const last=latestClosed(l),cycle=activeCycle(l,today),closedRanges=Object.values(l.periods).filter(q=>q.closed);
 const earlier=l.records.filter(r=>!r.voided&&r.date<cycle.start&&!closedRanges.some(q=>inRange(r.date,q.start,q.end))).sort((a,b)=>a.date.localeCompare(b.date));
 const earlierOpen=earlier.length?{count:earlier.length,start:earlier[0].date,end:earlier.at(-1).date}:null;
 return {...p,pendingReceipts:pendingReceipts(l),version:l.version,automatic,cycle,earlierOpen,lastMovement:last?summary(l,last):null,fund,storeFund:l.fund,movement,expected:movementExpected,movementExpected,movementCounts:mc,movementPhysical,fundPhysical,
 fundCounts:latest?.counts??null,fundCountAt:latest?.at??null,fundCountBy:latest?.by??'',fundCountReason:latest?.reason??'',fundCountExpected:latest?.target??null,
 movementDiff:movementPhysical===null?null:movementPhysical-movementExpected,fundDiff:fundPhysical===null?null:fundPhysical-fund,
 legacyCount:!!p.counts,legacyPhysical:p.counts?countTotal(p.counts):null,fundLocked:false,overlapClosed:!p.closed&&locked.length>0,
 ranking:rankPDVs(records,p.mode),records:records.map(r=>({...r,locked:locked.some(q=>inRange(r.date,q.start,q.end))})),audit:l.audit.filter(a=>['fund','fund_count'].includes(a.action)||(a.date?inRange(a.date,start,end):a.start&&overlap(a,p))).slice(-500),locked};
}
export function periodHistory(l,today=localDay()){
 const cycle=activeCycle(l,today),all=Object.values(l.periods);
 const visible=all.filter(p=>p.closed||(!p.autoCycle&&!all.some(q=>q.closed&&q.start<=p.start&&q.end>=p.end))||p.start===cycle.start&&p.end===cycle.end);
 if(!visible.some(p=>p.start===cycle.start&&p.end===cycle.end)&&periodValid(cycle.start,cycle.end))visible.push(selected(l,cycle.start,cycle.end,true));
 return visible.sort((a,b)=>b.start.localeCompare(a.start)||b.end.localeCompare(a.end)).slice(0,150).map(p=>summary(l,p));
}
export function updateLedger(l,start,end,action,b,user,now=new Date().toISOString()){
 if(b.version!==l.version)throw err('Dados desatualizados. Atualize a página e tente novamente.',409);
 if(action==='record_batch'){
  if(!Array.isArray(b.entries)||b.entries.length<1||b.entries.length>30)throw err('Informe de 1 a 30 fechamentos no lote.');
  const next=structuredClone(l);
  for(const entry of b.entries){
   if(!entry||typeof entry!=='object')throw err('Fechamento inválido no lote.');
   updateLedger(next,start,end,'record',{pdv:entry.pdv,amount:entry.amount,date:entry.date,time:entry.time,allowRepeat:entry.allowRepeat===true,automatic:b.automatic===true,version:next.version},user,now);
  }
  Object.assign(l,next);return l;
 }

 const p=selected(l,start,end,b.automatic===true);
 if(p.closed&&!['reopen','fund','fund_count','dispatch','dispatch_void','dispatch_confirm'].includes(action))throw err('Período encerrado. Reabra com justificativa.',409);
 const lockDate=d=>{if(Object.values(l.periods).some(q=>q.closed&&inRange(d,q.start,q.end)))throw err('A data pertence a um período encerrado. Reabra-o antes de alterar.',409)};
 const invalidate=(...dates)=>{for(const q of Object.values(l.periods))if(!q.closed&&dates.some(d=>inRange(d,q.start,q.end)))q.movementCounts=null};
 let detail='',date;
 if(action==='fund'){
  if(!moneyValid(b.fund))throw err('Valor do fundo inválido.');
  if(b.fund===l.fund)return l;
  detail='Fundo de caixa: '+l.fund+' → '+b.fund+' centavos';l.fund=b.fund;
  // A última conferência permanece disponível; a divergência passa a usar o novo valor.
 }else if(action==='fund_count'){
  const n=countTotal(b.counts),reason=str(b.reason),target=l.fund;
  if(b.counts.at(-1)!==0)throw err('O contador do fundo aceita moedas a partir de 5 centavos.');
  if(n!==target&&!reason)throw err('Justifique a divergência do fundo.');
  (l.fundEntries??=[]).push({id:randomUUID(),at:now,by:user,target,counts:[...b.counts],reason});
  detail='Fundo físico '+n+'; esperado '+target+'; '+reason+'; composição (centavos × quantidade): '+DEN.map((d,i)=>b.counts[i]?d+'×'+b.counts[i]:'').filter(Boolean).join(', ');
 }else{
  if(!p.closed&&['movement_count','settings','close'].includes(action)&&Object.values(l.periods).some(q=>q.closed&&overlap(q,p)))throw err('Selecione datas que não incluam ciclos já encerrados.',409);
  if(b.automatic===true)p.autoCycle=true;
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
   case 'settings':{if(!['daily','progressive'].includes(b.mode)||!Number.isSafeInteger(b.adjustment)||Math.abs(b.adjustment)>1e10||(b.adjustment!==0&&!str(b.reason)))throw err('Configuração inválida. Justifique o ajuste.');detail=p.mode+' → '+b.mode+'; ajuste '+p.adjustment+' → '+b.adjustment+'; '+str(b.reason);Object.assign(p,{mode:b.mode,adjustment:b.adjustment,adjustReason:str(b.reason),movementCounts:null});break}
   case 'count':throw err('Atualize o aplicativo. A contagem do movimento agora é independente.',409);
   case 'movement_count':{
    const n=countTotal(b.counts),expected=totals(recordsFor(l,p),p.mode)+p.adjustment,reason=str(b.reason);
    if(expected<0)throw err('Saldo de movimento negativo. Revise ajustes.');
    if(n!==expected&&!reason)throw err('Justifique a divergência do movimento.');
    Object.assign(p,{movementCounts:b.counts,countReason:reason,countBy:user,countAt:now});detail='Movimento físico '+n+'; esperado '+expected+'; '+reason+'; composição (centavos × quantidade): '+DEN.map((d,i)=>b.counts[i]?d+'×'+b.counts[i]:'').filter(Boolean).join(', ');break}
   case 'close':{
    if(!p.movementCounts)throw err('Salve a conferência exclusiva do movimento.');
    const n=countTotal(p.movementCounts),expected=totals(recordsFor(l,p),p.mode)+p.adjustment;
    if(n!==expected&&!p.countReason)throw err('Justifique a divergência ao salvar a conferência.');
    if(Object.values(l.periods).some(q=>q!==p&&q.closed&&overlap(q,p)))throw err('Existe outro período encerrado com datas em comum. Reabra-o antes de encerrar este.',409);
    p.closed=true;p.independentClosed=true;p.closedAt=now;p.closedFund=l.fund;for(const q of Object.values(l.periods))if(!q.closed&&overlap(q,p))q.movementCounts=null;detail='Movimento encerrado; físico '+n+' centavos';break}
   case 'dispatch':{
    if(!p.closed||!p.independentClosed||!p.movementCounts)throw err('Encerre a conferência do movimento V2.2 antes de registrar a retirada.');
    if(p.dispatch&&!p.dispatch.voided)throw err('Retirada já registrada.',409);
    const amount=countTotal(p.movementCounts);if(amount===0)throw err('Não há dinheiro a retirar.');
    const reference=str(b.reference,120);p.dispatch={id:randomUUID(),amount,at:now,by:user,reference};
    detail='Retirada registrada do movimento: '+amount+' centavos; referência: '+reference;break}
   case 'dispatch_confirm':{
    if(!p.closed||!p.dispatch||p.dispatch.voided||!b.dispatchKey||dispatchKey(p.dispatch)!==b.dispatchKey)throw err('Retirada alterada ou não encontrada. Atualize os dados.',409);
    if(p.dispatch.receiptConfirmedAt)return l;
    p.dispatch={...p.dispatch,receiptConfirmedAt:now,receiptConfirmedBy:user};
    detail='Envio do comprovante de numerário e X confirmado manualmente; retirada '+dispatchKey(p.dispatch);break}
   case 'dispatch_void':{
    if(!p.dispatch||p.dispatch.voided||!str(b.reason))throw err('Retirada e justificativa obrigatórias.');
    p.dispatch={...p.dispatch,voided:true,voidReason:str(b.reason),voidAt:now,voidBy:user};detail='Cancelamento do registro de retirada (não estorno físico): '+str(b.reason);break}
   case 'reopen':{
    if(!p.closed||!str(b.reason))throw err('Justificativa obrigatória.');
    if(p.dispatch&&!p.dispatch.voided)throw err('Cancele o registro de retirada antes de reabrir.',409);
    p.closed=false;p.movementCounts=null;for(const q of Object.values(l.periods))if(!q.closed&&overlap(q,p))q.movementCounts=null;delete p.closedFund;detail=str(b.reason);break}
   default:throw err('Ação inválida.',404)
  }
 }
 l.audit.push({at:now,by:user,action,detail,start,end,...(date?{date}:{})});l.version++;
 return l;
}
