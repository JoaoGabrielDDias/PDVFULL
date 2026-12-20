import test from 'node:test';import assert from 'node:assert/strict';import {cents,weekOf,totals,countTotal,extract,DEN,samePDV,combineReads,extractOCRData,receiptTargets} from '../lib/core.js';
test('centavos exatos e entradas inválidas',()=>{assert.equal(cents('1.234,56'),123456);assert.equal(cents('0,01'),1);assert.throws(()=>cents('1.23'));assert.throws(()=>cents('-1'));});
test('segunda a domingo',()=>{assert.equal(weekOf('2026-12-20'),'2026-12-14');assert.equal(weekOf('2026-12-21'),'2026-12-21');assert.throws(()=>weekOf('2026-02-30'))});
test('soma diária e acumulado por PDV, incluindo cancelado',()=>{const r=[{date:'2026-12-14',time:'15:00',pdv:'1',amount:10000},{date:'2026-12-15',time:'15:00',pdv:'1',amount:20000},{date:'2026-12-15',time:'15:00',pdv:'2',amount:5000},{date:'2026-12-16',time:'15:00',pdv:'1',amount:90000,voided:true}];assert.equal(totals(r,'daily'),35000);assert.equal(totals(r,'progressive'),25000)});
test('contador de todos os tipos',()=>{assert.equal(countTotal(DEN.map(()=>1)),38891);assert.throws(()=>countTotal([1]));assert.throws(()=>countTotal(DEN.map(()=>-1)))});
test('OCR prioriza campo certo, não total de vendas',()=>{const a=extract('DATA 19/12/2026\nPDV: 003\nCOO: 123\nTOTAL VENDAS 9.999,99\nTOTAL ACUMULADO 900,00\nVALOR CALCULADO R$ 1.200,50');assert.equal(a.amount,120050);assert.equal(a.date,'2026-12-19');assert.equal(a.pdv,'003');assert.equal(a.doc,undefined);assert.equal(extract('VALOR CALCULADO\nR$ 9,99').amount,999);assert.equal(extract('TOTAL VENDAS 900,00').amount,null);assert.equal(extract('VALOR CALCULADO 10,00 20,00').amount,null)});

test('OCR reconhece zero real, variações calculadas e campos quebrados',()=>{
for(const text of ['PDV: 003\nSOMA CALCULADA 0,00','PDV Nº 003\nVALOR CALCULADO R$ 0,00','PDV 003\nSALDO CALCULADO\n0,00','PDV: 003\nVALOR\nCALCULADO 0','PDV 003\nVALOR CALCULADO ZERADO','PDV 003\nCALCULAD0 0.00']){const r=extract(text);assert.equal(r.pdv,'003',text);assert.equal(r.amount,0,text)}
assert.equal(extract('PDV 17\nSOMA CALCULADA R$ 1.234,56').amount,123456)
assert.equal(extract('PDV 17\nTOTAL CALCULADO 100.50').amount,10050)
assert.equal(extract('PDV 17\nVALOR CALCULADO 0,00\nTOTAL ACUMULADO 500,00').amount,0)
});
test('OCR nunca trata ausência como zero, nem usa outro total',()=>{
for(const s of ['TOTAL ACUMULADO 0,00','TOTAL VENDAS 500,00','VALOR CALCULADO\nTOTAL VENDAS 150,00','VALOR CALCULADO -10,00','VALOR CALCULADO 1.000','VALOR CALCULADO\nIMPOSTO CALCULADO 30,00','NAO CALCULADO 0,00'])assert.equal(extract(s).amount,null,s)
assert.equal(extract('SOMA CALCULADA 0,00\nVALOR CALCULADO 10,00').ambiguous,true)
assert.equal(extract('PDV 3\nPDV 4\nVALOR CALCULADO 0,00').pdvAmbiguous,true)
assert.equal(extract('CAIXA 3\nVALOR CALCULADO 10,00').pdv,'')
assert.equal(extract('PDV 3\nPDV 003\nVALOR CALCULADO 10,00').pdv,'3')
assert(samePDV('003','3'))
});
test('anotação curta no papel, valores inteiros e rótulos separados',()=>{
 for(const [s,amount,pdv] of [['CALCULADO 120\nPDV 7',12000,'7'],['calculada R$ 12,5\np.d.v. 003',1250,'003'],['C A L C U L A D O 180,50\nP D V 006',18050,'006'],['CALCU1AD0 12,00 PDV 008',1200,'008'],['CALCULADO\n150\nPDV\n004',15000,'004'],['CALCULADO 1 250,00\nPDV 004',125000,'004']]){const x=extract(s);assert.equal(x.amount,amount,s);assert.equal(x.pdv,pdv,s)}
 assert.equal(extract('CALCULADO 120\nPDV 7').whole,true);
 assert.equal(extract('CALCULADO\nTOTAL VENDAS 120,00\nPDV 7').amount,null);
 assert.equal(extract('IMPOSTO CALCULADO R$ 100,00\nPDV 7').amount,null);
});
test('consenso não escolhe valor conflitante nem PDV conflitante',()=>{
 const a=extract('CALCULADO 100,00\nPDV 003'),b=extract('CALCULADO 100,00\nPDV 3'),c=extract('CALCULADO 150,00\nPDV 004');
 assert.equal(combineReads([a,b]).amount,10000);assert.equal(combineReads([a,b]).pdv,'003');
 assert.equal(combineReads([a,c]).amount,null);assert.equal(combineReads([a,c]).pdv,'');
 const x=combineReads([extract('CALCULADO 0\nPDV 5'),extract('')]);assert.equal(x.amount,0);assert(x.review.length>0);
});

