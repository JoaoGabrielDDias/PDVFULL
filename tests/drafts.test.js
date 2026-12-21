import test from 'node:test';
import assert from 'node:assert/strict';
import {fromWeeks,view,updateLedger} from '../lib/ledger.js';
import {validateDraft} from '../lib/drafts.js';
test('rascunho não muda ledger e exige mesma versão e intervalo aberto',()=>{
 const l=fromWeeks('0254',[]),start='2026-12-20',end='2026-12-21',counts=Array(13).fill(0);
 const b={kind:'total',start,end,version:l.version,counts,reason:'rascunho'};
 const before=structuredClone(l);assert.equal(validateDraft(l,b,'demo').reason,'rascunho');assert.deepEqual(l,before);
 assert.throws(()=>validateDraft(l,{...b,version:99},'demo'),/mudaram/);
 assert.throws(()=>validateDraft(l,{...b,kind:'fund',counts:[...Array(12).fill(0),1]},'demo'),/0,05/);
 updateLedger(l,start,end,'movement_count',{counts,version:l.version},'demo');
 updateLedger(l,start,end,'close',{version:l.version},'demo');
 assert.throws(()=>validateDraft(l,{...b,version:l.version},'demo'),/encerrado/);
 assert.equal(view(l,start,end).fund,48000);
});
