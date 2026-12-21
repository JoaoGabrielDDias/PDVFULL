import {money,cents,validDate,samePDV} from './core.js?v=3.1';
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
 for(const r of state.pendingReceipts||[])add('receipt:'+r.start+':'+r.end+':'+r.key,'warning','Comprovante de numerário pendente','Confirme o envio do comprovante Prosegur e dos fechamentos X.','receipt','Confirmar envio',r);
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

export function closingReadiness(state,{dirty=false,today=''}={}){
 const allowed=!!state&&!state.closed&&!state.overlapClosed&&state.end<=today&&!(state.automatic&&state.cycle?.waiting);
 const counted=allowed&&!!state.movementCounts&&!dirty;
 return {allowed,counted,justified:counted&&(state.movementDiff===0||!!String(state.countReason||'').trim())};
}
export function receiptData(state){
 if(!state?.closed||state.movementPhysical===null||state.movementPhysical===undefined)throw Error('Abra um movimento encerrado com conferência física.');
 const dispatch=state.dispatch&&!state.dispatch.voided?state.dispatch:null;
 return {start:state.start,end:state.end,expected:state.expected,physical:state.movementPhysical,diff:state.movementDiff,closedAt:state.closedAt||null,withdrawn:dispatch?.amount??null,reference:dispatch?.reference||'',dispatchAt:dispatch?.at||null};
}
export function validateRestoredDraft(d,state,kind){
 if(!d||d.kind!==kind)throw Error('Nenhum rascunho sincronizado encontrado.');
 if(d.version!==state.version)throw Error('Este rascunho é anterior a uma alteração de dados. Reconte antes de salvar.');
 if(kind==='total'&&(d.start!==state.start||d.end!==state.end||state.closed||state.overlapClosed))throw Error('O rascunho pertence a outro período ou a um ciclo encerrado.');
 if(!Array.isArray(d.counts)||d.counts.length!==13||d.counts.some(q=>!Number.isInteger(q)||q<0||q>100000)||kind==='fund'&&d.counts.at(-1)!==0)throw Error('Rascunho inválido.');
 return d;
}

export const CORPORATE_WITHDRAWAL_FORM='https://docs.google.com/forms/d/e/1FAIpQLSdMb0HMBEL5IQbJ8F_HS1n4BbxicaaYEcG6OmB_oxaCevFu9Q/viewform';
export function withdrawalActions(state){
 const ready=Boolean(state?.closed&&Number.isSafeInteger(state.movementPhysical));
 return {whatsapp:ready,form:ready&&Boolean(state.dispatch&&!state.dispatch.voided&&Number.isSafeInteger(state.dispatch.amount))};
}
export function withdrawalShareText(state,store){
 const d=receiptData(state),date=s=>s.split('-').reverse().join('/');
 const difference=d.diff===0?'Conciliado':d.diff===null?'Não conferido':(d.diff>0?'+':'−')+money(Math.abs(d.diff))+(d.diff>0?' · Sobra':' · Falta');
 return ['FUNDO DE TROCO 360 · Controle interno','Loja '+store,'Período: '+date(d.start)+' a '+date(d.end),'Saldo esperado: '+money(d.expected),'Saldo físico: '+money(d.physical),'Resultado: '+difference,'Retirada: '+(d.withdrawn===null?'Não registrada':money(d.withdrawn)),...(d.reference?['Referência: '+d.reference]:[]),'Fundo de troco não incluído.','Resumo interno — não substitui o comprovante original da Prosegur.'].join('\n');
}


// A partir da primeira segunda-feira após a retirada, repete até confirmação.
export const REMINDER_DELAY=5*60*60*1000;
export function reminderDue(r,now,snoozeUntil=0){
 if(!r||!r.at||now<snoozeUntil)return false;
 const day=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(d));
 const current=day(now),withdrawal=day(r.at),monday=new Date(current+'T12:00:00Z');
 monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
 return withdrawal<=monday.toISOString().slice(0,10);
}
export function movementSteps(m){
 const dispatch=m?.dispatch&&!m.dispatch.voided?m.dispatch:null,zero=!!m&&m.closed&&m.movementPhysical===0;
 return [{label:m?.closed&&!m.records?'Período sem registros X':'Fechamentos X registrados',done:!!m&&(m.records>0||m.closed)},{label:'Conferência física concluída',done:!!m&&Number.isSafeInteger(m.movementPhysical)&&m.closed},{label:zero?'Retirada não necessária':'Retirada registrada',done:!!dispatch||zero},{label:zero?'Comprovante não necessário':'Envio do comprovante',done:!!dispatch?.receiptConfirmedAt||zero}];
}
