import {money,validDate} from './core.js';
export const AUDIT_ACTIONS={record:'Registro X',edit:'Correção de X',fund:'Alteração do fundo',void:'Cancelamento de X',settings:'Configuração do período',count:'Conferência antiga',movement_count:'Conferência do movimento',dispatch:'Retirada registrada',dispatch_void:'Cancelamento da retirada',dispatch_confirm:'Envio de comprovante confirmado',fund_count:'Conferência do fundo',close:'Fechamento do período',reopen:'Reabertura do período'};
const CRITICAL=['reopen','void','edit','settings','dispatch_void','fund'];
const CATEGORIES={critical:CRITICAL,record:['record'],edit:['edit','void'],dispatch:['dispatch','dispatch_void','dispatch_confirm'],count:['count','movement_count','fund_count','close'],fund:['fund','fund_count'],settings:['settings','reopen']};
const actionTone={record:'success',edit:'warning',fund:'warning',void:'danger',settings:'warning',count:'info',movement_count:'success',dispatch:'success',dispatch_void:'danger',dispatch_confirm:'success',fund_count:'success',close:'success',reopen:'warning'};
const modeLabel=s=>({daily:'Soma diária',progressive:'Acumulado progressivo'})[s]||s;
const brDate=s=>validDate(String(s||''))?s.split('-').reverse().join('/'):String(s||'');
const validInt=s=>/^-?\d+$/.test(String(s))&&Number.isSafeInteger(Number(s));
const amount=s=>validInt(s)?Number(s):null;
export const auditMoney=n=>Number.isSafeInteger(n)?money(n):'—';
export const auditDelta=n=>!Number.isSafeInteger(n)?'—':n===0?'R$ 0,00':(n<0?'−':'+')+money(Math.abs(n));
export const auditTone=n=>n===0?'neutral':n>0?'positive':'negative';
export function auditDay(at){
 if(!at||!Number.isFinite(Date.parse(at)))return '';
 return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
}
export function auditDateTime(at){
 if(!auditDay(at))return 'Data não registrada';
 return new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'medium'}).format(new Date(at));
}
const parseComposition=s=>{
 if(!s.trim())return [];
 const parts=s.split(', '),rows=[];
 for(const part of parts){const m=part.match(/^(\d+)×(\d+)$/);if(!m||!validInt(m[1])||!validInt(m[2]))return null;rows.push({denomination:Number(m[1]),quantity:Number(m[2])})}
 return rows;
};
export function describeAudit(event){
 const e=event||{},raw=String(e.detail??''),action=String(e.action||''),d={action,title:AUDIT_ACTIONS[action]||action||'Evento histórico',tone:actionTone[action]||'info',raw,parsed:false,pdv:'',date:validDate(String(e.date||''))?String(e.date):'',period:e.start&&e.end?brDate(e.start)+' a '+brDate(e.end):'',fields:[],reason:'',note:'',difference:null,differenceLabel:'',composition:null};
 const field=(label,value,kind='text')=>d.fields.push({label,value,kind});
 const cash=(label,value)=>field(label,amount(value),'money');
 const compare=(label,before,after)=>{if(validInt(before)&&validInt(after)){d.difference=Number(after)-Number(before);d.differenceLabel=label}};
 const done=()=>{d.parsed=true;return d};
 let m;
 if(action==='record'&&(m=raw.match(/^PDV (\d+) \/ (\d{4}-\d{2}-\d{2}) \/ (-?\d+) centavos$/))&&validInt(m[3])){
  d.pdv=m[1];d.date=m[2];cash('Valor registrado',m[3]);return done();
 }
 if(action==='edit'&&(m=raw.match(/^PDV (\d+) \/ (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) \/ (-?\d+) → PDV (\d+) \/ (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) \/ (-?\d+) centavos; ([\s\S]*)$/))&&validInt(m[4])&&validInt(m[8])){
  d.pdv=m[1]===m[5]?m[5]:m[1]+' → '+m[5];d.date=m[6];
  cash('Valor anterior',m[4]);cash('Valor corrigido',m[8]);compare('Alteração do valor lançado',m[4],m[8]);d.reason=m[9];
  if(m[1]!==m[5]||m[2]!==m[6]||m[3]!==m[7]){field('PDV / data / hora anterior',m[1]+' · '+brDate(m[2])+' '+m[3]);field('PDV / data / hora corrigida',m[5]+' · '+brDate(m[6])+' '+m[7])}else field('Horário da X',m[7]);
  if(d.difference===0)d.note='Sem alteração monetária neste lançamento.';
  return done();
 }
 if(action==='void'&&(m=raw.match(/^PDV (\d+) \/ (-?\d+) centavos; ([\s\S]*)$/))&&validInt(m[2])){
  d.pdv=m[1];cash('Valor cancelado',m[2]);d.reason=m[3];return done();
 }
 if(action==='fund'&&(m=raw.match(/^Fundo de caixa: (-?\d+) → (-?\d+) centavos$/))&&validInt(m[1])&&validInt(m[2])){
  cash('Fundo anterior',m[1]);cash('Fundo atualizado',m[2]);compare('Alteração do fundo esperado',m[1],m[2]);d.note='Reserva permanente, separada do movimento.';return done();
 }
 if(action==='settings'&&(m=raw.match(/^(\w+) → (\w+); ajuste (-?\d+) → (-?\d+); ([\s\S]*)$/))&&validInt(m[3])&&validInt(m[4])){
  field('Modalidade anterior',modeLabel(m[1]));field('Modalidade atual',modeLabel(m[2]));cash('Ajuste anterior',m[3]);cash('Ajuste atual',m[4]);compare('Alteração do ajuste',m[3],m[4]);d.reason=m[5];return done();
 }
 if(['fund_count','movement_count'].includes(action)&&(m=raw.match(/^(?:Fundo|Movimento) físico (-?\d+); esperado (-?\d+); ([\s\S]*); composição \(centavos × quantidade\): ([\s\S]*)$/))&&validInt(m[1])&&validInt(m[2])){
  const composition=parseComposition(m[4]);if(composition===null)return d;
  cash('Saldo esperado',m[2]);cash('Dinheiro físico',m[1]);compare('Resultado da conferência',m[2],m[1]);d.reason=m[3];d.composition=composition;return done();
 }
 if(action==='close'&&(m=raw.match(/^Movimento encerrado; físico (-?\d+) centavos$/))&&validInt(m[1])){
  cash('Saldo físico encerrado',m[1]);d.note='Fundo da loja não incluído neste movimento.';return done();
 }
 if(action==='dispatch'&&(m=raw.match(/^Retirada registrada do movimento: (-?\d+) centavos; referência: ([\s\S]*)$/))&&validInt(m[1])){
  cash('Valor retirado',m[1]);if(m[2])field('Referência',m[2]);return done();
 }
 if(action==='dispatch_confirm'&&(m=raw.match(/^Envio do comprovante de numerário e X confirmado manualmente; retirada ([\s\S]+)$/))){
  d.note='Envio do comprovante e das X confirmado manualmente.';field('Identificador da retirada',m[1]);return done();
 }
 if(action==='dispatch_void'&&(m=raw.match(/^Cancelamento do registro de retirada \(não estorno físico\): ([\s\S]*)$/))){
  d.note='Cancelamento do registro, não representa estorno físico.';d.reason=m[1];return done();
 }
 if(action==='reopen'){d.reason=raw;return done()}
 return d; // versões antigas sem formato reconhecido: mantém a descrição original
}
export function auditReadable(event){
 const d=describeAudit(event);if(!d.parsed)return d.raw;
 return [d.pdv?'PDV '+d.pdv:'',d.date?'Data da X: '+brDate(d.date):'',...d.fields.map(f=>f.label+': '+(f.kind==='money'?auditMoney(f.value):f.value)),d.difference!==null?d.differenceLabel+': '+auditDelta(d.difference):'',d.reason?'Justificativa: '+d.reason:'',d.composition?.length?'Composição: '+d.composition.map(c=>auditMoney(c.denomination)+' × '+c.quantity).join(', '):'',d.note].filter(Boolean).join(' | ');
}
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function filterAudit(events,{category='all',query='',date=''}={}){
 const q=norm(query);
 return events.filter(e=>{
  if(category!=='all'&&!CATEGORIES[category]?.includes(e.action))return false;
  if(date&&auditDay(e.at)!==date)return false;
  if(!q)return true;
  // Pesquisa sobre matrícula, PDV, valores formatados e descrição original.
  return norm([AUDIT_ACTIONS[e.action],e.by,e.at,e.date,auditDateTime(e.at),auditReadable(e),e.detail].join(' ')).includes(q);
 }).slice().reverse().sort((a,b)=>(Date.parse(b.at)||0)-(Date.parse(a.at)||0));
}
export function auditSummary(events){
 return {total:events.length,records:events.filter(e=>e.action==='record').length,changes:events.filter(e=>CRITICAL.includes(e.action)).length,withdrawals:events.filter(e=>e.action==='dispatch').length};
}
