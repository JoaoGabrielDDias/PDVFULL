import test from 'node:test';import assert from 'node:assert/strict';
import {fromWeeks,view,updateLedger,activeCycle,fundHistory,periodHistory} from '../lib/ledger.js';
test('importação preserva registros e fechamentos históricos, sem replicar imagens',()=>{
 const weeks=[{week:'2025-01-06',mode:'daily',adjustment:0,closed:true,counts:[0,1,0,0,0,0,0,0,0,0,0,0,0],records:[{id:'a',pdv:'001',date:'2025-01-06',time:'10:00',amount:10000,image:'legacy-photo'}],audit:[]},{week:'2025-01-13',mode:'daily',adjustment:0,closed:false,counts:[0,1,0,0,0,0,0,0,0,0,0,0,0],records:[{id:'b',pdv:'002',date:'2025-01-13',time:'12:00',amount:20000}],audit:[]}];
 const l=fromWeeks('demo',weeks);assert.equal(l.records.length,2);assert.equal(l.records[0].image,undefined);assert(l.records[0].hasImage);assert.equal(view(l,'2025-01-06','2025-01-12').expected,10000);assert.equal(view(l,'2025-01-05','2025-01-19').expected,20000);assert.equal(view(l,'2025-01-13','2025-01-19').movementCounts,null);
});
test('alteração de registro invalida conferências abertas de períodos sobrepostos',()=>{
 const l=fromWeeks('demo',[]),a='2025-02-01',b='2025-02-14',mut=(s,e,action,data)=>updateLedger(l,s,e,action,{...data,version:l.version},'demo');
 mut(a,b,'record',{pdv:'007',date:'2025-02-02',time:'12:00',amount:2000});
 const counts=Array(13).fill(0);counts[0]=2;counts[1]=1;
 mut(a,b,'movement_count',{counts,reason:'Conferência teste'});assert(view(l,a,b).movementCounts);
 mut('2025-02-02','2025-02-08','record',{pdv:'008',date:'2025-02-02',time:'13:00',amount:500});
 assert.equal(view(l,a,b).movementCounts,null);assert.equal(view(l,a,b).movement,2500);
});
test('movimento independente do fundo, inclusive sem conferência do fundo',()=>{
 const l=fromWeeks('demo',[]),a='2025-03-01',b='2025-03-07',mut=(action,data)=>updateLedger(l,a,b,action,{...data,version:l.version},'demo');
 mut('record',{pdv:'121',date:a,time:'12:00',amount:10000});
 const mc=Array(13).fill(0);mc[1]=1;mut('movement_count',{counts:mc});
 let s=view(l,a,b);assert.equal(s.movementPhysical,10000);assert.equal(s.fundPhysical,null);assert.equal(s.movementDiff,0);
 mut('fund',{fund:50000});s=view(l,a,b);assert.equal(s.movementPhysical,10000);assert.equal(s.expected,10000);
 mut('close',{});mut('dispatch',{reference:'malote teste'});
 const f=Array(13).fill(0);f[0]=2;f[1]=1;mut('fund_count',{counts:f});s=view(l,a,b);assert.equal(s.fundPhysical,50000);assert.equal(s.movementPhysical,10000);assert.equal(s.dispatch.amount,10000);
});
test('diferenças do movimento e fundo não se compensam',()=>{
 const l=fromWeeks('demo',[]),a='2025-04-01',b='2025-04-07',mut=(action,data)=>updateLedger(l,a,b,action,{...data,version:l.version},'demo');
 mut('record',{pdv:'2',date:a,time:'12:00',amount:10000});const f=Array(13).fill(0);f[0]=2;f[2]=1;f[3]=1;
 assert.throws(()=>mut('fund_count',{counts:f}),/Justifique/);mut('fund_count',{counts:f,reason:'Falta conferida'});
 const mc=Array(13).fill(0);mc[1]=1;mc[4]=1;assert.throws(()=>mut('movement_count',{counts:mc}),/Justifique/);mut('movement_count',{counts:mc,reason:'Sobra'});
 const s=view(l,a,b);assert.equal(s.fundDiff,-1000);assert.equal(s.movementDiff,1000);assert.equal(s.expected,10000);
});
test('contagem conjunta antiga não é utilizada como movimento de período aberto',()=>{
 const l=fromWeeks('demo',[]),a='2025-05-01',b='2025-05-07';
 const f=Array(13).fill(0);f[0]=2;f[2]=1;f[3]=1;f[4]=1;const all=[...f];all[1]=1;
 l.periods[a+'_'+b]={start:a,end:b,mode:'daily',adjustment:0,counts:all,fundCounts:f,fundCountAt:'2025-05-07T12:00:00Z',fundCountExpected:48000,closed:false};
 let s=view(l,a,b);assert.equal(s.movementPhysical,null);assert.equal(s.legacyPhysical,58000);
 l.periods[a+'_'+b].closed=true;l.periods[a+'_'+b].closedFund=48000;s=view(l,a,b);assert.equal(s.movementPhysical,10000);assert.equal(s.fundPhysical,48000);
});
test('ciclo automático após fechamento, virada do dia e filtros sem duplicidade',()=>{
 const l=fromWeeks('demo',[]),a='2026-12-06',b='2026-12-19',mut=(s,e,action,data)=>updateLedger(l,s,e,action,{...data,version:l.version},'demo','2026-12-20T12:00:00Z');
 mut(a,b,'record',{pdv:'121',date:a,time:'12:00',amount:10000});
 const mc=Array(13).fill(0);mc[1]=1;mut(a,b,'movement_count',{counts:mc});mut(a,b,'close',{});
 assert.deepEqual(activeCycle(l,'2026-12-20'),{start:'2026-12-20',end:'2026-12-20',waiting:false});
 assert.deepEqual(activeCycle(l,'2026-12-21'),{start:'2026-12-20',end:'2026-12-21',waiting:false});
 let s=view(l,'2026-12-20','2026-12-20',{automatic:true,today:'2026-12-20'});assert.equal(s.expected,0);assert.equal(s.lastMovement.expected,10000);
 assert.equal(view(l,'2026-12-06','2026-12-20').expected,0);assert.throws(()=>mut('2026-12-06','2026-12-20','movement_count',{counts:mc}),/encerrados/);
 mut('2026-12-20','2026-12-20','record',{pdv:'122',date:'2026-12-20',time:'12:00',amount:5000,automatic:true});
 mut('2026-12-20','2026-12-20','settings',{mode:'progressive',adjustment:0,automatic:true});
 s=view(l,'2026-12-20','2026-12-21',{automatic:true,today:'2026-12-21'});assert.equal(s.expected,5000);assert.equal(s.mode,'progressive');assert.equal(s.movementCounts,null);
 assert.equal(periodHistory(l,'2026-12-21').filter(p=>p.closed).length,1);
});
test('fundo permanente mantém contagem, meta histórica e histórico entre ciclos',()=>{
 const l=fromWeeks('demo',[]),a='2026-12-06',b='2026-12-19';
 const f=Array(13).fill(0);f[0]=2;f[2]=1;f[3]=1;f[4]=1;
 const mut=(s,e,action,data,now)=>updateLedger(l,s,e,action,{...data,version:l.version},'demo',now);
 mut(a,b,'fund_count',{counts:f},'2026-12-19T12:00:00Z');
 mut(a,b,'fund',{fund:50000},'2026-12-19T13:00:00Z');
 let s=view(l,'2026-12-20','2026-12-20');assert.equal(s.fund,50000);assert.equal(s.fundCountExpected,48000);assert.equal(s.fundPhysical,48000);assert.equal(s.fundDiff,-2000);
 const f2=Array(13).fill(0);f2[0]=2;f2[1]=1;mut('2026-12-20','2026-12-20','fund_count',{counts:f2},'2026-12-20T12:00:00Z');
 assert.equal(fundHistory(l).length,2);assert.equal(fundHistory(l)[0].target,50000);assert.equal(fundHistory(l)[1].physical,48000);
 assert.equal(Object.keys(l.periods).length,0);
});

