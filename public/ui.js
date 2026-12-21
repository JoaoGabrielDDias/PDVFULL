import {money} from './core.js?v=2.5';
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
