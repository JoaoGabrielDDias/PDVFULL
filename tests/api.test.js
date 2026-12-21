import test from 'node:test';import assert from 'node:assert/strict';import express from 'express';import handler from '../api/index.js';
test('API: fundo fixo, registros, períodos sobrepostos, edição, fechamento, segurança',async()=>{
 process.env.APP_DEMO='1';delete process.env.VERCEL;
 const app=express();app.use(express.json());app.all('/api/index',handler);const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const url='http://127.0.0.1:'+server.address().port+'/api/index';let cookie='';
 const req=async(action,body,query='')=>{const r=await fetch(url+'?action='+action+query,{method:body===undefined?'GET':'POST',headers:{cookie,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')}};
 try{
 assert.equal((await req('me')).status,401);const login=await req('login',{user:'demo',password:'demo123'});assert.equal(login.status,200);cookie=login.cookie.split(';')[0];
 const a='2026-12-06',b='2026-12-19',q='&start='+a+'&end='+b;
 let s=(await req('state',undefined,q)).data;assert.equal(s.fund,48000);assert.equal(s.movement,0);assert.equal(s.expected,0);
 const change=async(action,data)=>{const r=await req(action,{...data,start:a,end:b,version:s.version});if(r.status===200)s=r.data;return r};
 const r={date:'2026-12-06',time:'10:00',pdv:'003',amount:10000};assert.equal((await change('record',r)).status,200);
 assert.equal((await change('record',r)).status,409);
 assert.equal((await change('record',{...r,date:'2026-12-19',pdv:'005',amount:20000})).status,200);
 assert.equal(s.movement,30000);assert.equal(s.expected,30000);
 const sub=(await req('state',undefined,'&start=2026-12-14&end=2026-12-20')).data;assert.equal(sub.movement,20000);assert.equal(sub.fund,48000);
 assert.equal((await change('fund',{fund:50000})).status,200);assert.equal(s.movement,30000);assert.equal(s.expected,30000);
 const id=s.records[0].id;
 assert.equal((await change('edit',{...r,id,amount:15000,reason:'Correção'})).status,200);assert.equal(s.movement,35000);assert.equal(s.expected,35000);
 assert.equal((await req('record',{...r,start:a,end:b,version:0})).status,409);
 assert.equal((await change('count',{counts:Array(13).fill(0)})).status,409);
 assert.equal((await change('movement_count',{counts:Array(13).fill(0)})).status,400);
 const counts=Array(13).fill(0);counts[0]=1;counts[1]=1;counts[2]=1;
 assert.equal((await change('movement_count',{counts})).status,200);assert.equal(s.movementPhysical,35000);
 const fc=Array(13).fill(0);fc[0]=2;fc[1]=1;
 assert.equal((await change('fund_count',{counts:fc})).status,200);assert.equal(s.movementPhysical,35000);assert.equal(s.fundPhysical,50000);assert.equal(s.movementDiff,0);
 assert.equal((await change('close',{})).status,200);const cycle=(await req('active')).data;assert.equal(cycle.start,'2026-12-20');assert.equal(cycle.movement,0);assert.equal(cycle.lastMovement.expected,35000);assert.equal(cycle.fundPhysical,50000);
 assert.equal((await change('dispatch',{reference:'Teste'})).status,200);assert.equal(s.dispatch.amount,35000);assert.equal((await change('dispatch',{})).status,409);
 assert.equal((await change('reopen',{reason:'Revisão'})).status,409);
 assert.equal((await change('dispatch_void',{reason:'Correção do registro'})).status,200);
 assert.equal((await change('fund',{fund:60000})).status,200);assert.equal(s.fund,60000);assert.equal(s.fundPhysical,50000);assert.equal(s.fundDiff,-10000);assert.equal(s.storeFund,60000);assert.equal(s.expected,35000);
 const next=(await req('state',undefined,'&start=2026-12-14&end=2026-12-20')).data;assert.equal(next.fund,60000);assert.equal((await req('record',{...r,date:'2026-12-19',start:'2026-12-14',end:'2026-12-20',version:next.version})).status,409);
 assert.equal((await change('reopen',{reason:'Revisão'})).status,200);assert.equal(s.fund,60000);assert.equal(s.movementCounts,null);
 assert.equal((await change('void',{id,reason:'Erro'})).status,200);assert.equal(s.movement,20000);
 assert.equal((await change('record',{...r,date:'2026-12-19',pdv:'006',amount:0})).status,200);
 assert.equal((await change('record',{...r,date:'2026-12-20'})).status,400);
 assert((await req('history')).data.length>=1);assert.equal((await req('fund_history')).data.length,1);assert.equal((await req('state',undefined,'&start=2026-12-20&end=2026-12-01')).status,400);
 }finally{server.close()}
});
