import test from 'node:test';import assert from 'node:assert/strict';import {cents,weekOf,totals,countTotal,DEN,samePDV} from '../lib/core.js';
test('centavos exatos e entradas inválidas',()=>{assert.equal(cents('1.234,56'),123456);assert.equal(cents('0,01'),1);assert.throws(()=>cents('1.23'));assert.throws(()=>cents('-1'));});
test('segunda a domingo',()=>{assert.equal(weekOf('2026-12-20'),'2026-12-14');assert.equal(weekOf('2026-12-21'),'2026-12-21');assert.throws(()=>weekOf('2026-02-30'))});
test('soma diária e acumulado por PDV, incluindo cancelado',()=>{const r=[{date:'2026-12-14',time:'15:00',pdv:'1',amount:10000},{date:'2026-12-15',time:'15:00',pdv:'1',amount:20000},{date:'2026-12-15',time:'15:00',pdv:'2',amount:5000},{date:'2026-12-16',time:'15:00',pdv:'1',amount:90000,voided:true}];assert.equal(totals(r,'daily'),35000);assert.equal(totals(r,'progressive'),25000)});
test('contador de todos os tipos',()=>{assert.equal(countTotal(DEN.map(()=>1)),38891);assert.throws(()=>countTotal([1]));assert.throws(()=>countTotal(DEN.map(()=>-1)))});

test('ranking respeita soma diária e último acumulado e ignora cancelamentos',async()=>{
 const {rankPDVs}=await import('../lib/core.js');const r=[{pdv:'001',date:'2025-01-01',time:'12:00',amount:100},{pdv:'1',date:'2025-01-02',time:'12:00',amount:200},{pdv:'2',date:'2025-01-02',time:'12:00',amount:250},{pdv:'3',date:'2025-01-02',time:'12:00',amount:999,voided:true}];
 assert.deepEqual(rankPDVs(r,'daily').map(x=>x.amount),[300,250]);assert.deepEqual(rankPDVs(r,'progressive').map(x=>x.amount),[250,200]);assert.equal(rankPDVs(r,'daily')[0].quantity,2);
});
test('sugestão de fundo usa troco e respeita centavos representáveis',async()=>{
 const {suggestFund,countTotal}=await import('../lib/core.js');
 for(const n of [0,5,48000,50000,48001,1000000]){const s=suggestFund(n);assert.equal(s.total+s.remaining,n);assert.equal(countTotal(s.counts),s.total);assert.equal(s.counts.at(-1),0);assert(s.remaining<5)}
});
