import {money,cents,validDate,samePDV} from './core.js?v=2.6';
// The inbox describes the current selected period and the independent store fund.
// Reading an item only changes the local display, never a ledger or audit entry.
export function notificationItems(state,automatic){
 const period=state.start+':'+state.end, rows=[];
 const add=(key,type,title,detail,destination,label='Consultar',range=null)=>rows.push({key,type,title,detail,destination,label,range});
 const diff=n=>(n>0?'+':'−')+money(Math.abs(n))+(n>0?' de sobra':' de falta');
 if(!state.closed&&!(automatic&&state.cycle?.waiting)&&!state.movementCounts)add('count:'+period,'warning','Conferência pendente','A contagem física do movimento selecionado ainda não foi salva.','counter','Conferir');
 if(state.movementDiff!==null&&state.movementDiff!==undefined&&state.movementDiff!==0)add('movement:'+period+':'+(state.countAt||'')+':'+state.movementDiff,'danger','Divergência no movimento',diff(state.movementDiff)+' no período selecionado.','counter','Ver detalhes');
 if(state.fundPhysical===null)add('fund:missing','warning','Fundo não conferido','Registre a contagem independente do fundo da loja.','fund','Conferir');
 else if(state.fundDiff!==null&&state.fundDiff!==undefined&&state.fundDiff!==0)add('fund:'+state.fundCountAt+':'+state.fundDiff,'danger','Divergência no fundo',diff(state.fundDiff)+' na comparação com o fundo esperado atual.','fund','Conferir');
 if(automatic&&state.earlierOpen)add('earlier:'+state.earlierOpen.start+':'+state.earlierOpen.end+':'+state.earlierOpen.count,'warning','X anteriores ao ciclo','Há registros anteriores ainda não encerrados.','register','Consultar datas',state.earlierOpen);
 const last=state.lastMovement;
 if(last){
  if(last.movementPhysical>0&&(!last.dispatch||last.dispatch.voided))add('dispatch:'+last.start+':'+last.end+':'+(last.dispatch?.voidAt||last.closedAt||''),'warning','Retirada não registrada','O último movimento possui valor físico e não tem retirada ativa registrada.','counter','Ver detalhes',last);
  add('closed:'+last.start+':'+last.end+':'+(last.closedAt||''),'success','Último movimento encerrado','Consulte a conferência e os detalhes do período encerrado.','counter','Ver movimento',last);
 }
 return rows;
}

// Client-only helpers; the existing authenticated API remains the final authority.
export function filterCashRecords(records,{search='',date='',filter='all',today=''}={}){
 const query=String(search).trim();
 return records.filter(r=>(!query||String(r.pdv).includes(query))&&(!date||r.date===date)&&
 (filter==='all'||filter==='today'&&r.date===today||filter==='zero'&&!r.voided&&r.amount===0||filter==='void'&&r.voided));
}

export function validateQuickRecord(state,{date,time,pdv,rawAmount},automatic){
 if(!state||state.closed||automatic&&state.cycle?.waiting)throw Error('Selecione um ciclo aberto para registrar uma X.');
 const id=String(pdv).trim(),amount=cents(rawAmount);
 if(!validDate(date)||date<state.start||date>state.end||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!/^\d{1,8}$/.test(id))throw Error('Preencha PDV, valor, horário e data dentro do período.');
 if(state.locked?.some(p=>date>=p.start&&date<=p.end))throw Error('Esta data pertence a um período encerrado.');
 const same=state.records.filter(r=>!r.voided&&r.date===date&&samePDV(r.pdv,id));
 if(same.some(r=>r.time===time))throw Error('Este PDV já tem uma X na mesma data e hora. Revise o horário.');
 return {date,time,pdv:id,amount,repeated:same.some(r=>r.amount===amount)};
}
