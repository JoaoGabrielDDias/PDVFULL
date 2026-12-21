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
