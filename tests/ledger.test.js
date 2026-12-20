import test from 'node:test';import assert from 'node:assert/strict';
import {fromWeeks,view,updateLedger} from '../lib/ledger.js';
test('importação preserva registros e fechamentos históricos, sem replicar imagens',()=>{
 const weeks=[{week:'2025-01-06',mode:'daily',adjustment:0,closed:true,counts:[0,1,0,0,0,0,0,0,0,0,0,0,0],records:[{id:'a',pdv:'001',date:'2025-01-06',time:'10:00',amount:10000,image:'legacy-photo'}],audit:[]},{week:'2025-01-13',mode:'daily',adjustment:0,closed:false,counts:[0,1,0,0,0,0,0,0,0,0,0,0,0],records:[{id:'b',pdv:'002',date:'2025-01-13',time:'12:00',amount:20000}],audit:[]}];
 const l=fromWeeks('demo',weeks);assert.equal(l.records.length,2);assert.equal(l.records[0].image,undefined);assert(l.records[0].hasImage);assert.equal(view(l,'2025-01-06','2025-01-12').expected,10000);assert.equal(view(l,'2025-01-05','2025-01-19').expected,78000);assert.equal(view(l,'2025-01-13','2025-01-19').counts,null);
});
test('alteração de registro invalida conferências abertas de períodos sobrepostos',()=>{
 const l=fromWeeks('demo',[]),a='2025-02-01',b='2025-02-14',mut=(s,e,action,data)=>updateLedger(l,s,e,action,{...data,version:l.version},'demo');
 mut(a,b,'record',{pdv:'007',date:'2025-02-02',time:'12:00',amount:2000});
 const counts=Array(13).fill(0);counts[0]=2;counts[1]=1;
 mut(a,b,'count',{counts});assert(view(l,a,b).counts);
 mut('2025-02-02','2025-02-08','record',{pdv:'008',date:'2025-02-02',time:'13:00',amount:500});
 assert.equal(view(l,a,b).counts,null);assert.equal(view(l,a,b).movement,2500);
});
test('fundo físico separado, divergências e proteção de cédulas',()=>{
 const l=fromWeeks('demo',[]),a='2025-03-01',b='2025-03-07',mut=(action,data)=>updateLedger(l,a,b,action,{...data,version:l.version},'demo');
 mut('record',{pdv:'121',date:a,time:'12:00',amount:10000});
 const fund=Array(13).fill(0);fund[0]=2;fund[2]=1;fund[3]=1;fund[4]=1; // 480
 mut('fund_count',{counts:fund});
 const all=[...fund];all[1]=1;mut('count',{counts:all});
 let s=view(l,a,b);assert.equal(s.physical,58000);assert.equal(s.fundPhysical,48000);assert.equal(s.movementPhysical,10000);assert.equal(s.movementDiff,0);assert.equal(s.sendCounts[0],0);assert.equal(s.sendCounts[1],1);
 const bad=[...all];bad[0]=1;bad[1]=3;
 assert.throws(()=>mut('count',{counts:bad}),/total da loja/);
 const over=[...all];over[5]=1;assert.throws(()=>mut('count',{counts:over}),/Justifique/);mut('count',{counts:over,reason:'Sobra conferida'});
 s=view(l,a,b);assert.equal(s.movementDiff,500);assert.equal(s.totalDiff,500);
 mut('close',{});mut('fund',{fund:50000});
 s=view(l,a,b);assert.equal(s.fund,48000);assert.equal(s.fundPhysical,48000);assert.equal(s.movementPhysical,10500);
});
test('diferenças do movimento e fundo são independentes',()=>{
 const l=fromWeeks('demo',[]),a='2025-04-01',b='2025-04-07',mut=(action,data)=>updateLedger(l,a,b,action,{...data,version:l.version},'demo');
 mut('record',{pdv:'2',date:a,time:'12:00',amount:10000});const f=Array(13).fill(0);f[0]=2;f[2]=1;f[3]=1; // 470
 assert.throws(()=>mut('fund_count',{counts:f}),/Justifique/);mut('fund_count',{counts:f,reason:'Falta conferida'});
 const all=[...f];all[1]=1;all[4]=1;
 assert.throws(()=>mut('count',{counts:all}),/Justifique/);mut('count',{counts:all,reason:'Sobra no movimento'});
 const s=view(l,a,b);assert.equal(s.totalDiff,0);assert.equal(s.fundDiff,-1000);assert.equal(s.movementDiff,1000);
});
