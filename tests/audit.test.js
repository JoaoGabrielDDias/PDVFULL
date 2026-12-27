import test from 'node:test';
import assert from 'node:assert/strict';
import {describeAudit,auditMoney,auditDelta,auditReadable,auditDay,auditDateTime,filterAudit,auditSummary} from '../public/audit.js';
import {fromWeeks,updateLedger} from '../lib/ledger.js';
const event=(action,detail,extra={})=>({action,detail,by:'105400',at:'2026-12-27T00:47:08.000Z',start:'2026-12-20',end:'2026-12-26',...extra});
const plain=s=>s.replace(/\s/g,' ');
test('registro X exibe valor em reais e data brasileira, preservando original',()=>{
 const a=event('record','PDV 131 / 2026-12-26 / 15997 centavos'),before=structuredClone(a),d=describeAudit(a);
 assert.equal(d.pdv,'131');assert.equal(d.date,'2026-12-26');assert.equal(plain(auditMoney(d.fields[0].value)),'R$ 159,97');
 assert.match(auditReadable(a),/26\/12\/2026/);assert.match(auditReadable(a),/159,97/);assert.equal(d.raw,a.detail);assert.deepEqual(a,before);
 assert.equal(auditDay(a.at),'2026-12-26');assert.match(auditDateTime(a.at),/21:47:08/);
});
test('correções exibem antes, depois e diferença exata; justificativa literal',()=>{
 const a=event('edit','PDV 101 / 2026-12-26 21:41 / 58988 → PDV 101 / 2026-12-26 21:41 / 38996 centavos; Estorno no ato de 200,02; <teste>'),d=describeAudit(a);
 assert.equal(d.fields[0].value,58988);assert.equal(d.fields[1].value,38996);assert.equal(d.difference,-19992);
 assert.equal(plain(auditDelta(d.difference)),'−R$ 199,92');assert.equal(d.reason,'Estorno no ato de 200,02; <teste>');
 const zero=describeAudit(event('edit','PDV 101 / 2026-12-26 21:41 / 38996 → PDV 101 / 2026-12-26 21:41 / 38996 centavos; justificativa'));
 assert.equal(zero.difference,0);assert.match(zero.note,/Sem alteração monetária/);
});
test('conferências, fundo, ajuste, retirada e cancelamentos monetários são interpretados',()=>{
 const m=describeAudit(event('movement_count','Movimento físico 2880110; esperado 2880109; diferença; texto; composição (centavos × quantidade): 20000×2, 5×1'));
 assert.equal(m.difference,1);assert.equal(m.reason,'diferença; texto');assert.deepEqual(m.composition,[{denomination:20000,quantity:2},{denomination:5,quantity:1}]);
 assert.match(auditReadable(event('fund','Fundo de caixa: 48000 → 50000 centavos')),/480,00.*500,00/);
 assert.equal(describeAudit(event('settings','daily → progressive; ajuste 0 → -500; ajuste autorizado')).difference,-500);
 assert.equal(describeAudit(event('dispatch','Retirada registrada do movimento: 2880110 centavos; referência: Prosegur')).fields[0].value,2880110);
 assert.equal(describeAudit(event('void','PDV 121 / 119171 centavos; duplicado')).fields[0].value,119171);
 assert.match(describeAudit(event('dispatch_void','Cancelamento do registro de retirada (não estorno físico): corrigir')).note,/não representa estorno/);
 assert.equal(describeAudit(event('close','Movimento encerrado; físico 10000 centavos')).fields[0].value,10000);
});
test('eventos históricos desconhecidos mantêm o texto sem inventar valores',()=>{
 const e=event('record','legado: PDV 131, 15997');assert.equal(describeAudit(e).parsed,false);assert.equal(auditReadable(e),e.detail);
 const malformed=event('fund_count','Fundo físico 48000; esperado 48000; ; composição (centavos × quantidade): inválida');assert.equal(describeAudit(malformed).parsed,false);
});
test('filtros por ação, valor, matrícula e data do evento; resumo preservado',()=>{
 const list=[event('record','PDV 131 / 2026-12-26 / 15997 centavos'),event('edit','PDV 101 / 2026-12-26 21:41 / 58988 → PDV 101 / 2026-12-26 21:41 / 38996 centavos; Estorno'),event('dispatch','Retirada registrada do movimento: 10000 centavos; referência: X',{at:'2026-12-27T04:00:00Z'})];
 assert.equal(filterAudit(list,{query:'159,97'}).length,1);assert.equal(filterAudit(list,{query:'105400'}).length,3);assert.equal(filterAudit(list,{category:'critical'}).length,1);
 assert.equal(filterAudit(list,{date:'2026-12-26'}).length,2);assert.deepEqual(auditSummary(list),{total:3,records:1,changes:1,withdrawals:1});
});
test('integração com eventos reais gerados pelo ledger sem modificar eventos persistidos',()=>{
 const l=fromWeeks('0254',[]),start='2026-12-20',end='2026-12-26';
 const update=(action,b)=>updateLedger(l,start,end,action,{...b,version:l.version},'demo','2026-12-26T22:00:00Z');
 update('record',{pdv:'101',date:end,time:'21:41',amount:58988});
 update('edit',{id:l.records[0].id,pdv:'101',date:end,time:'21:41',amount:38996,reason:'Estorno'});
 update('fund',{fund:50000});const before=structuredClone(l.audit);
 assert.ok(l.audit.every(e=>describeAudit(e).parsed));assert.match(auditReadable(l.audit[1]),/199,92/);assert.deepEqual(l.audit,before);
});