test('comprovante térmico: usa dinheiro calculado, inclusive zero, e separa vale e anulação',()=>{
 const receipt=(a)=>['FECHAMENTO X','CONFERENCIA CEGA','DATA MOV: 03/02/2025    PDV....: 037','HORA: 18:42:03','DINHEIRO INFORMADO........: 90,00','DINHEIRO CALCULADO........:'+a,'DIVERGENCIA.......: 0,00','DINHEIRO MALOTE FECHAMENTO....: 90,00','VALE TROCA CALCULADO....: 8.700,00','ANULA VENDA ONLINE CALCULADO....: 0,00','PDV....: 037'].join('\n');
 const a=extract('EMISSAO 04/02/2025 09:00\n'+receipt('78,50'));
 assert.equal(a.amount,7850);assert.equal(a.label,'DINHEIRO CALCULADO');assert.equal(a.pdv,'037');assert.equal(a.date,'2025-02-03');assert.equal(a.time,'18:42');
 assert.equal(extract(receipt('0,00')).amount,0);
 assert.equal(extract(receipt('')).amount,null);
 assert.equal(extract('FECHAMENTO X\nDINHEIRO CALCULADO\n90,00\nVALE TROCA CALCULADO 0,00').amount,null);
 assert.equal(extract('DINHEIRO INFORMADO 90,00\nCALCULADO 500,00').amount,null);
 assert.equal(extract('VALE TROCA CALCULADO 500,00').amount,null);
 assert.equal(extract('D1NHEIR0 CALCULAD0....: 11,25').amount,1125);
 assert.equal(combineReads([extract(receipt('78,50')),extract('CALCULADO 500,00')]).amount,7850);
 assert.equal(combineReads([extract(receipt('')),extract('CALCULADO 500,00')]).amount,null);
 assert.equal(combineReads([extract(receipt('78,50')),extract(receipt('0,00'))]).amount,null);
});
test('OCR reúne colunas pela posição sem confundir linhas de valores',()=>{
 const word=(text,x,y,width=45)=>({text,bbox:{x0:x,x1:x+width,y0:y,y1:y+16}});
 const lines=[{words:[word('DINHEIRO',10,20,80),word('INFORMADO',110,20,100)]},{words:[word('DINHEIRO',10,44,80),word('CALCULADO',110,44,100)]},{words:[word('VALE',10,68),word('TROCA',65,68),word('CALCULADO',120,68,100)]},{words:[word('90,00',380,20)]},{words:[word('78,50',380,44)]},{words:[word('500,00',380,68)]},{words:[word('PDV',10,92),word('037',380,92)]}];
 const data={text:'DINHEIRO INFORMADO\nDINHEIRO CALCULADO\nVALE TROCA CALCULADO\n90,00\n78,50\n500,00\nPDV....: 037',blocks:[{paragraphs:[{lines}]}]};
 const x=extractOCRData(data);assert.equal(x.amount,7850);assert.equal(x.pdv,'037');
 assert.equal(extractOCRData({...data,text:'DINHEIRO CALCULADO 90,00'}).amount,null);
});

test('pontilhado degradado tolera ruído isolado sem inventar centavos',()=>{
 assert.equal(extract('DINHEIRO CALCULADO... o. 78,50').amount,7850);
 assert.equal(extract('DINHEIRO CALCULADO... OUTRO 78,50').amount,null);
 assert.equal(extract('DINHEIRO CALCULADO... 78,50 90,00').amount,null);
 const box={x0:150,y0:10,x1:200,y1:25};
 const words=[{text:'DINHEIRO',bbox:box},{text:'CALCULADO...',bbox:box},{text:'78,50',bbox:box}];
 const pdv=[{text:'PDV...',bbox:box},{text:'037',bbox:box}];
 assert.deepEqual(receiptTargets([{paragraphs:[{lines:[{text:'DINHEIRO CALCULADO... 78,50',words},{text:'PDV... 037',words:pdv}]}]}]),{amount:box,pdv:box});
});
