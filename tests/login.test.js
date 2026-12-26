import test from 'node:test';import assert from 'node:assert/strict';
import {readRememberedLogin,saveRememberedLogin} from '../public/login.js';
test('acesso rápido lembra somente matrícula mediante escolha e permite esquecer',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 assert.equal(readRememberedLogin(storage),'');assert.equal(saveRememberedLogin(storage,true,' 00121 '),true);
 assert.equal(readRememberedLogin(storage),'00121');assert.deepEqual([...data.values()],['00121']);
 saveRememberedLogin(storage,false,'00121');assert.equal(readRememberedLogin(storage),'');assert.equal(data.size,0);
});
test('armazenamento indisponível não bloqueia login',()=>{
 const denied={getItem(){throw Error('denied')},setItem(){throw Error('denied')},removeItem(){throw Error('denied')}};
 assert.equal(readRememberedLogin(denied),'');assert.equal(saveRememberedLogin(denied,true,'121'),false);
});
