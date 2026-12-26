import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {cents} from '../public/core.js';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
function moneyLogic(){
 const from=source.indexOf('// Digitação numérica:');
 const to=source.indexOf('const moneyBefore=',from);
 return vm.runInNewContext(source.slice(from,to)+'\n({formatMoneyDigits,formatMoneyInput,editMoney})');
}
test('máscara de dinheiro: digitação em centavos inteiros, vírgula manual e ponto decimal',()=>{
 const {editMoney,formatMoneyInput}=moneyLogic();
 for(const [typed,expected] of [['115036','1.150,36'],['1000','10,00'],['100','1,00'],['1','0,01'],['0','0,00'],['1150,36','1.150,36'],['998,50','998,50'],['10.00','10,00']]){
  let value='',mode='auto';
  for(const data of typed){const result=editMoney(value,mode,value.length,value.length,'insertText',data);assert.ok(result);({next:value,mode}=result)}
  assert.equal(value,expected);
  assert.equal(cents(formatMoneyInput(value,true)),cents(expected));
 }
 assert.equal(formatMoneyInput('998,5',true),'998,50');
});
test('máscara: seleção integral, apagar dígitos, limite de centavos e valor salvo',()=>{
 const {editMoney}=moneyLogic();
 assert.equal(editMoney('1.150,36','auto',8,8,'deleteContentBackward').next,'115,03');
 assert.equal(editMoney('0,01','auto',4,4,'deleteContentBackward').next,'');
 assert.equal(editMoney('480,00','manual',0,6,'insertText','1000').next,'10,00');
 assert.equal(editMoney('998,50','manual',6,6,'insertText','1'),null);
 assert.equal(editMoney('998,50','manual',4,4,'deleteContentBackward').next,'998,50');
});
function navLogic(){
 const from=source.indexOf('// Um único par de entradas');
 const to=source.indexOf("$('homePage').onclick",from);
 const elements=new Map(), listeners={};
 const element=id=>{if(!elements.has(id))elements.set(id,{open:false,hidden:true,value:'',focus(){},querySelectorAll(){return []},classList:{contains(){return false}}});return elements.get(id)};
 const paths=[],events=[];let historyState=null,pushes=0,action=false,draft=false,confirm=true;
 const history={get state(){return historyState},replaceState(s){historyState=s},pushState(s){historyState=s;pushes++}};
 const ctx={session:{},busy:false,quickSubmitting:false,reminderSaving:false,editing:null,page:'dashboard',pageTrail:[],wizardStep:0,focusKind:null,mobileMenu:{matches:true},$:element,window:{history,addEventListener(n,fn){listeners[n]=fn}},document:{querySelector(){return null},addEventListener(){}},actionOpen:()=>action,cancelAction:()=>{action=false;events.push('cancel')},closeShareCenter:()=>{element('shareCenter').open=false},closeGlobalSearch:()=>{element('globalSearch').open=false},closeQuick:()=>{element('quickDialog').open=false;events.push('quick')},closeWizard(){},closeReceipt(){},dismissReminder(){},closeNotifications(){},renderWizard(){},toast(){},setFloating(){element('floatingMenu').hidden=true;events.push('floating')},setMenu(){events.push('menu')},exitFocus(){ctx.focusKind=null},setPeriodExpanded(){element('periodForm').hidden=true},askConfirm:async()=>{events.push('confirm');return confirm},navigate(p){ctx.page=p;paths.push(p)}};
 vm.createContext(ctx);vm.runInContext(source.slice(from,to)+'\nthis.back=appBack;this.arm=armBackGuard;',ctx);
 return {ctx,element,paths,events,listeners,history,pushes:()=>pushes,confirm:v=>confirm=v};
}
test('voltar: reativa a proteção, fecha camada antes de navegar e mantém formulário',async()=>{
 const n=navLogic(),c=n.ctx;c.arm();c.arm();assert.equal(n.pushes(),1);
 c.page='history';c.pageTrail=['dashboard','register'];
 n.element('quickDialog').open=true;await c.back();assert.equal(c.page,'history');assert.deepEqual(n.events,['quick']);
 await c.back();assert.equal(c.page,'register');n.element('pdv').value='121';n.confirm(false);
 await c.back();assert.equal(c.page,'register');n.confirm(true);await c.back();assert.equal(c.page,'dashboard');assert.equal(n.element('pdv').value,'121');
 await c.back();assert.equal(c.page,'dashboard');
 n.history.replaceState({ft360BackV1:'base'});n.listeners.popstate();assert.equal(n.pushes(),2);
});
