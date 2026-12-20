import test from 'node:test';import assert from 'node:assert/strict';
import {fromWeeks,view,updateLedger} from '../lib/ledger.js';
test('importação preserva registros e fechamentos históricos, sem replicar imagens',()=>{
 const weeks=[{week:'2025-01-06',mode:'daily',adjustment:0,closed:true,counts:[0,1,0,0,0,0,0,0,0,0,0,0,0],records:[{id:'a',pdv:'001',date:'2025-01-06',time:'10:00',amount:10000,image:'legacy-photo'}],audit:[]},{week:'2025-01-13',mode:'daily',adjustment:0,closed:false,counts:[0,1,0,0,0,0,0,0,0,0,0,0,0],records:[{id:'b',pdv:'002',date:'2025-01-13',time:'12:00',amount:20000}],audit:[]}];
 const l=fromWeeks('demo',weeks);assert.equal(l.records.length,2);assert.equal(l.records[0].image,undefined);assert(l.records[0].hasImage);assert.equal(view(l,'2025-01-06','2025-01-12').expected,10000);assert.equal(view(l,'2025-01-05','2025-01-19').expected,30000);assert.equal(view(l,'2025-01-13','2025-01-19').movementCounts,null);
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
 l.periods[a+'_'+b]={start:a,end:b,mode:'daily',adjustment:0,counts:all,fundCounts:f,closed:false};
 let s=view(l,a,b);assert.equal(s.movementPhysical,null);assert.equal(s.legacyPhysical,58000);
 l.periods[a+'_'+b].closed=true;l.periods[a+'_'+b].closedFund=48000;s=view(l,a,b);assert.equal(s.movementPhysical,10000);assert.equal(s.fundPhysical,48000);
});
