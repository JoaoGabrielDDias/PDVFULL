import test from 'node:test';
import assert from 'node:assert/strict';
import {notificationItems} from '../public/ui.js';
const state={start:'2026-12-20',end:'2026-12-21',closed:false,cycle:{waiting:false},movementCounts:null,movementDiff:null,fundPhysical:null,fundDiff:null,lastMovement:null};
test('alertas reais de movimento e fundo são independentes, sem editar estado',()=>{
 const before=structuredClone(state);
 const alerts=notificationItems(state,true);
 assert.deepEqual(state,before);
 assert.equal(alerts.length,2);
 assert.deepEqual(alerts.map(n=>n.destination),['counter','fund']);
 const resolved={...state,movementCounts:[1],movementDiff:0,fundPhysical:48000,fundDiff:0};
 assert.deepEqual(notificationItems(resolved,true),[]);
});
test('divergências não se compensam e reabrem leitura se mudarem',()=>{
 const a={...state,movementCounts:[1],movementDiff:100,countAt:'a',fundPhysical:47900,fundCountAt:'b',fundDiff:-100};
 const rows=notificationItems(a,true);
 assert.deepEqual(rows.map(r=>r.type),['danger','danger']);
 assert.notEqual(notificationItems({...a,fundDiff:-200},true)[1].key,rows[1].key);
});
test('alertas de retirada e de X anteriores apontam para períodos corretos',()=>{
 const last={start:'2026-12-06',end:'2026-12-19',closedAt:'a',movementPhysical:100,dispatch:null};
 const a={...state,lastMovement:last,earlierOpen:{start:'2026-12-01',end:'2026-12-02',count:1}};
 const rows=notificationItems(a,true);assert.equal(rows.find(r=>r.key.startsWith('dispatch')).range.start,last.start);assert.equal(rows.find(r=>r.key.startsWith('earlier')).range.end,'2026-12-02');
 assert(!notificationItems({...a,lastMovement:{...last,dispatch:{amount:100}}},false).some(r=>r.key.startsWith('dispatch')||r.key.startsWith('earlier')));
 assert(notificationItems({...a,lastMovement:{...last,dispatch:{voided:true,voidAt:'b'}}},true).some(r=>r.key.includes(':b')));
});
test('período futuro não mostra conferência pendente e encerrado não exige nova contagem',()=>{
 assert(!notificationItems({...state,cycle:{waiting:true}},true).some(r=>r.key.startsWith('count:')));
 assert(!notificationItems({...state,closed:true},false).some(r=>r.key.startsWith('count:')));
});

import {filterCashRecords,validateQuickRecord} from '../public/ui.js';
test('busca por PDV, data, zerados e cancelados não muda registros',()=>{
 const records=[{pdv:'121',date:'2026-12-21',amount:100},{pdv:'122',date:'2026-12-21',amount:0},{pdv:'121',date:'2026-12-20',amount:0,voided:true}];
 const original=structuredClone(records);
 assert.equal(filterCashRecords(records,{search:'121'}).length,2);
 assert.equal(filterCashRecords(records,{filter:'zero'}).length,1);
 assert.equal(filterCashRecords(records,{filter:'void'}).length,1);
 assert.equal(filterCashRecords(records,{filter:'today',today:'2026-12-21'}).length,2);
 assert.equal(filterCashRecords(records,{date:'2026-12-20'}).length,1);
 assert.deepEqual(records,original);
});
test('registro rápido aceita zero, preserva PDV e identifica duplicidade normalizada',()=>{
 const s={...state,records:[{pdv:'00121',date:'2026-12-21',time:'10:00',amount:0}]};
 const input={date:'2026-12-21',time:'11:00',pdv:'121',rawAmount:'0,00'};
 assert.deepEqual(validateQuickRecord(s,input,true),{date:'2026-12-21',time:'11:00',pdv:'121',amount:0,repeated:true});
 assert.throws(()=>validateQuickRecord(s,{...input,time:'10:00'},true),/mesma data e hora/);
 assert.throws(()=>validateQuickRecord(s,{...input,rawAmount:'-1,00'},true));
 assert.throws(()=>validateQuickRecord({...s,closed:true},input,true),/ciclo aberto/);
 assert.throws(()=>validateQuickRecord({...s,locked:[{start:'2026-12-21',end:'2026-12-21'}]},input,true),/encerrado/);
 assert.throws(()=>validateQuickRecord(s,{...input,date:'2026-12-19'},true),/período/);
});
