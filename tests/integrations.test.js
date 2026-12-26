import test from 'node:test';
import assert from 'node:assert/strict';
import {capabilities,pushPrefs,validateSubscription,documentInput,pushReasons} from '../lib/integrations.js';
import {fromWeeks} from '../lib/ledger.js';
test('integrações são desativadas sem configuração e preferências são normalizadas',()=>{
 assert.deepEqual(capabilities({}),{drive:false,sheets:false,push:false,schedule:false});
 const p=pushPrefs({receipt:true,interval:1,daily:'true'});assert.equal(p.receipt,true);assert.equal(p.daily,false);assert.equal(p.fund,false);assert.equal(p.interval,5);assert.equal(p.dailyTime,'00:00');assert.equal(p.duplicate,false);
});
test('push valida endpoints permitidos e chaves, bloqueia hosts internos',()=>{
 const keys={p256dh:Buffer.alloc(65,4).toString('base64url'),auth:Buffer.alloc(16,1).toString('base64url')};
 assert.equal(validateSubscription({subscription:{endpoint:'https://fcm.googleapis.com/fcm/send/test',keys}}).endpoint,'https://fcm.googleapis.com/fcm/send/test');
 for(const endpoint of ['http://fcm.googleapis.com/x','https://127.0.0.1/x','https://fcm.googleapis.com.evil.test/x','https://fcm.googleapis.com:123/x'])assert.throws(()=>validateSubscription({subscription:{endpoint,keys}}));
});
test('documento aceita conteúdo PDF e recusa formato falso',()=>{
 const d={kind:'prosegur',start:'2026-12-06',end:'2026-12-19',mime:'application/pdf',data:Buffer.from('%PDF-1.7').toString('base64')};
 assert.equal(documentInput(d).ext,'pdf');assert.throws(()=>documentInput({...d,data:Buffer.from('not a pdf').toString('base64')}));
});
test('alertas dependem de pendência e preferência; não modificam ledger',()=>{
 const l=fromWeeks('0254',[]),before=structuredClone(l);
 assert.deepEqual(pushReasons(l,{receipt:true,daily:true,fund:true},new Date('2026-12-21T22:00:00Z')),['daily','fund']);assert.deepEqual(l,before);
});
