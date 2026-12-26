import test from 'node:test';
import assert from 'node:assert/strict';
import {fromWeeks,view,updateLedger} from '../lib/ledger.js';
import {smartFacts} from '../lib/smart.js';
import {smartPrefs,smartItems,operationalHealth,leadershipSummary} from '../public/smart.js';
import {pushReasons} from '../lib/integrations.js';
const now=new Date('2026-12-26T23:30:00Z'); // 20h30 em São Paulo
const row=(id,date,pdv,amount,voided=false)=>({id,date,pdv,amount,voided,time:'21:00'});
test('alertas respeitam horário, PDVs configurados e normalização; dia vazio não presume operação',()=>{
 const l=fromWeeks('0254',[]);l.records.push(row('1','2026-12-26','0121',10000));
 const f=smartFacts(l,now),prefs=smartPrefs({expectedPDVs:'121, 122',dailyTime:'21:00'});
 assert.deepEqual(f.todayPDVs,['121']);
 assert.equal(smartItems(f,prefs,now).some(x=>x.category==='daily'),false);
 const later=new Date('2026-12-27T00:30:00Z'),items=smartItems(f,prefs,later);
 assert.ok(items.some(x=>x.key.includes('pdv:')&&x.detail.includes('122')&&!x.detail.includes('121')));
 assert.ok(!smartItems(f,{...prefs,daily:false},later).some(x=>x.category==='daily'));
 assert.equal(smartPrefs({interval:24,fundDays:14}).interval,24);
 assert.equal(smartPrefs({expectedPDVs:'121,0121,abc'}).expectedPDVs.join(','),'121');
});
test('pausa global dos valores atípicos mantém repetição, fundo e ciclo sem alterar ledger',()=>{
 const l=fromWeeks('0254',[]);
 for(let i=0;i<5;i++)l.records.push(row('prev'+i,'2026-12-'+String(10+i).padStart(2,'0'),'121',10000));
 l.records.push(row('high','2026-12-26','0121',35000),row('rep','2026-12-26','121',35000),row('cancel','2026-12-26','121',35000,true),row('z1','2026-12-26','122',0),row('z2','2026-12-26','122',0));
 l.fundEntries=[{id:'a',at:'2026-12-01T12:00:00Z',target:48000,counts:[2,0,0,0,0,0,0,0,0,0,0,0,0]},{id:'b',at:'2026-12-02T12:00:00Z',target:48000,counts:[2,0,0,0,0,0,0,0,0,0,0,0,0]}];
 const before=structuredClone(l),f=smartFacts(l,now),items=smartItems(f,{fundDays:7,dailyTime:'20:00'},now);
 assert.equal(f.duplicates.length,1);assert.equal(f.duplicates[0].count,2);
 assert.equal(f.outliers.length,0);assert.equal(smartPrefs({outlier:true}).outlier,false);
 for(const k of ['duplicate','fund','cycle'])assert.ok(items.some(x=>x.category===k),k);
 assert.ok(!smartItems({...f,outliers:[{id:'old',pdv:'121',date:'2026-12-26',amount:35000,median:10000,samples:5}]},{outlier:true},now).some(x=>x.category==='outlier'));
 assert.deepEqual(l,before);
 l.periods['2026-12-10_2026-12-26']={start:'2026-12-10',end:'2026-12-26',mode:'progressive',closed:false};
 assert.equal(smartFacts(l,now).outliers.length,0);
});
test('saúde operacional não penaliza retirada futura nem confunde fundo com movimento',()=>{
 const s={start:'2026-12-20',end:'2026-12-26',closed:false,records:[row('a','2026-12-26','121',10000)],movement:10000,expected:10000,movementPhysical:10000,movementDiff:0,fund:48000,fundPhysical:48000,fundDiff:0};
 const h=operationalHealth(s);assert.equal(h.total,3);assert.equal(h.done,3);assert.equal(h.percent,100);
 const closed={...s,closed:true};assert.equal(operationalHealth(closed).percent,60);
 const confirmed={...closed,dispatch:{amount:10000,receiptConfirmedAt:'2026-12-26T15:00:00Z'}};assert.equal(operationalHealth(confirmed).percent,100);
 const summary=leadershipSummary(confirmed,'0254');assert.match(summary,/Total das X: R\$\s100,00/);assert.match(summary,/Fundo esperado: R\$\s480,00/);assert.match(summary,/Envio confirmado manualmente/);
});
test('alertas push respeitam categorias e lista de PDVs e não escrevem dados',()=>{
 const l=fromWeeks('0254',[]);const before=structuredClone(l);
 const late=new Date('2026-12-27T00:30:00Z');
 assert.deepEqual(pushReasons(l,{daily:true,dailyTime:'21:00'},late),['daily']);
 assert.deepEqual(pushReasons(l,{daily:true,dailyTime:'22:00'},late),[]);
 assert.deepEqual(l,before);
});
test('retirada de ciclo encerrado aparece até registrar retirada, inclusive com fundo separado',()=>{
 const l=fromWeeks('0254',[]),start='2026-12-20',end='2026-12-26';
 const update=(action,b)=>updateLedger(l,start,end,action,{...b,version:l.version},'demo','2026-12-26T20:00:00Z');
 update('record',{pdv:'121',date:end,time:'10:00',amount:10000});
 const counts=Array(13).fill(0);counts[1]=1;update('movement_count',{counts});update('close',{});
 assert.equal(smartFacts(l,now).withdrawals.length,1);
 update('dispatch',{reference:'teste'});assert.equal(smartFacts(l,now).withdrawals.length,0);
});