test('lote de X é atômico, respeita duplicidade, auditoria, versão e ciclos encerrados',()=>{
 const l=fromWeeks('demo',[]),a='2025-06-01',b='2025-06-07',r={pdv:'101',date:a,time:'13:00',amount:10000};
 const batch=(entries,version=l.version)=>updateLedger(l,a,b,'record_batch',{entries,version},'demo');
 const before=structuredClone(l);
 assert.throws(()=>batch([r,{...r,pdv:'0101'}]),/mesma data e hora/);assert.deepEqual(l,before);
 assert.throws(()=>batch([r,{...r,pdv:'102',amount:-1}]),/Preencha/);assert.deepEqual(l,before);
 batch([r,{...r,pdv:'102',amount:0}]);assert.equal(l.records.length,2);assert.equal(view(l,a,b).movement,10000);
 assert.equal(l.audit.filter(a=>a.action==='record').length,2);
 assert.throws(()=>batch([{...r,pdv:'103'}],0),/desatualizados/i);
 const counts=Array(13).fill(0);counts[1]=1;
 updateLedger(l,a,b,'movement_count',{counts,version:l.version},'demo');
 batch([{...r,pdv:'103',amount:500}]);assert.equal(view(l,a,b).movementCounts,null);
 updateLedger(l,a,b,'movement_count',{counts,reason:'Teste',version:l.version},'demo');
 updateLedger(l,a,b,'close',{version:l.version},'demo');
 assert.throws(()=>batch([{...r,pdv:'104'}]),/encerrado/);
 assert.equal(view(l,a,b).fund,48000);
});

import {searchLedger} from '../lib/ledger.js';
test('pesquisa global limita resultados e não modifica o ledger',()=>{
 const l=fromWeeks('0254',[]);l.records=Array.from({length:35},(_,i)=>({id:String(i),pdv:'0121',date:'2026-12-21',time:'10:00',amount:i,voided:i===0}));
 const before=structuredClone(l),r=searchLedger(l,'PDV 121','2026-12-21');
 assert.equal(r.records.length,30);assert.equal(r.truncated,true);assert.equal(r.records[0].start,'2026-12-21');
 assert.equal(searchLedger(l,'21/12/2026','2026-12-21').records.length,30);
 assert.equal(searchLedger(l,'2026-12-99').records.length,0);
 assert.equal(searchLedger(l,'<script>').records.length,0);
 assert.deepEqual(l,before);
});
