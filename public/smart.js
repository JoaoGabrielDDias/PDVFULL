import {money,addDays,normalizePDV} from './core.js';
// Pausa global temporária, inclusive para inscrições push antigas.
export const OUTLIER_ALERTS_ENABLED=false;
export const SMART_TYPES=['receipt','daily','movement','fund','duplicate',...(OUTLIER_ALERTS_ENABLED?['outlier']:[]),'cycle','withdrawal'];
export const SMART_LABELS={receipt:'Comprovante pendente',daily:'Fechamentos X sem registro',movement:'Conferência do movimento',fund:'Fundo da loja',duplicate:'Possível repetição de X',outlier:'Valor atípico por PDV',cycle:'Ciclo aberto',withdrawal:'Retirada pendente'};
const dayOf=now=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
const timeOf=now=>new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(now));
const dateLabel=s=>String(s||'').split('-').reverse().join('/');
export function smartPrefs(input={},enabled=true){
 const b=input&&typeof input==='object'?input:{};
 const p=Object.fromEntries(SMART_TYPES.map(k=>[k,typeof b[k]==='boolean'?b[k]:enabled]));
 const list=Array.isArray(b.expectedPDVs)?b.expectedPDVs:String(b.expectedPDVs||'').split(/[,\s;]+/);
 return {...p,outlier:OUTLIER_ALERTS_ENABLED&&p.outlier===true,interval:[3,5,12,24].includes(Number(b.interval))?Number(b.interval):5,
 dailyTime:/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(b.dailyTime||'')?b.dailyTime:enabled?'21:00':'00:00',
 expectedPDVs:[...new Set(list.map(normalizePDV).filter(Boolean))].slice(0,30),
 fundDays:[0,7,14,30].includes(Number(b.fundDays))?Number(b.fundDays):0,
 cycleDays:[7,14,21,30].includes(Number(b.cycleDays))?Number(b.cycleDays):14};
}
export function smartItems(facts,preferences,now=Date.now()){
 if(!facts)return [];
 const p=smartPrefs(preferences),rows=[],day=dayOf(now),time=timeOf(now);
 const add=(category,key,type,title,detail,destination,label,range=null,filter=null)=>rows.push({category,key:'smart:'+key,type,title,detail,destination,label,range,filter});
 const current=facts.cycle,range=current&&current.end>=current.start?{start:current.end>addDays(current.start,365)?addDays(current.end,-365):current.start,end:current.end}:null;
 if(p.daily&&facts.day===day&&!current?.waiting&&time>=p.dailyTime){
  const seen=new Set(facts.todayPDVs||[]),missing=p.expectedPDVs.filter(id=>!seen.has(id));
  if(missing.length)add('daily','pdv:'+day+':'+missing.join('.'),'warning','PDVs sem X hoje','PDV '+missing.join(', ')+' sem fechamento registrado até '+time+'. Confirme a escala e a operação.','register','Conferir X',range,{date:day});
  else if(!p.expectedPDVs.length&&!seen.size)add('daily','daily:'+day,'warning','Nenhuma X registrada hoje','Nenhum fechamento ativo até '+time+'. Confirme se houve operação.','register','Registrar X',range,{date:day});
 }
 if(p.daily&&facts.missingDays?.length)add('daily','days:'+facts.missingDays.join('.'),'info','Dias sem registro de X',facts.missingDays.map(dateLabel).join(', ')+'. Confirme se houve operação nesses dias.','register','Consultar datas',range,{date:facts.missingDays.at(-1)});
 if(p.cycle&&!current?.waiting&&facts.cycleDays>=p.cycleDays)add('cycle','cycle:'+current.start+':'+p.cycleDays,'warning','Ciclo aberto há '+facts.cycleDays+' dias','Confira se o período personalizado deve ser encerrado. Nenhum fechamento será automático.','counter','Revisar ciclo',range);
 if(p.duplicate)for(const r of facts.duplicates||[])add('duplicate','dup:'+r.date+':'+r.pdv+':'+r.amount+':'+r.count,'warning','Possível repetição · PDV '+r.pdv,r.count+' X ativas de '+money(r.amount)+' em '+dateLabel(r.date)+'. Podem ser lançamentos legítimos.','register','Revisar X',range,{pdv:r.pdv,date:r.date});
 if(OUTLIER_ALERTS_ENABLED&&p.outlier)for(const r of facts.outliers||[])add('outlier','outlier:'+r.id+':'+r.amount,'warning','Valor atípico · PDV '+r.pdv,money(r.amount)+' em '+dateLabel(r.date)+'; mediana de '+money(r.median)+' em '+r.samples+' X anteriores. Confira o comprovante.','register','Revisar X',range,{pdv:r.pdv,date:r.date});
 if(p.fund){
  if(facts.fundRecurring)add('fund','fund-recurring:'+facts.fundCountAt,'warning','Divergência recorrente no fundo','Pelo menos duas das últimas três conferências conhecidas apresentaram diferença.','fund','Consultar fundo');
  if(p.fundDays>0&&facts.fundCountAt&&day>=addDays(dayOf(facts.fundCountAt),p.fundDays))add('fund','fund-age:'+facts.fundCountAt+':'+p.fundDays,'info','Lembrete de conferência do fundo','A última contagem foi em '+dateLabel(dayOf(facts.fundCountAt))+'. O saldo esperado continua fixo.','fund','Conferir fundo');
 }
 if(p.withdrawal)for(const r of facts.withdrawals||[])add('withdrawal','dispatch:'+r.start+':'+r.end+':'+r.closedAt,'warning','Retirada pendente de registro','Movimento encerrado de '+dateLabel(r.start)+' a '+dateLabel(r.end)+' ainda não tem retirada ativa.','counter','Ver retirada',{start:r.start,end:r.end});
 return rows;
}
export function baseAlertCategory(n){
 const k=String(n.key).split(':')[0];
 return ({count:'movement',movement:'movement',fund:'fund',earlier:'cycle',receipt:'receipt',dispatch:'withdrawal'})[k]||null;
}
export function operationalHealth(state){
 const waiting=!state||state.overlapClosed||state.automatic&&state.cycle?.waiting;
 const count=Array.isArray(state?.records)?state.records.filter(r=>!r.voided).length:Number(state?.records||0);
 const closed=!!state?.closed,zero=closed&&state.movementPhysical===0;
 const dispatch=state?.dispatch&&!state.dispatch.voided?state.dispatch:null;
 const checks=[
  {label:'Fechamentos X registrados',done:waiting||closed&&!count?null:count>0},
  {label:'Movimento conferido',done:waiting?null:Number.isSafeInteger(state?.movementPhysical)},
  {label:'Fundo conciliado',done:Number.isSafeInteger(state?.fundPhysical)&&state.fundDiff===0},
  {label:'Retirada registrada',done:waiting||!closed||zero||!Number.isSafeInteger(state?.movementPhysical)?null:!!dispatch},
  {label:'Comprovante enviado',done:waiting||!closed||zero||!Number.isSafeInteger(state?.movementPhysical)?null:!!dispatch?.receiptConfirmedAt}
 ];
 const applicable=checks.filter(c=>c.done!==null),done=applicable.filter(c=>c.done).length;
 return {checks,done,total:applicable.length,percent:applicable.length?Math.round(done*100/applicable.length):null};
}
export function leadershipSummary(state,store){
 const value=n=>Number.isSafeInteger(n)?money(n):'Não conferido';
 const diff=n=>n===0?'Conciliado':Number.isSafeInteger(n)?(n>0?'+':'−')+money(Math.abs(n))+(n>0?' · Sobra':' · Falta'):'Não conferido';
 const dispatch=state.dispatch&&!state.dispatch.voided?state.dispatch:null;
 const zero=state.closed&&state.movementPhysical===0,health=operationalHealth(state);
 return ['FUNDO DE TROCO 360 · Loja '+store,'Resumo operacional · '+dateLabel(state.start)+' a '+dateLabel(state.end),
 'Status: '+(state.closed?'Encerrado':'Em aberto'),'Total das X: '+value(state.movement),'Saldo esperado: '+value(state.expected),'Dinheiro físico: '+value(state.movementPhysical),'Resultado: '+diff(state.movementDiff),
 'Retirada: '+(zero?'Não necessária':dispatch?value(dispatch.amount):'Não registrada'),'Comprovante: '+(zero?'Não necessário':dispatch?.receiptConfirmedAt?'Envio confirmado manualmente':'Não confirmado'),
 'FUNDO DA LOJA (separado do movimento)','Fundo esperado: '+value(state.fund),'Fundo físico: '+value(state.fundPhysical),'Resultado do fundo: '+diff(state.fundDiff),
 'Saúde operacional: '+health.done+'/'+health.total+' critérios aplicáveis','Resumo interno — não substitui o comprovante original.'].join('\n');
}
