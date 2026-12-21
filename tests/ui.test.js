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

import {closingReadiness,receiptData,validateRestoredDraft} from '../public/ui.js';
test('assistente exige conferência salva, justificativa e ciclo aberto',()=>{
 const s={...state,version:1,movementCounts:[1],movementDiff:10,countReason:''};
 assert.deepEqual(closingReadiness(s,{today:'2026-12-21'}),{allowed:true,counted:true,justified:false});
 assert.equal(closingReadiness({...s,countReason:'Revisado'},{today:'2026-12-21'}).justified,true);
 assert.equal(closingReadiness(s,{dirty:true,today:'2026-12-21'}).counted,false);
 assert.equal(closingReadiness({...s,closed:true},{today:'2026-12-21'}).allowed,false);
});
test('comprovante diferencia saldo físico de retirada e não presume envio',()=>{
 const s={...state,closed:true,expected:10000,movementPhysical:10001,movementDiff:1};
 assert.equal(receiptData(s).withdrawn,null);
 assert.equal(receiptData({...s,dispatch:{amount:10001,reference:'M1'}}).withdrawn,10001);
 assert.equal(receiptData({...s,dispatch:{amount:10001,voided:true}}).withdrawn,null);
 assert.throws(()=>receiptData({...s,closed:false}),/encerrado/);
});
test('rascunho sincronizado valida versão, período e tipo',()=>{
 const s={...state,version:8},d={kind:'total',start:s.start,end:s.end,version:8,counts:Array(13).fill(0)};
 assert.equal(validateRestoredDraft(d,s,'total'),d);
 assert.throws(()=>validateRestoredDraft({...d,version:7},s,'total'),/anterior/);
 assert.throws(()=>validateRestoredDraft({...d,start:'2026-12-19'},s,'total'),/outro período/);
 assert.throws(()=>validateRestoredDraft({...d,kind:'fund',counts:[...Array(12).fill(0),1]},s,'fund'),/inválido/);
});

import {withdrawalActions,withdrawalShareText,CORPORATE_WITHDRAWAL_FORM} from '../public/ui.js';
test('ações da retirada só liberam formulário após retirada ativa e movimento encerrado',()=>{
 const s={...state,closed:true,expected:10000,movementPhysical:10001,movementDiff:1};
 assert.deepEqual(withdrawalActions(s),{whatsapp:true,form:false});
 assert.equal(withdrawalActions({...s,dispatch:{amount:10001}}).form,true);
 assert.equal(withdrawalActions({...s,dispatch:{amount:10001,voided:true}}).form,false);
 assert.equal(withdrawalActions({...s,closed:false}).whatsapp,false);
 const message=withdrawalShareText(s,'0254');
 assert.match(message,/Retirada: Não registrada/);
 assert.match(message,/não substitui o comprovante original/);
 assert.match(withdrawalShareText({...s,dispatch:{amount:10001,reference:'M1'}},'0254'),/Referência: M1/);
 assert.equal(new URL(CORPORATE_WITHDRAWAL_FORM).hostname,'docs.google.com');
});
test('Prosegur abre diretamente o formulário sem modal intermediário',async()=>{
 const {readFile}=await import('node:fs/promises');
 const app=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
 const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
 assert.match(app,/window\.open\(CORPORATE_WITHDRAWAL_FORM,'_blank','noopener,noreferrer'\)/);
 assert.doesNotMatch(app,/prosegurDialog|prepareAttachment/);
 assert.doesNotMatch(html,/id="prosegurDialog"/);
 assert.equal(CORPORATE_WITHDRAWAL_FORM,'https://docs.google.com/forms/d/e/1FAIpQLSdMb0HMBEL5IQbJ8F_HS1n4BbxicaaYEcG6OmB_oxaCevFu9Q/viewform');
});

import {reminderDue,REMINDER_DELAY,movementSteps} from '../public/ui.js';
test('lembrete começa segunda em horário de São Paulo e respeita adiamento de 5h',()=>{
 const r={at:'2026-12-19T20:00:00Z'};
 const monday=Date.parse('2026-12-21T03:00:00Z');
 assert.equal(reminderDue(r,monday-1),false);
 assert.equal(reminderDue(r,monday),true);
 assert.equal(reminderDue(r,monday+REMINDER_DELAY-1,monday+REMINDER_DELAY),false);
 assert.equal(reminderDue(r,monday+REMINDER_DELAY,monday+REMINDER_DELAY),true);
 assert.equal(reminderDue(r,Date.parse('2026-12-22T14:00:00Z')),true);
});
test('linha do tempo e notificações distinguem retirada de confirmação',()=>{
 const r={start:'2026-12-06',end:'2026-12-19',key:'old',amount:100,at:'2026-12-19T20:00:00Z'};
 const m={records:2,closed:true,movementPhysical:100,dispatch:{amount:100}};
 assert.equal(movementSteps(m).filter(s=>s.done).length,3);
 assert.equal(movementSteps({...m,dispatch:{...m.dispatch,receiptConfirmedAt:'2026-12-21'}}).filter(s=>s.done).length,4);
 assert.equal(notificationItems({...state,pendingReceipts:[r]},true).filter(n=>n.destination==='receipt').length,1);
});
