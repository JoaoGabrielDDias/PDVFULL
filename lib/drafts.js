import {countTotal} from './core.js';
import {periodValid,view} from './ledger.js';
const fail=(message,status=400)=>Object.assign(Error(message),{status});
export function validateDraft(l,b,user,now=new Date().toISOString()){
 if(!['total','fund'].includes(b.kind))throw fail('Tipo de rascunho inválido.');
 if(b.version!==l.version)throw fail('Os dados mudaram. Atualize antes de sincronizar o rascunho.',409);
 if(!periodValid(b.start,b.end))throw fail('Período inválido.');
 countTotal(b.counts);
 if(b.kind==='fund'&&b.counts.at(-1)!==0)throw fail('O fundo aceita moedas a partir de R$ 0,05.');
 const s=view(l,b.start,b.end);
 if(b.kind==='total'&&(s.closed||s.overlapClosed))throw fail('Não é possível salvar rascunhos de movimento encerrado.',409);
 return {kind:b.kind,start:b.start,end:b.end,version:l.version,counts:[...b.counts],reason:String(b.reason||'').trim().slice(0,300),by:user,at:now};
}
