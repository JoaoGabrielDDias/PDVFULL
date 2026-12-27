import {AUDIT_ACTIONS,describeAudit,auditMoney,auditDelta,auditTone,auditDay,auditDateTime,auditReadable,filterAudit,auditSummary} from './audit.js?v=3.2.2';
import {readRememberedLogin,saveRememberedLogin} from './login.js?v=3.2.1';
import {smartPrefs,smartItems,baseAlertCategory,operationalHealth,leadershipSummary,SMART_TYPES} from './smart.js?v=3.2.1';
import {DEN,money,cents,weekOf,addDays,totals,countTotal,samePDV,validDate,suggestFund} from './core.js?v=3.1';
import {notificationItems,filterCashRecords,validateQuickRecord,closingReadiness,receiptData,validateRestoredDraft,withdrawalActions,withdrawalShareText,CORPORATE_WITHDRAWAL_FORM,reminderDue,REMINDER_DELAY,movementSteps} from './ui.js?v=3.1';
const $=id=>document.getElementById(id), esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const dateLabel=s=>s.split('-').reverse().join('/');
let start=weekOf(today()),end=addDays(start,6),state,session,automatic=true,loadedDay='',historyData=[],page='dashboard',pageTrail=[],chart,counts=DEN.map(()=>0),fundCounts=DEN.map(()=>0),dirtyTotal=false,dirtyFund=false,editing=null,busy=false,installEvent,toastTimer;
const nowTime=()=>new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
const actionNames={record:'Registro X',edit:'Correção',fund:'Fundo de caixa',void:'Cancelamento',settings:'Configuração',count:'Conferência antiga',movement_count:'Conferência do movimento',dispatch:'Retirada registrada',dispatch_void:'Cancelamento da retirada',dispatch_confirm:'Envio de comprovante confirmado',fund_count:'Conferência do fundo',close:'Fechamento',reopen:'Reabertura'};
// Digitação numérica: os dois últimos dígitos são centavos.
// Ao usar a vírgula explicitamente, muda para entrada em reais com centavos.
function formatMoneyInput(raw,complete=false){
 const plain=String(raw).replace(/\./g,'');
 if(!/^\d*(?:,\d{0,2})?$/.test(plain))return null;
 if(!plain)return '';
 const [whole,fraction]=plain.split(',');
 const reais=(whole.replace(/^0+(?=\d)/,'')||'0').replace(/\B(?=(\d{3})+(?!\d))/g,'.');
 return reais+(complete?','+(fraction||'').padEnd(2,'0'):fraction===undefined?'':','+fraction);
}
const moneyDigits=raw=>String(raw).replace(/\D/g,'');
function formatMoneyDigits(raw){
 const digits=moneyDigits(raw).replace(/^0+(?=\d)/,'');
 if(!digits)return '';
 const padded=digits.padStart(3,'0');
 return formatMoneyInput(padded.slice(0,-2)+','+padded.slice(-2),true);
}
const fmtInput=n=>formatMoneyDigits(String(n));
const moneyFields='#amount,#quickAmount,#fundAmount,#adjustAmount,.batch-amount';
const inputRaw=raw=>String(raw).replace(/,$/,',00');
const inputCents=raw=>cents(inputRaw(raw));
const moneyEdits=new WeakMap(), syntheticMoneyInput=new WeakSet();
const moneyMode=field=>{const saved=moneyEdits.get(field);return saved?.value===field.value?saved.mode:field.value?'manual':'auto'};
function setMoneyInput(field,next,mode,semanticCaret){
 field.value=next;moneyEdits.set(field,{value:next,mode:next?mode:'auto'});
 if(semanticCaret!==undefined){
  let i=0,count=0;while(i<next.length&&count<semanticCaret){if(next[i]!=='.')count++;i++}
  field.setSelectionRange(i,i);
 }
}
function editMoney(value,mode,start,end,type,data=''){
 const all=start===0&&end===value.length;
 if(all&&/^(insert|delete)/.test(type))mode='auto';
 if(type==='insertText'&&(data===','||data==='.')){
  if(mode==='auto'){
   const digits=all?'':moneyDigits(value.slice(0,start)).replace(/^0+(?=\d)/,'');
   const next=formatMoneyInput((digits||'0')+',');
   return {next,mode:'manual',caret:next.replace(/\./g,'').length};
  }
  data=',';
 }
 if(mode==='auto'){
  let left=moneyDigits(value.slice(0,start)),right=moneyDigits(value.slice(end));
  if(type.startsWith('delete')){
   if(start===end&&type==='deleteContentBackward')left=left.slice(0,-1);
   else if(start===end&&type==='deleteContentForward')right=right.slice(1);
   const digits=left+right;
   const next=digits.replace(/0/g,'')?formatMoneyDigits(digits):'';
   return {next,mode:'auto',caret:next.replace(/\./g,'').length};
  }
  if(!/^\d+$/.test(data))return null;
  const next=formatMoneyDigits(left+data+right);
  const caret=Math.max(0,next.replace(/\D/g,'').length-right.length);
  // Ao digitar no final, mantenha o cursor no final (incluindo a vírgula).
  return {next,mode:'auto',caret:right.length?caret+(caret>moneyDigits(next).length-2?1:0):next.replace(/\./g,'').length};
 }
 let raw=value;
 if(type.startsWith('delete')){
  if(start===end&&type==='deleteContentBackward')start=Math.max(0,start-1);
  else if(start===end&&type==='deleteContentForward')end=Math.min(value.length,end+1);
  // Não transforme centavos existentes em reais ao apagar só a vírgula.
  if(value.slice(start,end)===','&&value.slice(end).length){return {next:value,mode:'manual',caret:value.slice(0,start).replace(/\./g,'').length}}
  raw=value.slice(0,start)+value.slice(end);data='';
 }else{
  if(!/^[\d,]+$/.test(data))return null;
  if(data===','&&value.includes(',')&&!(start<=value.indexOf(',')&&end>value.indexOf(','))){
   return {next:value,mode:'manual',caret:value.slice(0,value.indexOf(',')+1).replace(/\./g,'').length};
  }
  raw=value.slice(0,start)+data+value.slice(end);
 }
 const next=formatMoneyInput(raw);
 if(next===null)return null;
 const caret=raw.slice(0,start+data.length).replace(/\./g,'').length+(raw.startsWith(',')?1:0);
 return {next,mode:'manual',caret};
}
function emitMoneyInput(field,result){
 setMoneyInput(field,result.next,result.mode,result.caret);
 syntheticMoneyInput.add(field);
 try{field.dispatchEvent(new Event('input',{bubbles:true}))}finally{syntheticMoneyInput.delete(field)}
}
const moneyBefore=new WeakMap();
document.addEventListener('focusin',e=>{
 const field=e.target;if(field.matches?.(moneyFields))moneyEdits.set(field,{value:field.value,mode:moneyMode(field)});
},true);
document.addEventListener('beforeinput',e=>{
 const field=e.target;if(!field.matches?.(moneyFields)||e.isComposing)return;
 const type=e.inputType||'',data=e.data||'',mode=moneyMode(field);
 const start=field.selectionStart??field.value.length,end=field.selectionEnd??start;
 moneyBefore.set(field,{value:field.value,mode,start,end,type,data});
 if(!e.cancelable||!(type==='insertText'||['deleteContentBackward','deleteContentForward','deleteByCut'].includes(type)))return;
 const result=editMoney(field.value,mode,start,end,type,data);
 e.preventDefault();moneyBefore.delete(field);if(result)emitMoneyInput(field,result);
},true);
document.addEventListener('input',e=>{
 const field=e.target;if(!field.matches?.(moneyFields)||e.isComposing||syntheticMoneyInput.has(field))return;
 const before=moneyBefore.get(field);moneyBefore.delete(field);
 if(before&&['insertText','deleteContentBackward','deleteContentForward','deleteByCut'].includes(before.type)){
  const result=editMoney(before.value,before.mode,before.start,before.end,before.type,before.data);
  if(result)setMoneyInput(field,result.next,result.mode,result.caret);else setMoneyInput(field,before.value,before.mode);
  return;
 }
 const previous=moneyEdits.get(field),mode=previous?.mode||'auto';
 let next=mode==='auto'?formatMoneyDigits(field.value):formatMoneyInput(field.value);
 if(next===null)next=previous?.value||'';
 setMoneyInput(field,next,mode);
},true);
document.addEventListener('focusout',e=>{
 const field=e.target;if(!field.matches?.(moneyFields))return;
 const mode=moneyMode(field),next=formatMoneyInput(field.value,true);
 if(next!==null)setMoneyInput(field,next,mode);
},true);
document.addEventListener('paste',e=>{
 const field=e.target;if(!field.matches?.(moneyFields)||!e.clipboardData)return;
 e.preventDefault();const raw=e.clipboardData.getData('text').trim();
 if(!raw)return;
 try{
  const start=field.selectionStart??field.value.length,end=field.selectionEnd??start;
  if(/^\d+$/.test(raw)){
   const result=editMoney(field.value,moneyMode(field),start,end,'insertText',raw);
   if(!result)throw Error('Use até duas casas decimais.');emitMoneyInput(field,result);
  }else emitMoneyInput(field,{next:fmtInput(cents(raw)),mode:'manual'});
 }catch(err){toast(err.message,'danger')}
},true);
const expected=()=>state.expected;
const diffClass=n=>n===null?'':n>=0?'positive':'negative';
const diffText=n=>n===null?'Não conferido':n===0?'R$ 0,00 · Conciliado':(n>0?'+':'−')+money(Math.abs(n))+(n>0?' · Sobra':' · Falta');
const active=()=>state.records.filter(r=>!r.voided);
const symbols={warning:'!',danger:'×',success:'✓',info:'i'};
const toast=(t,tone='info',title='')=>{clearTimeout(toastTimer);const el=$('toast');el.dataset.tone=tone;$('toastIcon').textContent=symbols[tone];$('toastTitle').textContent=title||({success:'Operação concluída',danger:'Não foi possível concluir',warning:'Atenção',info:'Informação'}[tone]);$('toastText').textContent=t;el.hidden=false;toastTimer=setTimeout(()=>el.hidden=true,5500)};
$('dismissToast').onclick=()=>{$('toast').hidden=true;clearTimeout(toastTimer)};
let modalResolve=null,modalResult=null;
const actionOpen=()=>$('actionDialog').open;
function requestAction({title,message,tone='warning',label='Confirmar',details=[],input=null}){
 if(actionOpen()||modalResolve)return Promise.resolve(null);
 const dlg=$('actionDialog');dlg.dataset.tone=tone;$('actionSymbol').textContent=symbols[tone];$('actionTitle').textContent=title;$('actionMessage').textContent=message;
 $('actionDetails').hidden=!details.length;$('actionDetails').replaceChildren(...details.map(([label,value])=>{const row=document.createElement('div'),a=document.createElement('span'),b=document.createElement('strong');a.textContent=label;b.textContent=value;if(label==='Resultado'&&String(value).startsWith('+'))b.className='positive';if(label==='Resultado'&&String(value).startsWith('−'))b.className='negative';row.append(a,b);return row}));
 $('actionInputWrap').hidden=!input;$('actionInput').required=!!input?.required;$('actionInput').maxLength=input?.maxLength||300;$('actionInput').value='';$('actionInput').setCustomValidity('');$('actionInputLabel').textContent=input?.label||'';
 $('actionConfirm').textContent=label;$('actionConfirm').className=tone==='danger'?'danger-button':'primary';modalResult=null;
 return new Promise(resolve=>{modalResolve=resolve;dlg.showModal();(input?$('actionInput'):$('actionCancel')).focus()});
}
async function askConfirm(message,options={}){return (await requestAction({title:'Confirmar operação',message,...options}))===true}
function askText(message,options={}){return requestAction({title:'Informe a justificativa',message,tone:'warning',label:'Confirmar',...options,input:{label:'Justificativa',required:true,...options.input}})}
function cancelAction(){if(actionOpen())$('actionDialog').close()}
$('actionCancel').onclick=$('actionClose').onclick=cancelAction;
$('actionDialog').addEventListener('cancel',e=>{e.preventDefault();cancelAction()});
$('actionDialog').addEventListener('click',e=>{if(e.target===$('actionDialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)cancelAction()}});
$('actionInput').oninput=()=>$('actionInput').setCustomValidity('');
$('actionForm').onsubmit=e=>{e.preventDefault();const input=$('actionInput'),visible=!$('actionInputWrap').hidden;if(visible&&input.required&&!input.value.trim()){input.setCustomValidity('Preencha a justificativa.');input.reportValidity();return}modalResult=visible?input.value.trim():true;$('actionDialog').close()};
$('actionDialog').addEventListener('close',()=>{const resolve=modalResolve,result=modalResult;modalResolve=null;modalResult=null;resolve?.(result)});
let workingFocus=null,networkStatus='checking';
function setBusy(value,message='Carregando…'){busy=value;paintConnection();$('working').hidden=!value;$('workingText').textContent=message;if(value){workingFocus=document.activeElement;$('app').inert=true}else{$('app').inert=false;if(workingFocus?.isConnected&&!workingFocus.closest('[hidden]')&&!workingFocus.disabled)workingFocus.focus();workingFocus=null}}
function paintConnection(){const status=busy&&networkStatus!=='offline'&&networkStatus!=='error'?'working':networkStatus;const el=$('connectionStatus');el.dataset.state=status;el.textContent=({online:'Servidor acessível',offline:'Sem conexão',error:'Conexão indisponível',checking:'Verificando conexão…',working:'Processando…'})[status]}
function connectionStatus(status){networkStatus=status;paintConnection()}
window.addEventListener('offline',()=>connectionStatus('offline'));window.addEventListener('online',()=>connectionStatus('checking'));
if(!navigator.onLine)connectionStatus('offline');
async function api(action,body,params={}){
 const query=new URLSearchParams({action,...params});let r,d;
 try{r=await fetch('/api/index?'+query,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),credentials:'same-origin'});d=await r.json();connectionStatus(r.status>=500?'error':'online')}
 catch(e){connectionStatus(navigator.onLine?'error':'offline');throw Error('Não foi possível acessar o servidor. Verifique a conexão e consulte os registros antes de tentar novamente.')}
 if(!r.ok){if(r.status===401&&action!=='login'&&action!=='me')showLogin();throw Error(d.error||'Erro na solicitação')}return d
}
function showLogin(){closeShareCenter();integrationState=null;closeGlobalSearch();clearReminder();closeNotifications();closeQuick();setFloating(false);setPrivacy(false);exitFocus();closeWizard();closeReceipt();quickContext='';sessionEntries=[];favoritePDVs=[];historyData=[];$('historyList').replaceChildren();if(mobileMenu.matches)setMenu(false,{focus:false});dirtyTotal=dirtyFund=false;state=null;resetRecord();pageTrail=[];navigate('dashboard',false);$('login').hidden=false;$('app').hidden=true;session=null;clearLoginPassword();restoreLoginUser(false)}
async function enter(s){session=s;armBackGuard();readKeys=loadReadKeys();loadPreferences();loadSmartPrefs();$('login').hidden=true;$('app').hidden=false;$('identity').textContent=s.user+' · Loja '+s.store;$('store').textContent='LOJA '+s.store;$('demoBanner').hidden=!s.demo;await loadAuto();await pollReminders(true)}
function setLoginPasswordVisible(visible){
 const input=$('loginPassword'),button=$('loginTogglePassword');input.type=visible?'text':'password';button.textContent=visible?'Ocultar':'Mostrar';button.setAttribute('aria-pressed',String(visible));
}
function clearLoginPassword(){$('loginPassword').value='';setLoginPasswordVisible(false)}
function restoreLoginUser(force=false){
 let saved='';try{saved=readRememberedLogin(localStorage)}catch{}
 if(force||!$('loginUser').value){$('loginUser').value=saved;$('loginRemember').checked=!!saved}
}
$('loginTogglePassword').onclick=()=>setLoginPasswordVisible($('loginPassword').type==='password');
$('loginRemember').onchange=()=>{if(!$('loginRemember').checked)try{saveRememberedLogin(localStorage,false,'')}catch{}};
restoreLoginUser(true);
$('loginForm').addEventListener('submit',async e=>{
 e.preventDefault();const submit=$('loginSubmit');if(submit.disabled)return;
 submit.disabled=true;submit.setAttribute('aria-busy','true');$('loginSubmitText').textContent='Entrando…';$('loginError').textContent='';
 const f=new FormData(e.currentTarget),remember=$('loginRemember').checked;
 try{
  const s=await api('login',{user:f.get('user'),password:f.get('password')});
  try{saveRememberedLogin(localStorage,remember,String(s.user||f.get('user')||''))}catch{}
  await enter(s);clearLoginPassword();
 }catch(e){$('loginError').textContent=e.message;showLogin()}
 finally{submit.disabled=false;submit.removeAttribute('aria-busy');$('loginSubmitText').textContent='Entrar no sistema'}
});
async function logout(){if(busy||actionOpen())return;if((dirtyTotal||dirtyFund)&&!await askConfirm('Sair e descartar os rascunhos de contagem deste dispositivo?',{title:'Sair do sistema?',label:'Sair'}))return;setBusy(true,'Encerrando sessão…');try{await api('logout',{});clearAllDrafts();showLogin();$('loginForm').reset();clearLoginPassword();restoreLoginUser(true);$('loginError').textContent=''}catch(e){toast(e.message,'danger')}finally{setBusy(false)}}
$('logout').onclick=$('mobileLogout').onclick=logout;
const systemTheme=matchMedia('(prefers-color-scheme: dark)');
function setTheme(dark,stored=true){document.body.classList.toggle('dark',dark);if(stored)localStorage.setItem('ft-theme',dark?'dark':'light');if(state)drawChart()}
function applyTheme(){const pref=localStorage.getItem('ft-theme')||'auto';setTheme(pref==='auto'?systemTheme.matches:pref==='dark',false)}
applyTheme();$('theme').onclick=$('mobileTheme').onclick=()=>setTheme(!document.body.classList.contains('dark'));
$('themeAuto').onclick=()=>{localStorage.setItem('ft-theme','auto');applyTheme();toast('O tema acompanhará a preferência do dispositivo.','success')};
systemTheme.addEventListener('change',()=>{if((localStorage.getItem('ft-theme')||'auto')==='auto')applyTheme()});
const pages={dashboard:'Visão geral',register:'Registrar movimento',counter:'Movimento semanal',fund:'Fundo da loja',history:'Histórico e relatórios',audit:'Auditoria',documents:'Documentos',integrations:'Integrações',settings:'Configurações'};
const mobileMenu=matchMedia('(max-width:760px)');
let menuFocus=null;
function setMenu(open,{focus=true}={}){
 const app=$('app'),mobile=mobileMenu.matches;
 app.classList.toggle('menu-open',mobile&&open);app.classList.toggle('menu-collapsed',!mobile&&!open);
 $('menuBackdrop').hidden=!(mobile&&open);$('mainArea').inert=mobile&&open;
 $('sideMenu').inert=mobile&&!open;$('menuToggle').setAttribute('aria-expanded',String(open));
 if(mobile&&open){menuFocus=document.activeElement;document.body.style.overflow='hidden';if(focus)$('closeMenu').focus()}
 else{document.body.style.overflow='';if(focus&&mobile&&menuFocus){$('menuToggle').focus();menuFocus=null}}
}
$('menuToggle').onclick=()=>setMenu($('menuToggle').getAttribute('aria-expanded')!=='true');
$('closeMenu').onclick=()=>{setMenu(false);$('menuToggle').focus()};
$('menuBackdrop').onclick=()=>setMenu(false);
mobileMenu.addEventListener('change',()=>setMenu(!mobileMenu.matches,{focus:false}));
document.addEventListener('keydown',e=>{
 if(actionOpen()||$('notificationDialog').open||$('quickDialog').open||!mobileMenu.matches||!$('app').classList.contains('menu-open'))return;
 if(e.key==='Escape'){e.preventDefault();setMenu(false)}
 if(e.key==='Tab'){const nodes=[...$('sideMenu').querySelectorAll('button:not([disabled])')];if(e.shiftKey&&document.activeElement===nodes[0]){e.preventDefault();nodes.at(-1).focus()}else if(!e.shiftKey&&document.activeElement===nodes.at(-1)){e.preventDefault();nodes[0].focus()}}
});
setMenu(!mobileMenu.matches,{focus:false});
let favoritePDVs=[],dashboardPrefs={};
const preferenceKey=name=>session?'ft360-'+name+':'+session.store+':'+session.user:'';
function localPref(name,fallback){try{return JSON.parse(localStorage.getItem(preferenceKey(name)))??fallback}catch{return fallback}}
function savePreference(name,value){try{if(session)localStorage.setItem(preferenceKey(name),JSON.stringify(value))}catch{}}
function loadPreferences(){favoritePDVs=localPref('favorites',[]);if(!Array.isArray(favoritePDVs))favoritePDVs=[];dashboardPrefs=localPref('dashboard',{});if(!dashboardPrefs||typeof dashboardPrefs!=='object')dashboardPrefs={};applyDashboardPrefs()}
function applyDashboardPrefs(){document.querySelectorAll('[data-dashboard-pref]').forEach(el=>el.hidden=dashboardPrefs[el.dataset.dashboardPref]===false);document.querySelectorAll('[data-pref]').forEach(el=>el.checked=dashboardPrefs[el.dataset.pref]!==false)}
document.querySelectorAll('[data-pref]').forEach(el=>el.onchange=()=>{dashboardPrefs[el.dataset.pref]=el.checked;savePreference('dashboard',dashboardPrefs);applyDashboardPrefs();if(state&&page==='dashboard')drawChart()});
function setPrivacy(on){$('app').classList.toggle('privacy',on);$('privacyCover').hidden=!on;$('privacyToggle').setAttribute('aria-pressed',String(on));$('privacyToggle').setAttribute('aria-label',on?'Exibir valores':'Ocultar valores');$('privacyToggle').textContent=on?'⊘':'◉';if(on){closeShareCenter();closeGlobalSearch();clearReminder();exitFocus();closeNotifications();closeQuick();closeWizard();closeReceipt();setFloating(false);$('toast').hidden=true}}
$('privacyToggle').onclick=()=>setPrivacy(!$('app').classList.contains('privacy'));
$('privacyReveal').onclick=()=>setPrivacy(false);
let focusKind=null;
function focusUpdate(){if(!focusKind||!state)return;const fund=focusKind==='fund',physical=countTotal(fund?fundCounts:counts),target=fund?state.fund:state.expected,known=fund?dirtyFund||state.fundCounts:dirtyTotal||state.movementCounts;$('focusKind').textContent=fund?'FUNDO · ESPERADO '+money(target):'MOVIMENTO · ESPERADO '+money(target);$('focusValue').textContent=money(physical);setDiff('focusResult',known?physical-target:null)}
function startFocus(kind){if(!state)return;focusKind=kind;$('app').classList.add('focus-mode');$('focusHeader').hidden=false;setFloating(false);focusUpdate();window.scrollTo(0,0)}
function exitFocus(){focusKind=null;$('app').classList.remove('focus-mode');$('focusHeader').hidden=true}
$('focusMovement').onclick=()=>startFocus('total');$('focusFund').onclick=()=>startFocus('fund');$('focusExit').onclick=exitFocus;
$('focusSummary').onclick=()=>{const kind=focusKind;exitFocus();$(kind==='fund'?'fundSummary':'counterSummary').scrollIntoView({behavior:'smooth'})};
const scrollPositions=new Map();
function setFloating(open){if(open&&(!session||busy||$('app').classList.contains('privacy')))return;$('floatingMenu').hidden=!open;$('quickBackdrop').hidden=!open;$('app').classList.toggle('quick-actions-open',open);$('floatingToggle').setAttribute('aria-expanded',String(open));$('floatingToggle').textContent=open?'×':'＋';$('floatingToggle').setAttribute('aria-label',open?'Fechar atalhos rápidos':'Abrir atalhos rápidos')}
$('floatingToggle').onclick=()=>{const open=$('floatingMenu').hidden;setFloating(open);if(open&&!$('floatingMenu').hidden)$('floatingMenu').querySelector('[data-quick]').focus()};$('floatingClose').onclick=$('quickBackdrop').onclick=()=>{setFloating(false);$('floatingToggle').focus()};
document.addEventListener('click',e=>{if(!$('floatingMenu').hidden&&!e.target.closest('#floatingActions'))setFloating(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('floatingMenu').hidden){setFloating(false);$('floatingToggle').focus()}});
function setPeriodExpanded(open,{reset=true}={}){$('periodForm').hidden=!open;$('periodToggle').setAttribute('aria-expanded',String(open));if(reset&&state){$('periodStart').value=start;$('periodEnd').value=end}}
$('periodToggle').onclick=()=>setPeriodExpanded($('periodForm').hidden);
function navigate(p,remember=true,restore=false){
 if(mobileMenu.matches)setMenu(false);setFloating(false);if(!pages[p])return;
 if(p!==page){exitFocus();scrollPositions.set(page,window.scrollY);setPeriodExpanded(false)}
 if(remember&&p!==page){pageTrail.push(page);if(pageTrail.length>30)pageTrail.shift()}
 page=p;for(const key of Object.keys(pages))$(key).hidden=key!==p;$('pageTitle').textContent=pages[p];$('returnBar').hidden=p==='dashboard';document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===p));if(p==='dashboard'&&state)drawChart();if(p==='history'&&session)history();if((p==='integrations'||p==='documents')&&session){if(p==='documents'){$('documentStart').value=start;$('documentEnd').value=end}loadIntegrations()}if(p==='fund'&&session)loadFundHistory();$('periodBar').hidden=p==='fund';$('floatingActions').dataset.counting=String(p==='counter'||p==='fund');
 const position=restore?scrollPositions.get(p)||0:0;window.scrollTo(0,position);if(restore)requestAnimationFrame(()=>{if(page===p)window.scrollTo(0,position)})
}
// Um único par de entradas de histórico mantém o botão/gesto Voltar dentro da SPA.
const BACK_MARK='ft360BackV1';
let backRunning=false;
function armBackGuard(){
 if(!session)return;
 try{
  const h=window.history,previous=h.state||{};
  if(previous[BACK_MARK]==='guard')return;
  h.replaceState({...previous,[BACK_MARK]:'base'},'');
  h.pushState({...previous,[BACK_MARK]:'guard'},'');
 }catch{}
}
function handleBackDialog(){
 if(actionOpen()){cancelAction();return true}
 const closers=[['shareCenter',closeShareCenter],['globalSearch',closeGlobalSearch],['quickDialog',closeQuick],['wizardDialog',closeWizard],['receiptDialog',closeReceipt],['receiptReminder',dismissReminder],['notificationDialog',closeNotifications],['imageDialog',()=>$('imageDialog').close()]];
 // As rotinas existentes fecham apenas a camada aberta, sem registrar movimentos.
 for(const [id,close] of closers){if($(id).open){if(id==='wizardDialog'&&wizardStep>0){wizardStep--;renderWizard()}else close();return true}}
 const other=document.querySelector('dialog[open]');if(other){other.close();return true}
 return false;
}
function hasRecordDraft(){return !!(editing||$('pdv').value||$('amount').value||[...$('batchRows').querySelectorAll('input')].some(el=>el.value))}
async function appBack(){
 if(!session||busy||quickSubmitting||reminderSaving)return;
 if(actionOpen()){cancelAction();return}
 if(backRunning)return;
 if(handleBackDialog())return;
 if($('app').classList.contains('privacy')){toast('Use o botão de privacidade para exibir os valores.','info');return}
 if(!$('floatingMenu').hidden){setFloating(false);$('floatingToggle').focus();return}
 if(mobileMenu.matches&&$('app').classList.contains('menu-open')){setMenu(false);return}
 if(focusKind){exitFocus();return}
 if(!$('periodForm').hidden){setPeriodExpanded(false);return}
 if(page==='dashboard'&&!pageTrail.length){toast('Você está na visão geral. Use Sair do sistema para encerrar a sessão.','info');return}
 backRunning=true;
 try{
  if(page==='register'&&hasRecordDraft()){
   const ok=await askConfirm('Os dados digitados permanecerão em edição nesta sessão. Eles ainda não foram registrados.',{title:'Voltar sem registrar?',label:'Voltar e manter rascunho'});
   if(!ok||!session)return;
  }
  navigate(pageTrail.pop()||'dashboard',false,true);
 }finally{backRunning=false}
}
window.addEventListener('popstate',()=>{
 if(!session)return;
 armBackGuard();
 void appBack();
});
// Chrome pode ignorar histórico criado sem interação: arme também na primeira interação.
document.addEventListener('pointerdown',armBackGuard,true);
document.addEventListener('click',armBackGuard,true);
document.addEventListener('keydown',armBackGuard,true);
$('backPage').onclick=()=>void appBack();
$('homePage').onclick=()=>{pageTrail=[];navigate('dashboard',false)};
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>navigate(b.dataset.page));document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>navigate(b.dataset.go));
const draftPrefix=()=>session?'ft360-draft:'+session.store+':'+session.user+':':'';
const draftKey=kind=>draftPrefix()+(kind==='fund'?'fund':start+':'+end);
function clearAllDrafts(){try{const prefix=draftPrefix();if(prefix)for(const k of Object.keys(sessionStorage))if(k.startsWith(prefix))sessionStorage.removeItem(k)}catch{}}
function clearDraft(kind){try{if(session)sessionStorage.removeItem(draftKey(kind))}catch{}}
function saveDraft(kind){if(!session||!state)return;try{const fund=kind==='fund';sessionStorage.setItem(draftKey(kind),JSON.stringify({version:state.version,counts:fund?fundCounts:counts,reason:$(fund?'fundReason':'countReason').value}));}catch{}}
function restoreDraft(kind){
 if(!session||!state||(kind==='fund'?state.fundLocked:state.closed||state.overlapClosed))return false;
 try{const raw=sessionStorage.getItem(draftKey(kind));if(!raw)return false;const d=JSON.parse(raw);if(d.version!==state.version){clearDraft(kind);toast('Rascunho antigo descartado: os dados da loja mudaram. Reconte antes de salvar.','warning');return false}
 countTotal(d.counts);if(kind==='fund'){if(d.counts.at(-1)!==0)return false;fundCounts=d.counts;dirtyFund=true;$('fundReason').value=d.reason||''}
 else{counts=d.counts;dirtyTotal=true;$('countReason').value=d.reason||''}return true}catch{clearDraft(kind);return false}
}
let cloudLock=false;
async function cloudDraft(kind,save){
 if(!state||busy||!session||cloudLock)return;const current=state,period={start,end,version:state.version},fund=kind==='fund';
 if(!fund&&(state.closed||state.overlapClosed)){toast('Selecione um período aberto.','warning');return}
 cloudLock=true;try{
  const {draft}=await api('draft_get',undefined,{kind});
  if(state!==current||busy)return;
  if(save){
   if(!(fund?dirtyFund:dirtyTotal)){toast('Edite a contagem antes de sincronizar um rascunho.','info');return}
   const body={kind,...period,counts:[...(fund?fundCounts:counts)],reason:$(fund?'fundReason':'countReason').value,expectedRevision:draft?.revision||null};
   if(draft&&!await askConfirm('Já existe um rascunho na nuvem deste tipo. Deseja substituí-lo? Ele não é uma conferência salva.',{title:'Substituir rascunho?',label:'Salvar na nuvem',details:[['Última edição',stamp(draft.at)]]}))return;
   if(state!==current)return;setBusy(true,'Sincronizando rascunho…');
   try{await api('draft_save',body);toast('Rascunho disponível em outro dispositivo. Nenhum saldo foi alterado.','success')}finally{setBusy(false)}
  }else{
   const d=validateRestoredDraft(draft,current,kind);
   if(!await askConfirm('Restaurar este rascunho para edição? As quantidades locais em edição serão substituídas, mas o saldo salvo continuará intacto.',{title:'Restaurar rascunho?',label:'Restaurar',details:[['Última edição',stamp(d.at)],['Total físico',money(countTotal(d.counts))]]}))return;
   if(state!==current)return;
   if(fund){fundCounts=[...d.counts];dirtyFund=true;$('fundReason').value=d.reason||''}else{counts=[...d.counts];dirtyTotal=true;$('countReason').value=d.reason||''}
   saveDraft(kind);renderDen();updateCount();draftStatus();toast('Rascunho restaurado. Revise e salve a conferência.','success')
  }
 }catch(e){toast(e.message,'danger')}finally{cloudLock=false}
}
document.querySelectorAll('[data-draft-save]').forEach(b=>b.onclick=()=>cloudDraft(b.dataset.draftSave,true));
document.querySelectorAll('[data-draft-load]').forEach(b=>b.onclick=()=>cloudDraft(b.dataset.draftLoad,false));
function draftStatus(){if(dirtyFund)$('fundSaved').textContent='Rascunho local em edição — salve para concluir.';if(dirtyTotal){$('countSaved').textContent='Rascunho local em edição — salve para concluir.'}}
window.addEventListener('beforeunload',e=>{if(dirtyTotal||dirtyFund){e.preventDefault();e.returnValue=''}});
function adopt(next,isAuto,{preserveFund=true}={}){
 const fd=preserveFund&&dirtyFund&&state?.version===next.version?[...fundCounts]:null,fr=$('fundReason').value;
 state=next;start=next.start;end=next.end;automatic=isAuto;loadedDay=today();resetCounts();
 if(fd){fundCounts=fd;dirtyFund=true;$('fundReason').value=fr;saveDraft('fund')}else restoreDraft('fund');restoreDraft('total');
 resetRecord();resetRecordFilters();resetBatch();setPeriodExpanded(false);render();draftStatus();
}
async function load(a,b,isAuto=false){
 if(busy||actionOpen())return;if(dirtyTotal&&!await askConfirm('A contagem do movimento ainda não foi salva. Deseja descartá-la?',{title:'Trocar período?',label:'Descartar',tone:'warning'}))return;
 setBusy(true);try{if(!isAuto&&(!validDate(a)||!validDate(b)||b<a||b>addDays(a,365)))throw Error('Selecione um período válido de até 366 dias.');
 const next=await api(isAuto?'active':'state',undefined,isAuto?{}:{start:a,end:b});if(dirtyTotal)clearDraft('total');adopt(next,isAuto);
 if(page==='history')history();if(page==='fund')loadFundHistory();return true
 }catch(e){toast(e.message,'danger');throw e}finally{setBusy(false)}
}
const loadAuto=()=>load(null,null,true);
async function mutate(action,body={}){
 if(busy||actionOpen()||!state)return false;
 const keepFund=dirtyFund&&action!=='fund_count'&&action!=='fund',keepMovement=dirtyTotal&&['fund_count','fund'].includes(action);
 if(((dirtyTotal&&action!=='movement_count'&&!keepMovement)||(dirtyFund&&action!=='fund_count'&&!keepFund))&&!await askConfirm('Há uma contagem não salva. Continuar e descartá-la?',{title:'Descartar rascunho?',label:'Continuar'}))return false;
 const fd=keepFund?[...fundCounts]:null,md=keepMovement?[...counts]:null,fr=$('fundReason').value,mr=$('countReason').value;
 setBusy(true,'Salvando alterações…');try{
 state=await api(action,{...body,start,end,automatic,version:state.version});clearDraft('total');clearDraft('fund');resetCounts();
 if(fd){fundCounts=fd;dirtyFund=true;$('fundReason').value=fr}if(md&&!state.closed){counts=md;dirtyTotal=true;$('countReason').value=mr}
 if(fd)saveDraft('fund');if(md&&!state.closed)saveDraft('total');
 if(action==='close'){
  try{adopt(await api('active'),true);navigate('dashboard');toast('Novo ciclo aberto automaticamente.','success','Movimento encerrado');return true}
  catch(e){render();toast('Movimento encerrado. Abra o ciclo atual para continuar.','warning');return true}
 }
 render();if(dirtyFund)$('fundSaved').textContent='Contagem em edição — salve para concluir.';if(dirtyTotal){$('countSaved').textContent='Contagem em edição — salve para concluir.'}
 if(page==='fund')loadFundHistory();toast(({record:'Fechamento X registrado.',edit:'Correção registrada.',void:'Fechamento X cancelado.',movement_count:'Conferência do movimento salva.',fund_count:'Conferência do fundo salva.',dispatch:'Retirada registrada.',fund:'Valor esperado do fundo atualizado.'})[action]||'Informações atualizadas.','success');return true
 }catch(e){toast(e.message,'danger');return false}finally{setBusy(false)}}
$('periodForm').onsubmit=async e=>{e.preventDefault();try{if(await load($('periodStart').value,$('periodEnd').value))setPeriodExpanded(false)}catch{}};
$('currentWeek').onclick=async()=>{try{if(await loadAuto())setPeriodExpanded(false)}catch{}};
// Recarrega a data automaticamente quando o aplicativo fica aberto durante a virada do dia.
function refreshCycleDay(){if(session&&automatic&&loadedDay!==today()&&!busy&&!actionOpen()&&!$('notificationDialog').open&&!$('quickDialog').open&&!$('wizardDialog').open&&!$('receiptDialog').open&&!$('receiptReminder').open&&!$('globalSearch').open&&!cloudLock&&!quickSubmitting&&!dirtyTotal&&!editing&&!(page==='register'&&($('pdv').value||$('amount').value||[...$('batchRows').querySelectorAll('input')].some(el=>el.value))))loadAuto().catch(()=>{})}
window.addEventListener('focus',refreshCycleDay);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshCycleDay()});setInterval(refreshCycleDay,60000);
async function refreshCurrent(){
 if(!session||!state||busy||actionOpen()||$('notificationDialog').open||$('quickDialog').open||quickSubmitting)return;
 if(page==='register'&&(editing||$('pdv').value||$('amount').value||[...$('batchRows').querySelectorAll('input')].some(el=>el.value))){toast('Conclua ou cancele os lançamentos em edição antes de atualizar.','warning');return}
 setFloating(false);try{if(await load(start,end,automatic))toast('Dados atualizados.','success')}catch{}
}
$('refreshQuick').onclick=refreshCurrent;
let pull=null;
document.addEventListener('touchstart',e=>{if(page==='dashboard'&&window.scrollY<=0&&e.touches.length===1&&!e.target.closest('input,button,dialog,select')&&!$('app').classList.contains('menu-open')&&!$('quickDialog').open&&!$('notificationDialog').open&&!actionOpen()&&!busy&&!dirtyTotal&&!dirtyFund){pull={x:e.touches[0].clientX,y:e.touches[0].clientY}}else pull=null},{passive:true});
document.addEventListener('touchend',e=>{if(!pull)return;const t=e.changedTouches[0],dy=t.clientY-pull.y,dx=Math.abs(t.clientX-pull.x);pull=null;if(page==='dashboard'&&window.scrollY<=0&&dy>110&&dy>dx*1.7)refreshCurrent()},{passive:true});
document.addEventListener('touchcancel',()=>pull=null,{passive:true});
$('fundForm').onsubmit=async e=>{e.preventDefault();try{const fund=inputCents($('fundAmount').value);if(fund!==state.storeFund&&await askConfirm('A última contagem ficará registrada e será comparada ao novo valor.',{title:'Alterar fundo esperado?',label:'Salvar fundo',details:[['Valor atual',money(state.storeFund)],['Novo valor',money(fund)]]}))await mutate('fund',{fund})}catch(e){toast(e.message,'danger')}};
function recordList(list){return list.length?list.map(r=>`<div class="item ${r.voided?'voided':''}"><div><strong>PDV ${esc(r.pdv)}</strong><small>${dateLabel(r.date)} · ${esc(r.time)} · ${esc(r.source)} ${r.voided?' · Cancelado: '+esc(r.voidReason):''}</small></div><div class="item-actions"><strong>${money(r.amount)}</strong>${r.amount===0?'<span class="pill">Zerado</span>':''}${r.hasImage?`<button data-image="${r.id}">Foto</button>`:''}${!state.closed&&!r.voided&&!r.locked?`<button data-edit="${r.id}">Editar</button><button data-void="${r.id}">Cancelar</button>`:''}</div></div>`).join(''):'<div class="empty">Nenhum movimento neste período.</div>'}
function renderDays(){
 const last=end<today()?end:today(),rows=[];let recorded=0;
 for(let d=start;d<=last;d=addDays(d,1)){const list=active().filter(r=>r.date===d),n=list.length;if(n)recorded++;
 rows.push('<button class="day-cell '+(n?'logged':'missing')+'" data-day="'+d+'" title="'+(n?n+' X registrada(s)':'Sem X registrada')+'"><b>'+dateLabel(d).slice(0,5)+'</b><small>'+ (n?n+' X':'Sem X')+'</small></button>')}
 $('dayGrid').innerHTML=rows.join('')||'<p>Nenhuma data até hoje.</p>';$('dayProgress').textContent=recorded+'/'+rows.length+' dias com X';
 renderNotifications();

}
let alertPrefs=smartPrefs();
function loadSmartPrefs(){
 const saved=localPref('smartAlerts',null);
 alertPrefs=smartPrefs(saved||{interval:localPref('pushInterval',5)});
 fillSmartPrefs();
}
function fillSmartPrefs(){
 document.querySelectorAll('[data-alert-pref]').forEach(el=>el.checked=!!alertPrefs[el.dataset.alertPref]);
 $('alertDailyTime').value=alertPrefs.dailyTime;$('alertInterval').value=String(alertPrefs.interval);
 $('alertFundDays').value=String(alertPrefs.fundDays);$('alertCycleDays').value=String(alertPrefs.cycleDays);$('alertPDVs').value=alertPrefs.expectedPDVs.join(', ');
 $('pushPreferenceSummary').textContent=SMART_TYPES.filter(k=>alertPrefs[k]).length+' tipos de alertas habilitados · '+alertPrefs.interval+' h de intervalo mínimo.';
}
function openAlertPrefs(){closeNotifications();navigate('settings');fillSmartPrefs();$('alertPreferences').scrollIntoView({behavior:'smooth',block:'start'})}
$('notificationPrefs').onclick=$('pushEditPrefs').onclick=openAlertPrefs;
$('alertPushSettings').onclick=()=>{navigate('integrations');$('pushStatus').scrollIntoView({behavior:'smooth',block:'center'})};
$('alertPrefsForm').onsubmit=async e=>{
 e.preventDefault();if(!session)return;
 const tokens=$('alertPDVs').value.trim().split(/[,\s;]+/).filter(Boolean);
 if(tokens.length>30||tokens.some(x=>!/^\d{1,8}$/.test(x))){toast('Informe até 30 PDVs numéricos, separados por vírgula ou espaço.','warning');return}
 const choices=Object.fromEntries([...document.querySelectorAll('[data-alert-pref]')].map(el=>[el.dataset.alertPref,el.checked]));
 alertPrefs=smartPrefs({...choices,interval:Number($('alertInterval').value),dailyTime:$('alertDailyTime').value,fundDays:Number($('alertFundDays').value),cycleDays:Number($('alertCycleDays').value),expectedPDVs:tokens});
 savePreference('smartAlerts',alertPrefs);savePreference('pushInterval',alertPrefs.interval);
 if(!alertPrefs.receipt)clearReminder();fillSmartPrefs();renderNotifications();renderReceiptUI();
 $('alertPrefStatus').textContent='Preferências salvas neste dispositivo.';toast('Preferências salvas.','success');
 // Atualiza apenas inscrição já autorizada e ativa; não pede nova permissão.
 try{const sub=await currentSubscription();if(!sub)return;const s=await api('integration_push_status',{subscription:sub.toJSON()});if(s.enabled){await api('integration_push_save',{subscription:sub.toJSON(),prefs:alertPrefs});$('alertPrefStatus').textContent='Preferências salvas no app e no push deste dispositivo.'}}
 catch{$('alertPrefStatus').textContent='Preferências do app salvas. Abra Integrações para revisar o push.'}
};
function renderHealth(){
 if(!state)return;const h=operationalHealth(state),percent=h.percent;
 $('healthScope').textContent='Período selecionado · fundo independente';
 $('healthPercent').textContent=percent===null?'—':percent+'%';$('healthCount').textContent=h.done+'/'+h.total+' aplicáveis';
 $('healthRing').style.setProperty('--health-pct',(percent??0)+'%');$('healthRing').setAttribute('aria-label',h.done+' de '+h.total+' critérios aplicáveis concluídos');
 $('healthTag').textContent=percent===100?'Em dia':percent!==null&&percent>=67?'Acompanhar':'Atenção';$('healthTag').className='pill '+(percent===100?'':'warn');
 $('healthChecks').innerHTML=h.checks.map(c=>'<div class="health-check" data-status="'+(c.done===null?'na':c.done?'done':'pending')+'"><b class="'+(c.done===true?'positive':c.done===false?'negative':'')+'" aria-hidden="true">'+(c.done===true?'✓':c.done===false?'!':'—')+'</b><span>'+esc(c.label)+'<small> · '+(c.done===null?'Não aplicável':c.done?'Concluído':'Pendente')+'</small></span></div>').join('');
}
$('healthAlerts').onclick=()=>$('notificationToggle').click();
$('healthShare').onclick=()=>{$('openShareCenter').click();if($('shareCenter').open){$('shareKind').value='leadership';renderShare()}};

let inbox=[],readKeys=new Set();
const readKeyStorage=()=>session?'ft360-read:'+session.store+':'+session.user:'';
function loadReadKeys(){try{return new Set(JSON.parse(localStorage.getItem(readKeyStorage())||'[]'))}catch{return new Set()}}
function keyHash(s){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0).toString(36)}
function persistRead(){try{localStorage.setItem(readKeyStorage(),JSON.stringify([...readKeys].slice(-400)))}catch{}}
function markRead(keys){for(const key of keys)readKeys.add(keyHash(key));persistRead();renderNotifications()}
function renderNotifications(){
 if(!state||!session)return;
 const base=notificationItems(state,automatic).filter(n=>{const category=baseAlertCategory(n);return !category||alertPrefs[category]});
 const smart=smartItems(state.smart,alertPrefs);
 inbox=[...smart.filter(n=>n.category!=='withdrawal'||!base.some(b=>baseAlertCategory(b)==='withdrawal'&&b.range?.start===n.range?.start&&b.range?.end===n.range?.end)),...base];
 const order={danger:0,warning:1,info:2,success:3};inbox.sort((a,b)=>(order[a.type]??4)-(order[b.type]??4));
 renderHealth();const unread=inbox.filter(n=>!readKeys.has(keyHash(n.key))).length;
 $('notificationBadge').hidden=unread===0;$('notificationBadge').textContent=unread>99?'99+':unread;$('notificationToggle').setAttribute('aria-label','Notificações · '+unread+' não lidas');$('notificationUnread').textContent=unread+' não lida(s)';$('notificationScope').textContent=dateLabel(start)+' – '+dateLabel(end)+' · ciclo atual e fundo';$('markAllRead').disabled=!unread;
 $('notificationList').innerHTML=inbox.length?inbox.map((n,i)=>{const read=readKeys.has(keyHash(n.key)),mode=$('notificationFilter').value;if(mode==='unread'&&read||mode==='urgent'&&!['warning','danger'].includes(n.type))return '';return '<article class="notification-item"><span class="notice-icon" data-tone="'+n.type+'" aria-hidden="true">'+symbols[n.type]+'</span><div><div class="notice-title"><strong>'+esc(n.title)+'</strong>'+(!read?'<span class="notice-dot" aria-label="Não lida"></span>':'')+'</div><p>'+esc(n.detail)+'</p><div class="row"><button data-notice-open="'+i+'">'+esc(n.label)+'</button>'+(!read?'<button class="text-button" data-notice-read="'+i+'">Marcar como lida</button>':'<small>Lida</small>')+'</div></div></article>'}) .join('')||'<div class="empty">Nenhum alerta corresponde ao filtro.</div>':'<div class="empty">Nenhuma notificação para este período.</div>';
}
function closeNotifications(){if($('notificationDialog').open)$('notificationDialog').close()}
$('notificationToggle').onclick=()=>{if(!state||busy||actionOpen())return;renderNotifications();$('notificationDialog').showModal();$('notificationToggle').setAttribute('aria-expanded','true');$('closeNotifications').focus()};
$('closeNotifications').onclick=closeNotifications;$('notificationDialog').addEventListener('close',()=>$('notificationToggle').setAttribute('aria-expanded','false'));
$('notificationDialog').addEventListener('click',e=>{if(e.target===$('notificationDialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeNotifications()}});
$('markAllRead').onclick=()=>markRead(inbox.map(n=>n.key));$('notificationFilter').onchange=renderNotifications;
$('notificationList').onclick=async e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.noticeRead!==undefined){const n=inbox[Number(b.dataset.noticeRead)];if(n){markRead([n.key]);$('markAllRead').focus()}return}
 if(b.dataset.noticeOpen===undefined)return;const n=inbox[Number(b.dataset.noticeOpen)];if(!n)return;markRead([n.key]);closeNotifications();
 try{if(n.destination==='receipt'){openReminder(n.range);return}if(n.range&&(n.range.start!==start||n.range.end!==end)){if(page==='register'&&hasRecordDraft()&&!await askConfirm('Trocar o período descartará o formulário atual. Deseja continuar?',{title:'Abrir alerta?',label:'Continuar'}))return;const ok=await load(n.range.start,n.range.end);if(!ok)return}navigate(n.destination);if(n.filter&&n.destination==='register'){if(n.filter.pdv)$('recordSearch').value=n.filter.pdv;if(n.filter.date){$('recordFilter').value=n.filter.date;$('recordDateFilter').open=true;if(!state.closed&&n.filter.date>=start&&n.filter.date<=end&&!hasRecordDraft())$('recordDate').value=n.filter.date}filteredRecords()}}catch{}
};
let recordFilterMode='all';
function resetRecordFilters(){recordFilterMode='all';$('recordSearch').value='';$('recordFilter').value='';$('recordDateFilter').open=false;document.querySelectorAll('[data-record-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.recordFilter==='all')))}
function filteredRecords(){
 const list=filterCashRecords(state.records,{search:$('recordSearch').value,date:$('recordFilter').value,filter:recordFilterMode,today:today()});
 $('records').innerHTML=recordList([...list].reverse());$('recordCount').textContent=list.length+' registros';
 const active=list.filter(r=>!r.voided);$('filteredTotal').textContent=active.length+' ativos · Soma dos valores: '+money(active.reduce((t,r)=>t+r.amount,0))+' (não altera o total do movimento)';
}
$('recordFilter').onchange=()=>{if(recordFilterMode==='today'&&$('recordFilter').value&&$('recordFilter').value!==today()){recordFilterMode='all';document.querySelectorAll('[data-record-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.recordFilter==='all')))}if(state)filteredRecords()};$('recordSearch').oninput=()=>state&&filteredRecords();
$('clearFilter').onclick=()=>{$('recordFilter').value='';filteredRecords()};
document.querySelectorAll('[data-record-filter]').forEach(b=>b.onclick=()=>{recordFilterMode=b.dataset.recordFilter;if(recordFilterMode==='today')$('recordFilter').value='';document.querySelectorAll('[data-record-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));filteredRecords()});
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||!state)return;if(b.dataset.day){navigate('register');resetRecordFilters();$('recordFilter').value=b.dataset.day;$('recordDateFilter').open=true;filteredRecords();if(!state.closed&&!editing)$('recordDate').value=b.dataset.day}if(b.dataset.alertPage)navigate(b.dataset.alertPage)});
let auditLimit=50,auditContext='';
function renderAudit(){
 if(!state)return;
 const all=state.audit||[],context=start+':'+end;
 if(context!==auditContext){auditLimit=50;auditContext=context}
 const filtered=filterAudit(all,{category:$('auditFilter').value,query:$('auditSearch').value,date:$('auditDate').value});
 const summary=auditSummary(all);
 $('auditSummary').innerHTML=[['Eventos',summary.total],['Registros X',summary.records],['Alterações',summary.changes],['Retiradas',summary.withdrawals]].map(([k,n])=>'<div><small>'+esc(k)+'</small><strong>'+n+'</strong></div>').join('');
 $('auditScope').textContent=dateLabel(start)+' a '+dateLabel(end)+' · fundo permanente incluído · até 500 eventos';
 $('auditResults').textContent=filtered.length+' evento(s) no filtro · '+Math.min(filtered.length,auditLimit)+' exibido(s)';
 $('auditMore').hidden=filtered.length<=auditLimit;
 let lastDay=null;
 const events=filtered.slice(0,auditLimit);
 $('auditList').innerHTML=events.length?events.map(e=>{
  const d=describeAudit(e),day=auditDay(e.at),heading=day!==lastDay?'<div class="audit-day">'+esc(day?dateLabel(day):'Data não registrada')+'</div>':'';lastDay=day;
  const moneyFields=d.fields.filter(f=>f.kind==='money'),textFields=d.fields.filter(f=>f.kind!=='money');
  const values=moneyFields.length?'<div class="audit-values '+(moneyFields.length===1?'single':'')+'">'+moneyFields.map(f=>'<div><small>'+esc(f.label)+'</small><strong>'+esc(auditMoney(f.value))+'</strong></div>').join('')+'</div>':'';
  const diff=d.difference!==null?'<div class="audit-diff '+auditTone(d.difference)+'"><span>'+esc(d.differenceLabel)+'</span><strong>'+esc(auditDelta(d.difference))+'</strong></div>':'';
  const fields=textFields.length?'<dl class="audit-meta-details">'+textFields.map(f=>'<div><dt>'+esc(f.label)+'</dt><dd>'+esc(f.value)+'</dd></div>').join('')+'</dl>':'';
  const reason=d.reason?'<div class="audit-reason"><small>Justificativa</small><p>'+esc(d.reason)+'</p></div>':'';
  const composition=d.composition?.length?'<details class="audit-extra"><summary>Ver composição de cédulas e moedas</summary><dl class="audit-meta-details">'+d.composition.map(c=>'<div><dt>'+esc(auditMoney(c.denomination))+'</dt><dd>'+c.quantity+' un.</dd></div>').join('')+'</dl></details>':'';
  const raw=d.parsed?'<details class="audit-extra"><summary>Registro original</summary><p>'+esc(d.raw||'Sem descrição adicional.')+'</p></details>':'<p class="audit-raw">'+esc(d.raw||'Descrição não registrada.')+'</p>';
  return heading+'<article class="audit-event"><div class="audit-card-head"><span class="audit-event-icon" data-tone="'+d.tone+'" aria-hidden="true">'+({success:'✓',warning:'↔',danger:'×',info:'i'})[d.tone]+'</span><div class="audit-card-title"><h3>'+esc(d.title)+'</h3><small>Matrícula: '+esc(e.by||'Não registrada')+'</small></div><time>'+esc(auditDateTime(e.at))+'</time></div><div class="audit-tags">'+(d.pdv?'<span class="audit-tag">PDV '+esc(d.pdv)+'</span>':'')+(d.date?'<span class="audit-tag">X · '+esc(dateLabel(d.date))+'</span>':'')+(!d.date&&d.period?'<span class="audit-tag">Período · '+esc(d.period)+'</span>':'')+'</div>'+values+diff+fields+reason+(d.note?'<p class="audit-note">'+esc(d.note)+'</p>':'')+composition+raw+'</article>';
 }).join(''):'<div class="empty">Nenhum evento corresponde aos filtros.</div>';
}
function auditFilterChanged(){auditLimit=50;renderAudit()}
$('auditFilter').onchange=$('auditDate').onchange=$('auditSearch').oninput=auditFilterChanged;
$('auditClear').onclick=()=>{$('auditFilter').value='all';$('auditSearch').value='';$('auditDate').value='';auditFilterChanged()};
$('auditMore').onclick=()=>{auditLimit+=50;renderAudit()};
$('auditExcel').onclick=()=>{void exportAuditExcel()};
$('auditPdf').onclick=()=>pdfReport('audit');
async function exportAuditExcel(){
 if(!state)return;
 try{
  const wb=new ExcelJS.Workbook(),sheet=wb.addWorksheet('Auditoria'),events=filterAudit(state.audit||[],{category:$('auditFilter').value,query:$('auditSearch').value,date:$('auditDate').value});
  sheet.addRows([['Data/hora (São Paulo)','Matrícula','Ação','Descrição legível','Registro original'],...events.map(e=>[auditDateTime(e.at),e.by,AUDIT_ACTIONS[e.action]||e.action,auditReadable(e),e.detail])]);
  sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF123D35'}};
  sheet.columns.forEach((c,i)=>{c.width=[23,16,29,85,85][i];c.alignment={vertical:'top',wrapText:true}});sheet.views=[{state:'frozen',ySplit:1}];sheet.autoFilter='A1:E1';
  const url=URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),link=document.createElement('a');link.href=url;link.download='Auditoria_'+start+'_'+end+'.xlsx';link.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
 }catch(e){toast('Falha ao exportar auditoria: '+e.message,'danger')}
}
function render(){if(!state)return;
$('cycleLabel').textContent=automatic?'CICLO ATUAL AUTOMÁTICO':'PERÍODO PERSONALIZADO';$('weekLabel').textContent=dateLabel(start)+' — '+dateLabel(end);$('periodStart').value=start;$('periodEnd').value=end;$('weekStatus').textContent=state.closed?'Encerrado':automatic&&state.cycle.waiting?'Próximo ciclo':'Em aberto';$('weekStatus').className='pill '+(state.closed?'':'warn');
const e=expected(),p=state.movementPhysical,d=state.movementDiff;
const notice=$('cycleNotice');notice.hidden=!state.overlapClosed&&!(automatic&&(state.cycle.waiting||state.earlierOpen));
notice.innerHTML=state.overlapClosed?'Este intervalo contém ciclos encerrados. Seus valores foram excluídos; selecione datas abertas para conferir.':automatic&&state.cycle.waiting?'O próximo ciclo inicia em '+dateLabel(start)+'.':automatic&&state.earlierOpen?'Existem '+state.earlierOpen.count+' lançamentos anteriores ainda não encerrados. <button data-start="'+state.earlierOpen.start+'" data-end="'+state.earlierOpen.end+'" data-destination="register">Consultar datas</button>':'';

$('heroValue').textContent=money(state.movement);$('heroSub').textContent=active().length+' registros ativos · '+(state.mode==='daily'?'Soma diária':'Acumulado progressivo');$('modeTag').textContent=state.mode==='daily'?'Soma diária':'Progressivo';$('chartNote').textContent=state.mode==='daily'?'Fechamentos independentes por dia':'Saldo acumulado até cada dia (sem fundo)';
$('fundValue').textContent=money(state.fund);$('fundDashboardPhysical').textContent=state.fundPhysical===null?'—':money(state.fundPhysical);setDiff('fundDashboardDiff',state.fundDiff);$('fundAmount').value=fmtInput(state.storeFund);$('fundNote').textContent='Reserva permanente, independente de qualquer ciclo.'+(state.fundCountAt?' Última conferência: '+stamp(state.fundCountAt):'');
const last=state.lastMovement;
$('lastMovement').innerHTML=last?`<div class="panel-head"><div><h2>Último movimento encerrado</h2><small>${dateLabel(last.start)} a ${dateLabel(last.end)}</small></div><span class="pill">Encerrado</span></div><div class="last-values"><div><small>Saldo esperado</small><strong>${money(last.expected)}</strong></div><div><small>Saldo físico</small><strong>${last.movementPhysical===null?'—':money(last.movementPhysical)}</strong></div><div><small>Resultado</small><strong class="${diffClass(last.movementDiff)}">${diffText(last.movementDiff)}</strong></div><div><small>Valor retirado</small><strong>${last.dispatch&&!last.dispatch.voided?money(last.dispatch.amount):'Não registrado'}</strong></div></div><button class="full" data-start="${last.start}" data-end="${last.end}" data-destination="counter">Ver detalhes / retirada</button>`:'<h2>Último movimento encerrado</h2><p>Nenhum ciclo encerrado ainda.</p>';
$('metrics').innerHTML=[['Saldo esperado do movimento',money(e),'Total das X'+(state.adjustment?' + ajuste autorizado':''),null],['Movimento físico contado',p===null?'Não conferido':money(p),diffText(d),d],['Resultado do movimento',d===null?'—':(d>0?'+':'')+money(d),d===null?'Aguardando conferência':d===0?'Conciliado':d>0?'Sobra':'Falta',d]].map(([l,v,n,diff])=>`<div class="metric"><small>${l}</small><strong>${v}</strong><span class="${diffClass(diff)}">${n}</span></div>`).join('');
$('reconcile').innerHTML=`<div class="summary-lines"><div>Total das X<strong>${money(state.movement)}</strong></div>${state.adjustment?'<div>Ajuste do movimento<strong>'+money(state.adjustment)+'</strong></div>':''}<div>Saldo esperado<strong>${money(e)}</strong></div><div>Dinheiro físico do movimento<strong>${p===null?'—':money(p)}</strong></div></div><div class="count-result"><small>VALOR FÍSICO A ENVIAR</small><strong>${p===null?'—':money(p)}</strong><span class="${diffClass(d)}">${diffText(d)}</span><small>${state.dispatch&&!state.dispatch.voided?'Retirada registrada.':p===null?'Conte apenas o movimento.':'O fundo não participa desta conta.'}</small></div>`;
$('rankingNote').textContent=state.mode==='daily'?'Soma dos registros por PDV · sem fundo':'Último acumulado por PDV · sem fundo';
$('pdvRank').innerHTML=state.ranking.length?state.ranking.map((r,i)=>`<div class="rank-row"><div class="rank-top"><span><b>${i+1}º · PDV ${esc(r.pdv)}</b><small>${r.quantity} registro(s)</small></span><strong>${money(r.amount)}</strong></div><div class="rank-track"><div style="width:${state.movement?100*r.amount/state.movement:0}%"></div></div><small>${state.movement?(100*r.amount/state.movement).toFixed(1).replace('.',','):'0'}% do movimento</small></div>`).join(''):'<div class="empty">Nenhum PDV registrado.</div>';
$('recent').innerHTML=recordList([...state.records].reverse().slice(0,5));filteredRecords();renderDays();$('registerTotal').textContent='Movimento: '+money(state.movement);
renderAudit();
$('mode').value=state.mode;$('adjustSign').value=state.adjustment<0?'-1':'1';$('adjustAmount').value=fmtInput(Math.abs(state.adjustment));$('adjustReason').value=state.adjustReason||'';
for(const id of ['recordForm','settingsForm'])$(id).querySelectorAll('input,select,textarea,button').forEach(x=>x.disabled=state.closed||automatic&&state.cycle.waiting);
$('saveCount').disabled=state.closed||state.overlapClosed||automatic&&state.cycle.waiting;$('zero').disabled=state.closed;$('closeWeek').disabled=state.closed||state.overlapClosed||end>today();$('reopenWeek').hidden=!state.closed;
$('countSaved').textContent=state.movementCounts?'Conferido por '+state.countBy+' em '+new Date(state.countAt).toLocaleString('pt-BR'):state.legacyCount?'Contagem conjunta anterior preservada no histórico. Faça uma nova contagem exclusiva do movimento.':'Conferência ainda não salva.';
$('saveFundCount').disabled=state.fundLocked;$('zeroFund').disabled=state.fundLocked;$('fundReason').disabled=state.fundLocked;$('countReason').disabled=state.closed;
$('fundSaved').textContent=state.fundCounts?'Conferido por '+state.fundCountBy+' em '+new Date(state.fundCountAt).toLocaleString('pt-BR'):'Fundo ainda não conferido.';
const actions=withdrawalActions(state);$('withdrawalActions').hidden=!actions.whatsapp;$('digitalReceipt').disabled=!actions.whatsapp;$('prosegurForm').disabled=!actions.form;$('withdrawalHelp').textContent=actions.form?'':'Registre a retirada física para liberar o formulário Prosegur.';$('withdrawalHelp').hidden=actions.form;$('fundReceipt').disabled=!state.fundCounts;
const sent=state.dispatch&&!state.dispatch.voided;$('dispatch').hidden=!(state.closed&&state.independentClosed&&state.movementPhysical>0&&!sent);$('cancelDispatch').hidden=!sent;$('dispatchStatus').hidden=!sent;
$('dispatchStatus').textContent=sent?'Retirada registrada: '+money(state.dispatch.amount)+' · '+new Date(state.dispatch.at).toLocaleString('pt-BR')+' · '+state.dispatch.by+(state.dispatch.reference?' · '+state.dispatch.reference:''):'';
renderReceiptUI();const suggestion=suggestFund(state.fund);$('fundSuggestion').innerHTML=suggestion.counts.map((q,i)=>q?`<div><span>${q} × ${money(DEN[i])}</span><strong>${money(q*DEN[i])}</strong></div>`:'').join('')+`<div>Total sugerido<strong>${money(suggestion.total)}</strong></div>${suggestion.remaining?'<p>Restante não representável: '+money(suggestion.remaining)+'</p>':''}`;
renderDen();updateCount();draftStatus();updateBatch();if(page==='dashboard')drawChart();}
function drawChart(){if(!state||!window.Chart||page!=='dashboard'||dashboardPrefs.chart===false)return;chart?.destroy();const days=[];for(let d=start;d<=end;d=addDays(d,1))days.push(d);const data=days.map(d=>totals(state.records.filter(r=>state.mode==='daily'?r.date===d:r.date<=d),state.mode)/100);chart=new Chart($('chart'),{type:'bar',data:{labels:days.map(d=>dateLabel(d).slice(0,5)),datasets:[{data,backgroundColor:'#269e7b',borderRadius:5}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>money(Math.round(c.raw*100))}}},scales:{x:{ticks:{maxTicksLimit:14}},y:{beginAtZero:true,ticks:{callback:v=>'R$ '+v.toLocaleString('pt-BR')}}}}})}
function resetCounts(){counts=state.movementCounts?[...state.movementCounts]:DEN.map(()=>0);fundCounts=state.fundCounts?[...state.fundCounts]:DEN.map(()=>0);dirtyTotal=dirtyFund=false;$('countReason').value=state.movementCounts?state.countReason||'':'';$('fundReason').value=state.fundCountReason||''}
function setDenTab(kind,tab){
 const fund=kind==='fund';$(fund?'fundNotes':'notes').hidden=tab!=='notes';$(fund?'fundCoins':'coins').hidden=tab!=='coins';document.querySelectorAll('[data-den-kind="'+kind+'"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.denTab===tab)))
}
document.querySelectorAll('[data-den-tab]').forEach(b=>b.onclick=()=>setDenTab(b.dataset.denKind,b.dataset.denTab));
function renderDen(){
 for(const kind of ['total','fund']){
 const arr=kind==='fund'?fundCounts:counts,locked=kind==='fund'?state.fundLocked:state.closed;
 const card=(d,i)=>`<div class="den"><img src="/assets/${d}.png" alt="${money(d)}"><div class="sub"><strong>${money(d)}</strong><span id="${kind}Sub${i}">${money(d*arr[i])}</span></div><div class="qty"><button type="button" data-minus="${i}" data-kind="${kind}" aria-label="Diminuir ${money(d)}" ${locked?'disabled':''}>−</button><input type="number" inputmode="numeric" min="0" max="100000" step="1" data-qty="${i}" data-kind="${kind}" value="${arr[i]}" aria-label="Quantidade de ${money(d)}" ${locked?'disabled':''}><button type="button" data-plus="${i}" data-kind="${kind}" aria-label="Aumentar ${money(d)}" ${locked?'disabled':''}>+</button></div></div>`;
 $(kind==='fund'?'fundNotes':'notes').innerHTML=DEN.slice(0,7).map(card).join('');
 $(kind==='fund'?'fundCoins':'coins').innerHTML=DEN.slice(7,kind==='fund'?-1:undefined).map((d,i)=>card(d,i+7)).join('');
 }}
function setDiff(id,d){$(id).textContent=diffText(d);$(id).className=diffClass(d)}
function updateChecklist(){
 const saved=!!state.movementCounts&&!dirtyTotal,justified=saved&&(state.movementDiff===0||!!state.countReason);
 const rows=[['Período sem sobreposição',!state.overlapClosed],['Conferência do movimento salva',saved],['Diferença conciliada ou justificada',justified],['Data de fechamento válida',end<=today()]];
 $('closeChecklist').innerHTML='<h3>Validação do fechamento</h3>'+rows.map(([name,ok])=>'<div class="checklist-line"><span>'+name+'</span><b class="'+(ok?'positive':'')+'">'+(ok?'✓':'Pendente')+'</b></div>').join('')+'<small>Confirme fisicamente que o fundo ficou separado antes de encerrar.</small>';
}
function updateCount(){
 const n=countTotal(counts),f=countTotal(fundCounts),e=expected(),diff=n-e;
 for(let i=0;i<DEN.length;i++){ $('totalSub'+i).textContent=money(DEN[i]*counts[i]);if($('fundSub'+i))$('fundSub'+i).textContent=money(DEN[i]*fundCounts[i]);}
 
 $('countExpected').textContent=money(e);$('countMovement').textContent=money(state.movement);$('countAdjustmentRow').hidden=!state.adjustment;$('countAdjustment').textContent=money(state.adjustment);
 $('noteTotal').textContent=money(counts.slice(0,7).reduce((s,c,i)=>s+c*DEN[i],0));$('coinTotal').textContent=money(counts.slice(7).reduce((s,c,i)=>s+c*DEN[i+7],0));
 $('physical').textContent=money(n);$('quickTotal').textContent=money(n);setDiff('quickDiff',dirtyTotal||state.movementCounts?diff:null);setDiff('difference',dirtyTotal||state.movementCounts?diff:null);
 $('sendValue').textContent=dirtyTotal||state.movementCounts?money(n):'—';
 $('sendDenoms').innerHTML=counts.map((q,i)=>q?`<div><span>${q} × ${money(DEN[i])}</span><strong>${money(q*DEN[i])}</strong></div>`:'').join('')||'<p>Nenhuma cédula ou moeda informada.</p>';
 $('sendNote').textContent=dirtyTotal||!state.movementCounts?'Prévia: salve a conferência para confirmar.':'Valor exclusivo do movimento; fundo não incluído.';
 $('totalTabNotes').textContent=$('noteTotal').textContent;$('totalTabCoins').textContent=$('coinTotal').textContent;
 $('fundExpected').textContent=money(state.fund);$('fundPhysical').textContent=money(f);$('fundNoteTotal').textContent=money(fundCounts.slice(0,7).reduce((s,c,i)=>s+c*DEN[i],0));$('fundCoinTotal').textContent=money(fundCounts.slice(7).reduce((s,c,i)=>s+c*DEN[i+7],0));setDiff('fundDifference',dirtyFund||state.fundCounts?f-state.fund:null);$('fundTabNotes').textContent=$('fundNoteTotal').textContent;$('fundTabCoins').textContent=$('fundCoinTotal').textContent;$('fundQuickTotal').textContent=money(f);setDiff('fundQuickDiff',dirtyFund||state.fundCounts?f-state.fund:null);
 updateChecklist();focusUpdate();
 const target=suggestFund(state.fund).counts,has=dirtyFund||!!state.fundCounts;
 const lack=DEN.map((d,i)=>({d,i})).filter(({d,i})=>d<=1000&&target[i]>0&&fundCounts[i]<target[i]).map(({d,i})=>money(d)+' ('+(target[i]-fundCounts[i])+' a menos)');
 const high=fundCounts.slice(0,3).reduce((a,q,i)=>a+q*DEN[i],0),suggestHigh=target.slice(0,3).reduce((a,q,i)=>a+q*DEN[i],0);
 $('fundAlerts').textContent=!has?'Confira o fundo para comparar a distribuição de troco.':(lack.length?'Abaixo da composição sugerida: '+lack.join(', ')+'. ':'Notas pequenas e moedas atendem à sugestão. ')+(high>suggestHigh?'Notas de R$ 50 ou mais acima da referência.':'')+' Referência orientativa; não é divergência financeira.';
}
function editQty(kind,i,x){if(kind==='fund'?state.fundLocked:state.closed)return;const arr=kind==='fund'?fundCounts:counts;arr[i]=Math.max(0,Math.min(100000,Math.floor(Number(x)||0)));document.querySelector('[data-kind="'+kind+'"][data-qty="'+i+'"]').value=arr[i];if(kind==='fund'){dirtyFund=true;$('fundSaved').textContent='Contagem em edição — salve para concluir.'}else{dirtyTotal=true;$('countSaved').textContent='Contagem em edição — salve para concluir.'}saveDraft(kind);updateCount();}
document.addEventListener('input',e=>{if(e.target.matches('[data-qty]'))editQty(e.target.dataset.kind,Number(e.target.dataset.qty),e.target.value)});
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||!state)return;if(b.dataset.plus!==undefined){const i=Number(b.dataset.plus);editQty(b.dataset.kind,i,(b.dataset.kind==='fund'?fundCounts:counts)[i]+1)}if(b.dataset.minus!==undefined){const i=Number(b.dataset.minus);editQty(b.dataset.kind,i,(b.dataset.kind==='fund'?fundCounts:counts)[i]-1)}if(b.dataset.edit){const r=state.records.find(x=>x.id===b.dataset.edit);if(r&&!r.locked){navigate('register');editing=r;$('entryTitle').textContent='Editar fechamento X';$('pdv').value=r.pdv;$('amount').value=fmtInput(r.amount);$('recordDate').value=r.date;$('recordTime').value=r.time;$('recordDetails').open=true;$('editReasonWrap').hidden=false;$('editReason').required=true;$('cancelEdit').hidden=false;$('saveRecord').textContent='Salvar correção';previewValue();}}if(b.dataset.void){const r=state.records.find(x=>x.id===b.dataset.void);if(!r)return;const reason=await askText('O lançamento será cancelado e permanecerá na auditoria.',{title:'Cancelar fechamento X?',tone:'danger',label:'Cancelar registro',details:[['PDV',r.pdv],['Valor',money(r.amount)]]});if(reason?.trim())await mutate('void',{id:b.dataset.void,reason})}if(b.dataset.image){try{const r=await api('image',undefined,{id:b.dataset.image});if(r.image){$('detailImage').src=r.image;$('imageDialog').showModal()}}catch(e){toast(e.message,'danger')}}if(b.dataset.start){try{const ok=await load(b.dataset.start,b.dataset.end);if(ok&&start===b.dataset.start&&end===b.dataset.end)navigate(b.dataset.destination||'dashboard')}catch{}}});
$('closeDialog').onclick=()=>$('imageDialog').close();$('zero').onclick=async()=>{if(await askConfirm('Todas as quantidades em edição voltarão a zero. A última conferência salva permanece até uma nova gravação.',{title:'Zerar contagem?',label:'Zerar',tone:'danger'})){counts=DEN.map(()=>0);dirtyTotal=true;saveDraft('total');renderDen();updateCount();$('countSaved').textContent='Contagem em edição — salve para concluir.'}};
$('zeroFund').onclick=async()=>{if(await askConfirm('As quantidades em edição voltarão a zero. O valor esperado do fundo não será alterado.',{title:'Zerar contagem do fundo?',label:'Zerar',tone:'danger'})){fundCounts=DEN.map(()=>0);dirtyFund=true;saveDraft('fund');renderDen();updateCount();$('fundSaved').textContent='Contagem em edição — salve para concluir.'}};
$('saveFundCount').onclick=()=>mutate('fund_count',{counts:fundCounts,reason:$('fundReason').value});
$('fundReason').oninput=()=>{dirtyFund=true;saveDraft('fund');draftStatus()};$('countReason').oninput=()=>{dirtyTotal=true;saveDraft('total');draftStatus();updateChecklist()};
$('counterQuick').onclick=()=>$('counterSummary').scrollIntoView({behavior:'smooth'});$('fundQuick').onclick=()=>$('fundSummary').scrollIntoView({behavior:'smooth'});
$('saveCount').onclick=()=>mutate('movement_count',{counts,reason:$('countReason').value});$('closeWeek').onclick=openWizard;$('reopenWeek').onclick=async()=>{const reason=await askText('A reabertura será registrada na auditoria. Informe o motivo.',{title:'Reabrir período?',label:'Reabrir período'});if(reason?.trim())mutate('reopen',{reason})};
let wizardStep=0,wizardVersion=null,wizardContext='';
function closeWizard(){if($('wizardDialog').open)$('wizardDialog').close()}
function openWizard(){
 if(!state||busy||actionOpen())return;const ready=closingReadiness(state,{dirty:dirtyTotal,today:today()});if(!ready.allowed){toast('Selecione um período aberto válido, sem sobreposição.','warning');return}
 const key=start+':'+end;if(wizardContext!==key||wizardVersion!==state.version){wizardContext=key;wizardVersion=state.version;wizardStep=0}
 renderWizard();$('wizardDialog').showModal();$('wizardClose').focus()
}
function renderWizard(){
 const ready=closingReadiness(state,{dirty:dirtyTotal,today:today()}),physical=state.movementPhysical;
 $('wizardProgress').innerHTML=[0,1,2,3].map(i=>'<span class="'+(i<=wizardStep?'done':'')+'"></span>').join('');
 $('wizardBack').disabled=wizardStep===0;$('wizardNext').disabled=false;$('wizardNext').textContent='Próxima etapa';
 const rows=(pairs)=>'<div class="summary-lines">'+pairs.map(([k,v])=>'<div>'+esc(k)+'<strong>'+esc(v)+'</strong></div>').join('')+'</div>';
 let html='';
 if(wizardStep===0){html='<h3>1. Revisar fechamentos X</h3><p>Verifique os lançamentos do período e confirme a revisão.</p>'+rows([['Registros ativos',String(active().length)],['Total das X',money(state.movement)]])+'<label class="check"><input id="wizardReviewed" type="checkbox"> Revisei todas as X deste período.</label><button id="wizardReviewRecords" class="full" type="button">Consultar registros</button>'}
 else if(wizardStep===1){html='<h3>2. Conferir dinheiro físico</h3><p>O fundo não integra o movimento a enviar.</p>'+rows([['Saldo esperado',money(state.expected)],['Físico salvo',physical===null?'Não conferido':money(physical)]])+(ready.counted?'<p class="positive">✓ Conferência salva.</p>':'<p>Salve a conferência exclusiva do movimento antes de avançar.</p>');if(!ready.counted)$('wizardNext').textContent='Ir à conferência'}
 else if(wizardStep===2){html='<h3>3. Validar resultado</h3>'+rows([['Resultado',diffText(state.movementDiff)],['Observação',state.countReason||'—']])+'<p>Investigue e justifique toda sobra ou falta antes do encerramento.</p>';if(!ready.justified)$('wizardNext').textContent='Revisar conferência'}
 else{html='<h3>4. Encerrar movimento</h3>'+rows([['Período',dateLabel(start)+' a '+dateLabel(end)],['Valor físico a enviar',physical===null?'—':money(physical)],['Fundo permanece na loja',money(state.fund)]])+'<label class="check"><input id="wizardSeparated" type="checkbox"> Confirmei a separação física do fundo e do movimento.</label>';$('wizardNext').textContent='Encerrar movimento';$('wizardNext').disabled=!ready.justified}
 $('wizardBody').innerHTML=html;const review=$('wizardReviewRecords');if(review)review.onclick=()=>{closeWizard();navigate('register')};
}
$('wizardClose').onclick=closeWizard;$('wizardBack').onclick=()=>{wizardStep=Math.max(0,wizardStep-1);renderWizard()};
$('wizardNext').onclick=async()=>{
 if(!state||busy||wizardVersion!==state.version)return;
 const ready=closingReadiness(state,{dirty:dirtyTotal,today:today()});
 if(wizardStep===0&&!$('wizardReviewed')?.checked){$('wizardReviewed').focus();return}
 if((wizardStep===1&&!ready.counted)||(wizardStep===2&&!ready.justified)){closeWizard();navigate('counter');$('counterSummary').scrollIntoView({behavior:'smooth'});return}
 if(wizardStep<3){wizardStep++;renderWizard();return}
 if(!ready.justified||!$('wizardSeparated')?.checked){$('wizardSeparated')?.focus();return}
 closeWizard();if(await askConfirm('O período será encerrado e o próximo ciclo começará automaticamente. O fundo permanece na loja.',{title:'Confirmar encerramento',label:'Encerrar movimento',details:[['Valor físico',money(state.movementPhysical)],['Resultado',diffText(state.movementDiff)]]})){await mutate('close');wizardStep=0;wizardContext=''}
};
$('dispatch').onclick=async()=>{if(!state||busy)return;const reference=await askText('Confirme apenas se o dinheiro do movimento foi realmente separado e retirado. Este registro não transfere dinheiro.',{title:'Registrar retirada?',label:'Confirmar retirada',details:[['Valor físico',money(state.movementPhysical)]],input:{label:'Referência do malote ou observação (opcional)',required:false,maxLength:120}});if(reference!==null)mutate('dispatch',{reference})};
$('cancelDispatch').onclick=async()=>{const reason=await askText('O cancelamento do registro não estorna o dinheiro físico.',{title:'Cancelar registro da retirada?',tone:'danger',label:'Cancelar retirada'});if(reason?.trim())mutate('dispatch_void',{reason})};
$('settingsForm').onsubmit=async e=>{e.preventDefault();try{await mutate('settings',{mode:$('mode').value,adjustment:Number($('adjustSign').value)*inputCents($('adjustAmount').value||'0'),reason:$('adjustReason').value})}catch(e){toast(e.message,'danger')}};

let quickContext='',quickSubmitting=false,sessionEntries=[];
function closeQuick(){if($('quickDialog').open)$('quickDialog').close()}
function quickContextKey(){return start+':'+end+':'+Boolean(automatic)}
function quickPreview(){
 const raw=$('quickAmount').value,pdv=$('quickPDV').value,date=$('quickDate').value,time=$('quickTime').value,h=$('quickHint');h.hidden=true;
 try{const amount=inputCents(raw||'0');$('quickPreview').textContent=money(amount);if(!raw.trim())return;
 const same=state?.records?.filter(r=>!r.voided&&r.date===date&&samePDV(r.pdv,pdv))||[];
 const warning=same.some(r=>r.time===time)?'Este PDV já possui X neste horário. Revise antes de salvar.':same.some(r=>r.amount===amount)?'Possível repetição: mesmo PDV e valor no dia.':amount===0?'Fechamento zerado será registrado.':'';
 h.textContent=warning;h.hidden=!warning;h.className=amount===0&&!same.length?'positive':'quick-hint-warning';
 }catch{$('quickPreview').textContent='—';h.textContent='Informe um valor válido.';h.className='negative';h.hidden=false}
}
function clearQuickFields(keepDate=false){$('quickPDV').value='';$('quickAmount').value='';if(!keepDate)$('quickDate').value=today()>=start&&today()<=end?today():end;$('quickDate').min=start;$('quickDate').max=end;$('quickTime').value=nowTime();$('quickError').hidden=true;$('quickStatus').hidden=true;quickPreview()}
function openQuick({resume=false}={}){
 if(!state||busy||$('app').classList.contains('privacy')||document.querySelector('dialog[open]'))return;
 setFloating(false);
 if(state.closed||(automatic&&state.cycle.waiting)){toast('Selecione um ciclo aberto antes de registrar uma X.','warning');return}
 const context=quickContextKey();if(!resume&&quickContext!==context){quickContext=context;sessionEntries=[];clearQuickFields()}else if(!resume&&!$('quickPDV').value&&!$('quickAmount').value){clearQuickFields(true)}
 renderQuickSession();renderFavorites();quickPreview();$('quickDialog').showModal();$('quickPDV').focus();
}
document.querySelectorAll('[data-quick="record"]').forEach(b=>b.onclick=()=>openQuick());
$('quickClose').onclick=closeQuick;$('quickFull').onclick=()=>{closeQuick();navigate('register')};$('quickAmount').oninput=quickPreview;$('quickDate').onchange=$('quickTime').onchange=quickPreview;
$('quickDialog').addEventListener('click',e=>{if(e.target===$('quickDialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeQuick()}});
$('quickForm').onsubmit=async e=>{
 e.preventDefault();if(quickSubmitting||busy||!state||state.closed||actionOpen())return;
 const next=e.submitter?.value==='next',context=quickContextKey();let closedForSave=false,saved=false;
 quickSubmitting=true;$('quickSave').disabled=$('quickSaveNext').disabled=true;$('quickError').hidden=true;$('quickStatus').hidden=true;
 try{
  const {date,time,pdv,amount,repeated}=validateQuickRecord(state,{date:$('quickDate').value,time:$('quickTime').value,pdv:$('quickPDV').value,rawAmount:inputRaw($('quickAmount').value)},automatic);
  closeQuick();closedForSave=true;
  if(repeated&&!await askConfirm('Este PDV já tem o mesmo valor nesta data. Confirme apenas se for outro fechamento.',{title:'Possível duplicidade',label:'Registrar mesmo assim',details:[['PDV',pdv],['Valor',money(amount)]]}))return;
  saved=await mutate('record',{date,time,pdv,amount,allowRepeat:repeated});if(!saved){$('quickError').textContent='Lançamento não confirmado. Consulte os registros antes de tentar novamente.';$('quickError').hidden=false}if(saved){sessionEntries.push({pdv,amount,date,time});clearQuickFields(true);renderQuickSession();$('quickSession').open=true;$('quickStatus').textContent='✓ PDV '+pdv+' · '+money(amount)+' registrado.';$('quickStatus').hidden=false;if(navigator.vibrate&&!matchMedia('(prefers-reduced-motion: reduce)').matches)try{navigator.vibrate(20)}catch{}}
 }catch(err){$('quickError').textContent=err.message;$('quickError').hidden=false}
 finally{
  quickSubmitting=false;$('quickSave').disabled=$('quickSaveNext').disabled=false;
  if(closedForSave&&session&&state&&context===quickContextKey()&&(!saved||next))openQuick({resume:true});
 }
};
function renderQuickSession(){
 const total=sessionEntries.reduce((s,r)=>s+r.amount,0);$('sessionCount').textContent='· '+sessionEntries.length+' X · '+money(total);
 $('sessionList').innerHTML=sessionEntries.length?[...sessionEntries].reverse().map(r=>'<div class="row"><span>PDV '+esc(r.pdv)+' · '+esc(r.time)+'</span><strong>'+money(r.amount)+'</strong></div>').join(''):'<p>Nenhuma X registrada nesta sessão.</p>';
}
$('sessionReset').onclick=()=>{sessionEntries=[];renderQuickSession();$('quickStatus').textContent='Resumo limpo. Os lançamentos salvos permanecem no sistema.';$('quickStatus').hidden=false};
function renderFavorites(){$('quickFavorites').innerHTML=favoritePDVs.map(p=>'<button type="button" data-favorite="'+esc(p)+'">'+esc(p)+'</button>').join('');$('favoritePDV').textContent=favoritePDVs.some(x=>samePDV(x,$('quickPDV').value))?'★ Remover favorito':'☆ Favoritar PDV'}
$('quickPDV').oninput=()=>{renderFavorites();quickPreview()};
$('quickFavorites').onclick=e=>{const b=e.target.closest('[data-favorite]');if(b){$('quickPDV').value=b.dataset.favorite;renderFavorites();quickPreview();$('quickAmount').focus()}};
$('favoritePDV').onclick=()=>{const pdv=$('quickPDV').value.trim();if(!/^\d{1,8}$/.test(pdv)){$('quickError').textContent='Informe o PDV para favoritar.';$('quickError').hidden=false;return}if(favoritePDVs.some(x=>samePDV(x,pdv)))favoritePDVs=favoritePDVs.filter(x=>!samePDV(x,pdv));else if(favoritePDVs.length<8)favoritePDVs.push(pdv);else{$('quickError').textContent='Limite de oito favoritos.';$('quickError').hidden=false;return}savePreference('favorites',favoritePDVs);renderFavorites()};
function previewValue(){try{$('entryValue').textContent=money(inputCents($('amount').value||'0'))}catch{$('entryValue').textContent='—'}}
function resetRecord(keepDate=false){editing=null;$('entryTitle').textContent='Novo fechamento X';$('pdv').value='';$('amount').value='';if(!keepDate)$('recordDate').value=today()>=start&&today()<=end?today():end;$('recordTime').value=nowTime();$('recordDate').min=start;$('recordDate').max=end;$('recordDetails').open=false;$('editReason').value='';$('editReason').required=false;$('editReasonWrap').hidden=true;$('cancelEdit').hidden=true;$('saveRecord').textContent='Registrar movimento';previewValue()}
$('amount').oninput=previewValue;$('cancelEdit').onclick=()=>resetRecord(true);
$('recordForm').onsubmit=async e=>{e.preventDefault();if(busy||actionOpen()||!state||state.closed)return;try{const date=$('recordDate').value,time=$('recordTime').value,pdv=$('pdv').value,amount=inputCents($('amount').value);if(date<start||date>end)throw Error('A data deve pertencer ao período selecionado.');const repeated=active().some(r=>r.id!==editing?.id&&r.date===date&&samePDV(r.pdv,pdv)&&r.amount===amount);if(repeated&&!await askConfirm('Este PDV já tem o mesmo valor nesta data. Confirme apenas se for outro fechamento.',{title:'Possível duplicidade',label:'Registrar mesmo assim',details:[['PDV',pdv],['Valor',money(amount)]]}))return;const ok=await mutate(editing?'edit':'record',{date,time,pdv,amount,id:editing?.id,reason:$('editReason').value,allowRepeat:repeated});if(ok){resetRecord(true);$('pdv').focus()}}catch(e){toast(e.message,'danger')}};
function addBatchRow(pdv='',amount=''){
 if($('batchRows').children.length>=30)return;
 const div=document.createElement('div');div.className='batch-row';div.innerHTML='<input class="batch-pdv" inputmode="numeric" maxlength="8" aria-label="PDV do lote" placeholder="PDV"><input class="batch-amount" inputmode="decimal" title="Digite os centavos também ou use vírgula" aria-label="Valor do lote" placeholder="0,00"><button type="button" aria-label="Remover linha">×</button>';
 div.children[0].value=pdv;div.children[1].value=amount;div.lastElementChild.onclick=()=>{div.remove();if(!$('batchRows').children.length)addBatchRow();updateBatch()};$('batchRows').append(div);
}
function resetBatch(){ $('batchRows').replaceChildren();addBatchRow();$('batchDate').value=today()>=start&&today()<=end?today():end;$('batchDate').min=start;$('batchDate').max=end;$('batchTime').value=nowTime();updateBatch()}
function updateBatch(){const rows=[...$('batchRows').children];let total=0;for(const row of rows){try{total+=inputCents(row.children[1].value||'0')}catch{}}$('batchTotal').textContent=rows.length+' linha(s) · Soma dos valores: '+money(total);const disabled=!state||state.closed||(automatic&&state.cycle.waiting);$('batchPanel').querySelectorAll('input,button').forEach(el=>el.disabled=disabled)}
$('addBatch').onclick=()=>{addBatchRow();updateBatch()};$('batchRows').oninput=updateBatch;
$('saveBatch').onclick=async()=>{if(busy||actionOpen()||!state||state.closed)return;try{
 const date=$('batchDate').value,time=$('batchTime').value;if(!validDate(date)||date<start||date>end||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Informe data e horário válidos dentro do período.');
 const rows=[...$('batchRows').children].map(row=>({pdv:row.children[0].value.trim(),raw:row.children[1].value.trim()})).filter(r=>r.pdv||r.raw);
 if(!rows.length)throw Error('Adicione pelo menos um PDV e valor.');
 const entries=rows.map(r=>{if(!/^\d{1,8}$/.test(r.pdv)||!r.raw)throw Error('Preencha PDV e valor em todas as linhas.');return {pdv:r.pdv,amount:inputCents(r.raw),date,time}});
 if(entries.some((r,i)=>entries.slice(0,i).some(x=>samePDV(x.pdv,r.pdv))))throw Error('PDV repetido no lote. Lance fechamentos com horários diferentes individualmente.');
 for(const r of entries){if(active().some(x=>x.date===date&&x.time===time&&samePDV(x.pdv,r.pdv)))throw Error('PDV '+r.pdv+' já possui X na mesma data e hora.');const repeated=active().some(x=>x.date===date&&x.amount===r.amount&&samePDV(x.pdv,r.pdv));if(repeated&&!await askConfirm('Este PDV já tem o mesmo valor no dia. Confirme outro fechamento.',{title:'Possível duplicidade',label:'Confirmar repetição',details:[['PDV',r.pdv],['Valor',money(r.amount)]]}))return;r.allowRepeat=repeated}
 if(!await askConfirm('A regra do período determina o acumulado.',{title:'Registrar '+entries.length+' X?',label:'Salvar lote',details:[['Soma dos valores',money(entries.reduce((a,r)=>a+r.amount,0))]]}))return;
 if(await mutate('record_batch',{entries})){resetBatch();toast(entries.length+' X registradas com sucesso.','success')}
 }catch(e){toast(e.message,'danger')}};
const stamp=at=>at?new Date(at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Data não registrada';
function renderComparison(){const closed=historyData.filter(w=>w.closed).slice(0,6).reverse(),max=Math.max(1,...closed.map(w=>w.movement));$('historyCompare').innerHTML=closed.length?'<h2>Comparativo dos últimos ciclos encerrados</h2><small>Total das X, sem fundo e sem ajustes. Períodos podem ter durações diferentes.</small>'+closed.map(w=>'<div class="comparison-entry"><div class="row"><small>'+dateLabel(w.start)+' – '+dateLabel(w.end)+'</small><strong>'+money(w.movement)+'</strong></div><div class="rank-track"><div style="width:'+Math.max(0,100*w.movement/max)+'%"></div></div></div>').join(''):'<p>Nenhum ciclo encerrado para comparar.</p>'}
function renderHistory(){const expanded=new Set([...$('historyList').querySelectorAll('details[open]')].map(d=>d.dataset.cycle));renderComparison();
 const ds=historyData.filter(w=>w.closed&&w.movementPhysical!==null);
 $('dispatchHistory').innerHTML=ds.length?ds.map(w=>'<div class="dispatch-row"><div class="row wrap"><strong>'+dateLabel(w.start)+' a '+dateLabel(w.end)+'</strong><span class="pill '+(w.dispatch&&!w.dispatch.voided?'':'warn')+'">'+(w.dispatch?.voided?'Cancelada':w.dispatch?(w.dispatch.receiptConfirmedAt?'Envio confirmado':'Retirada registrada · envio pendente'):'Pendente')+'</span></div><p>'+ (w.dispatch?money(w.dispatch.amount)+' · '+esc(w.dispatch.reference||'Sem referência')+' · '+stamp(w.dispatch.at):'Retirada não registrada')+'</p><button data-start="'+w.start+'" data-end="'+w.end+'" data-destination="counter">Ver movimento</button></div>').join(''):'<p>Nenhum movimento encerrado com contagem.</p>';

 const filter=$('historyFilter').value,items=historyData.filter(w=>filter==='all'||(filter==='closed'?w.closed:!w.closed));
 $('historyList').innerHTML=items.length?items.map(w=>`<article class="history-card"><div class="panel-head"><div><strong>${dateLabel(w.start)} a ${dateLabel(w.end)}</strong><small>${w.records} registro(s) de PDV</small></div><span class="pill ${w.closed?'':'warn'}">${w.closed?'Encerrado':'Em aberto'}</span></div><small>${w.movementPhysical===null?'Saldo esperado':'Saldo físico'}</small><div class="history-value">${money(w.movementPhysical??w.expected)}</div><div class="history-badges"><span class="${diffClass(w.movementDiff)}">${diffText(w.movementDiff)}</span>${w.dispatch&&!w.dispatch.voided?'<span class="pill '+(w.dispatch.receiptConfirmedAt?'':'warn')+'">'+(w.dispatch.receiptConfirmedAt?'Envio confirmado':'Envio pendente')+'</span>':''}</div><details data-cycle="${w.start}:${w.end}" ${expanded.has(w.start+':'+w.end)?'open':''}><summary>Ver detalhes</summary><div class="summary-lines"><div>Total das X<strong>${money(w.movement)}</strong></div><div>Saldo esperado<strong>${money(w.expected)}</strong></div><div>Físico<strong>${w.movementPhysical===null?'—':money(w.movementPhysical)}</strong></div><div>Retirada<strong>${w.dispatch&&!w.dispatch.voided?money(w.dispatch.amount):'Não registrada'}</strong></div>${w.dispatch&&!w.dispatch.voided?'<div>Retirada registrada em<strong>'+stamp(w.dispatch.at)+'</strong></div><div>Envio<strong>'+(w.dispatch.receiptConfirmedAt?'Confirmado em '+stamp(w.dispatch.receiptConfirmedAt):'Aguardando confirmação')+'</strong></div>':''}${w.legacyPhysical!==null?'<div>Contagem conjunta histórica<strong>'+money(w.legacyPhysical)+'</strong></div>':''}</div><button class="full" data-start="${w.start}" data-end="${w.end}" data-destination="counter">Abrir movimento</button></details></article>`).join(''):'<div class="empty">Nenhum ciclo neste filtro.</div>';
}
async function history(){try{historyData=await api('history');renderHistory()}catch(e){toast(e.message,'danger')}}
$('refreshHistory').onclick=history;$('historyFilter').onchange=renderHistory;
async function loadFundHistory(){try{const entries=await api('fund_history');$('fundHistoryList').innerHTML=entries.length?entries.map(f=>`<article class="history-card"><div class="panel-head"><div><strong>${stamp(f.at)}</strong><small>${esc(f.by)}${f.legacy?' · Histórico anterior':''}</small></div><span class="pill">Conferência</span></div><div class="history-value">${money(f.physical)}</div><span class="${diffClass(f.diff)}">${f.target===null?'Meta histórica não registrada':diffText(f.diff)}</span><details><summary>Ver detalhes</summary><div class="summary-lines"><div>Fundo esperado na data<strong>${f.target===null?'—':money(f.target)}</strong></div>${f.counts.map((q,i)=>q?'<div>'+q+' × '+money(DEN[i])+'<strong>'+money(q*DEN[i])+'</strong></div>':'').join('')}</div>${f.reason?'<p>'+esc(f.reason)+'</p>':''}</details></article>`).join(''):'<div class="empty">Nenhuma conferência registrada.</div>'}catch(e){toast(e.message,'danger')}}
$('refreshFundHistory').onclick=loadFundHistory;
$('backup').onclick=async()=>{if(!await askConfirm('O arquivo contém dados financeiros internos. Guarde-o em local seguro.',{title:'Exportar backup da loja?',label:'Exportar backup',tone:'info'}))return;try{const data=await api('backup');const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='Backup_Fundo_Troco_'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);toast('Backup exportado.','success')}catch(e){toast(e.message,'danger')}};
const numeric=n=>n===null?'Não conferido':n/100;
function movementRows(){return [['Total das X',state.movement/100],['Ajuste do movimento',state.adjustment/100],['Saldo esperado do movimento',expected()/100],['Movimento físico',numeric(state.movementPhysical)],['Divergência',numeric(state.movementDiff)],['Justificativa',state.movementCounts?state.countReason||'':''],['Retirada registrada',state.dispatch&&!state.dispatch.voided?state.dispatch.amount/100:'Não'],['Referência',state.dispatch&&!state.dispatch.voided?state.dispatch.reference:'']]}
function fundRows(){return [['Fundo configurado atual',state.fund/100],['Meta da última conferência',numeric(state.fundCountExpected)],['Fundo físico',numeric(state.fundPhysical)],['Divergência na conferência',numeric(state.fundPhysical===null||state.fundCountExpected===null?null:state.fundPhysical-state.fundCountExpected)],['Data da conferência',stamp(state.fundCountAt)],['Justificativa',state.fundCountReason||'']]}
const headRows=()=>[['Fundo de Troco 360','Loja '+session.store],['Período',start,end]];
const denRows=(arr,fund=false)=>[['Denominação (R$)','Quantidade','Subtotal (R$)'],...DEN.slice(0,fund?-1:undefined).map((d,i)=>[d/100,arr?arr[i]:'—',arr?d*arr[i]/100:'—'])];
$('excel').onclick=async()=>{try{const wb=new ExcelJS.Workbook();const sheets=[['Movimento',[...headRows(),...movementRows(),...denRows(state.movementCounts)]],['Fundo',[['Fundo de Troco 360','Loja '+session.store],...fundRows(),...denRows(state.fundCounts,true)]],['Fechamentos',[['Data','Hora','PDV','Valor (R$)','Responsável','Status'],...state.records.map(r=>[r.date,r.time,r.pdv,r.amount/100,r.by,r.voided?'Cancelado':'Ativo'])]],['Ranking PDVs',[['PDV','Valor (R$)','Registros'],...state.ranking.map(r=>[r.pdv,r.amount/100,r.quantity])]],['Auditoria',[['Data/hora','Responsável','Ação','Descrição legível','Registro original'],...state.audit.map(a=>[auditDateTime(a.at),a.by,AUDIT_ACTIONS[a.action]||a.action,auditReadable(a),a.detail])]]];if(state.legacyCount)sheets.push(['Histórico conjunto',denRows(state.counts)]);for(const [name,rows] of sheets){const s=wb.addWorksheet(name);s.addRows(rows);s.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};s.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF123D35'}};s.columns.forEach(c=>c.width=31)}const url=URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));const a=document.createElement('a');a.href=url;a.download='Fundo_Troco_'+start+'_'+end+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)}catch(e){toast('Falha ao exportar Excel: '+e.message,'danger')}};
let receiptBlob=null,receiptSnapshot=null,receiptMessage='';
function closeReceipt(){if($('receiptDialog').open)$('receiptDialog').close()}
function receiptRows(d){return [['Saldo esperado',money(d.expected)],['Saldo físico',money(d.physical)],['Resultado',diffText(d.diff)],['Valor retirado',d.withdrawn===null?'Não registrado':money(d.withdrawn)],['Referência',d.reference||'—'],['Retirada registrada em',d.dispatchAt?stamp(d.dispatchAt):'—']]}
async function makeReceiptImage(d,store){
 const canvas=document.createElement('canvas');canvas.width=900;canvas.height=1120;const c=canvas.getContext('2d');c.fillStyle='#f0f5f2';c.fillRect(0,0,900,1120);c.fillStyle='#133f35';c.fillRect(0,0,900,215);
 c.fillStyle='#b8e7d3';c.font='bold 27px system-ui';c.fillText('FUNDO DE TROCO 360',45,60);c.fillStyle='white';c.font='bold 39px system-ui';c.fillText('Comprovante de movimento',45,114);c.font='25px system-ui';c.fillText('Loja '+store+' · '+dateLabel(d.start)+' a '+dateLabel(d.end),45,165);
 c.fillStyle='#fff';c.fillRect(36,240,828,752);
 let y=300;for(const [label,value] of receiptRows(d)){c.fillStyle='#566c65';c.font='23px system-ui';c.fillText(label,65,y);c.fillStyle=label==='Resultado'?(d.diff<0?'#b53742':'#147c60'):'#19352d';c.font='bold 30px system-ui';c.fillText(String(value),65,y+40,768);c.strokeStyle='#dde8e1';c.beginPath();c.moveTo(65,y+57);c.lineTo(835,y+57);c.stroke();y+=108}
 c.fillStyle='#147c60';c.font='bold 25px system-ui';c.fillText('Fundo não incluído no movimento.',45,1050);c.fillStyle='#526965';c.font='19px system-ui';c.fillText('Controle interno · não é comprovante bancário.',45,1087);return new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
}
$('digitalReceipt').onclick=async()=>{
 try{
  if(!withdrawalActions(state).whatsapp)return;
  const d=receiptData(state);receiptSnapshot=d;receiptBlob=null;receiptMessage=withdrawalShareText(state,session.store);
  $('receiptPreview').innerHTML='<div class="receipt-preview-card"><div class="receipt-head"><small>FUNDO DE TROCO 360 · LOJA '+esc(session.store)+'</small><h2>Resumo do movimento</h2><small>'+dateLabel(d.start)+' a '+dateLabel(d.end)+'</small></div><div class="receipt-body">'+receiptRows(d).map(([k,v])=>'<div><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong></div>').join('')+'<p class="positive">Fundo não incluído no movimento.</p></div></div>';
  $('receiptWhatsAppText').href='https://wa.me/?text='+encodeURIComponent(receiptMessage);$('receiptWhatsAppText').hidden=true;
  $('receiptShare').disabled=true;$('receiptDialog').showModal();
  try{const blob=await makeReceiptImage(d,session.store);if(receiptSnapshot===d&&blob)receiptBlob=blob}catch{}
  if(receiptSnapshot===d){$('receiptShare').disabled=false;const file=receiptBlob?new File([receiptBlob],'Resumo_Movimento.png',{type:'image/png'}):null;const native=!!file&&!!navigator.share&&!!navigator.canShare?.({files:[file]});$('receiptShare').textContent=native?'Compartilhar imagem · escolha WhatsApp':'Abrir WhatsApp com texto';$('receiptWhatsAppText').hidden=!native}
 }catch(e){toast(e.message,'danger')}
};
$('receiptClose').onclick=closeReceipt;
$('receiptShare').onclick=async()=>{
 if(!receiptSnapshot)return;const file=receiptBlob?new File([receiptBlob],'Resumo_Movimento.png',{type:'image/png'}):null;
 try{if(file&&navigator.share&&navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'Resumo do movimento'});return}window.open('https://wa.me/?text='+encodeURIComponent(receiptMessage),'_blank','noopener,noreferrer')}
 catch(e){if(e.name!=='AbortError'){$('receiptWhatsAppText').hidden=false;}}
};
$('prosegurForm').onclick=()=>{
 if(!state||!withdrawalActions(state).form)return;
 window.open(CORPORATE_WITHDRAWAL_FORM,'_blank','noopener,noreferrer');
};
// Confirmação manual compartilhada pelo servidor; lembretes são locais por dispositivo.
let reminderTarget=null,reminderPolling=false,reminderSaving=false,reminderLastPoll=0;
function clearReminder(){reminderTarget=null;if($('receiptReminder').open)$('receiptReminder').close()}
function receiptKey(r){return r.start+':'+r.end+':'+r.key}
function receiptPending(){return state?.pendingReceipts||[]}
function snoozeReminder(r){if(!r)return;const until=localPref('receiptSnooze',{})||{};until[receiptKey(r)]=Date.now()+alertPrefs.interval*3600000;savePreference('receiptSnooze',until)}
function dismissReminder(){snoozeReminder(reminderTarget);clearReminder()}
function openReminder(r){
 if(!r||!session||!state||busy||reminderSaving||$('app').classList.contains('privacy')||document.querySelector('dialog[open]'))return;
 reminderTarget=r;$('reminderError').textContent='';$('reminderSummary').innerHTML='<small>Retirada registrada · Loja '+esc(session.store)+'</small><strong>'+money(r.amount)+'</strong><small>'+dateLabel(r.start)+' a '+dateLabel(r.end)+'</small><span class="pill warn">Aguardando confirmação</span>';
 $('receiptReminder').showModal();$('reminderClose').focus();
}
function renderReceiptUI(){
 if(!state||!session)return;
 const list=receiptPending(),last=state.lastMovement,dispatch=state.dispatch&&!state.dispatch.voided?state.dispatch:null;
 $('receiptAlert').hidden=!list.length||!alertPrefs.receipt;$('receiptAlertText').textContent=list.length===1?'Retirada de '+money(list[0].amount)+' · confirme o envio.':list.length+' retiradas aguardando confirmação.';
 const steps=movementSteps(last),done=steps.filter(s=>s.done).length;
 $('movementTimeline').innerHTML=last?'<div class="panel-head"><h2>Acompanhamento</h2><span class="pill '+(done===4?'':'warn')+'">'+done+'/4 etapas</span></div><div class="timeline-progress"><span style="width:'+done*25+'%"></span></div><small>'+dateLabel(last.start)+' — '+dateLabel(last.end)+'</small><ol class="movement-steps">'+steps.map((step,i)=>'<li class="'+(step.done?'done':'')+'"><span aria-hidden="true">'+(step.done?'✓':i+1)+'</span><div>'+esc(step.label)+'<small>'+(step.done?'Concluído':'Pendente')+'</small></div></li>').join('')+'</ol>':'<h2>Acompanhamento</h2><p>Nenhum movimento encerrado.</p>';
 $('receiptConfirmStatus').hidden=!dispatch;$('confirmReceiptFromMovement').hidden=!dispatch||!!dispatch.receiptConfirmedAt;
 $('receiptConfirmationLabel').textContent=dispatch?.receiptConfirmedAt?'Envio confirmado por '+dispatch.receiptConfirmedBy+' · '+stamp(dispatch.receiptConfirmedAt):'Envio do comprovante: pendente de confirmação.';
 $('receiptConfirmStatus').classList.toggle('confirmed',!!dispatch?.receiptConfirmedAt);
}
$('openReceiptReminder').onclick=()=>openReminder(receiptPending()[0]);
$('confirmReceiptFromMovement').onclick=()=>openReminder(receiptPending().find(r=>r.start===start&&r.end===end));
$('reminderClose').onclick=$('reminderLater').onclick=dismissReminder;
$('receiptReminder').addEventListener('cancel',e=>{e.preventDefault();if(!reminderSaving)dismissReminder()});
$('reminderForm').onclick=()=>window.open(CORPORATE_WITHDRAWAL_FORM,'_blank','noopener,noreferrer');
$('reminderConfirm').onclick=async()=>{
 if(!reminderTarget||!state||busy||reminderSaving)return;const r=reminderTarget,oldState=state;
 reminderSaving=true;for(const id of ['reminderConfirm','reminderClose','reminderLater','reminderForm'])$(id).disabled=true;
 try{
  const next=await api('receipt_confirm',{start,end,automatic,version:state.version,targetStart:r.start,targetEnd:r.end,dispatchKey:r.key});
  if(state===oldState){state=next;if(dirtyTotal)saveDraft('total');if(dirtyFund)saveDraft('fund');renderNotifications();renderReceiptUI();renderAudit();draftStatus();if(page==='history')history()}
  clearReminder();toast('Confirmação de envio registrada na auditoria.','success');
 }catch(e){$('reminderError').textContent=e.message}
 finally{reminderSaving=false;for(const id of ['reminderConfirm','reminderClose','reminderLater','reminderForm'])$(id).disabled=false}
};
function canShowReminder(){return !!session&&!!state&&!busy&&!document.hidden&&!document.querySelector('dialog[open]')&&!$('app').classList.contains('privacy')&&!$('app').classList.contains('menu-open')&&!$('app').classList.contains('quick-actions-open')&&!focusKind&&!editing&&!dirtyTotal&&!dirtyFund&&!(page==='register'&&($('pdv').value||$('amount').value||[...$('batchRows').querySelectorAll('input')].some(el=>el.value)))}
async function pollReminders(force=false){
 if(!session||!state||document.hidden||busy||reminderPolling||reminderSaving)return;
 const current=session,oldState=state;
 if(force||Date.now()-reminderLastPoll>=60000){
  reminderPolling=true;
  try{const {pending,statuses,smart}=await api('receipt_pending');if(session!==current||state!==oldState)return;state.pendingReceipts=pending;state.smart=smart;for(const m of [state,state.lastMovement]){const d=m?.dispatch;if(d&&!d.voided){const r=statuses.find(x=>x.start===m.start&&x.end===m.end&&x.key===(d.id||d.at));if(r){d.receiptConfirmedAt=r.receiptConfirmedAt;d.receiptConfirmedBy=r.receiptConfirmedBy}}}reminderLastPoll=Date.now();renderReceiptUI();renderNotifications();if(reminderTarget&&!pending.some(r=>receiptKey(r)===receiptKey(reminderTarget)))clearReminder()}
  catch{return}finally{reminderPolling=false}
 }
 if(canShowReminder()&&alertPrefs.receipt){const snoozed=localPref('receiptSnooze',{}),r=receiptPending().find(x=>reminderDue(x,Date.now(),snoozed[receiptKey(x)]||0));if(r){openReminder(r);if(reminderTarget)snoozeReminder(r)}}
 if(canShowReminder()&&alertPrefs.daily){const n=smartItems(state.smart,alertPrefs).find(x=>x.key.startsWith('smart:daily:')||x.key.startsWith('smart:pdv:'));if(n&&localPref('dailyAlertSeen','')!==today()){savePreference('dailyAlertSeen',today());toast(n.detail,'warning',n.title)}}
}
window.addEventListener('focus',()=>pollReminders());document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollReminders()});setInterval(pollReminders,60000);
// Pesquisa global autenticada, sem alterações financeiras.
let searchSeq=0,searchTimer,searchResults=[];
const searchPages=[['dashboard','Visão geral','dashboard saldo início'],['register','Registrar X','pdv fechamento caixa lançamento'],['counter','Movimento semanal','conferir movimento cédulas moedas'],['fund','Fundo da loja','troco conferência'],['history','Histórico e relatórios','pdf excel períodos'],['audit','Auditoria','alterações registro'],['documents','Central de documentos','drive comprovantes arquivos'],['integrations','Integrações','whatsapp google push sheets backup'],['settings','Configurações','preferências tema']];
const normalizeSearch=x=>String(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function closeGlobalSearch(){clearTimeout(searchTimer);searchSeq++;searchResults=[];if($('globalSearch').open)$('globalSearch').close();$('globalSearchResults').replaceChildren();$('globalQuery').value=''}
function openGlobalSearch(){
 if(!session||busy||!state||$('app').classList.contains('privacy')||document.querySelector('dialog[open]'))return;
 setFloating(false);if(mobileMenu.matches)setMenu(false);$('globalSearch').showModal();$('globalQuery').focus();runGlobalSearch()
}
function showSearchResults(rows,status){
 searchResults=rows;$('globalSearchStatus').textContent=status;
 $('globalSearchResults').innerHTML=rows.length?rows.map((r,i)=>'<button type="button" class="search-result" data-search-result="'+i+'"><span class="search-kind">'+esc(r.kind)+'</span><span><strong>'+esc(r.title)+'</strong><small>'+esc(r.detail)+'</small></span><span aria-hidden="true">›</span></button>').join(''):'<div class="empty">Nenhum resultado.</div>';
}
async function runGlobalSearch(){
 const query=$('globalQuery').value.trim(),seq=++searchSeq,n=normalizeSearch(query),current=session;
 const shortcuts=searchPages.filter(([page,name,terms])=>!n||normalizeSearch(name+' '+terms).includes(n)).map(([page,name])=>({kind:'Tela',title:name,detail:'Abrir funcionalidade',page}));
 if(!query||!/^(?:pdv\s*)?\d{1,12}$/i.test(query)&&!/^\d{2}\/\d{2}\/\d{4}$|^\d{4}-\d{2}-\d{2}$/.test(query)){showSearchResults(shortcuts,query?'Funcionalidades encontradas':'Atalhos · informe um PDV ou data completa para buscar registros');return}
 showSearchResults(shortcuts,'Buscando registros no servidor…');
 try{
  const data=await api('search',undefined,{q:query});
  if(seq!==searchSeq||session!==current||!$('globalSearch').open)return;
  const periods=data.periods.map(r=>({...r,kind:'Ciclo',title:dateLabel(r.start)+' a '+dateLabel(r.end),detail:'Movimento encerrado',page:'counter'}));
  const records=data.records.map(r=>({...r,kind:'PDV',title:'PDV '+r.pdv,detail:dateLabel(r.date)+' · '+r.time+' · '+money(r.amount)+(r.voided?' · Cancelado':''),page:'register'}));
  showSearchResults([...shortcuts,...periods,...records],data.truncated?'Exibindo os 30 registros mais recentes.':records.length+' registro(s) · '+periods.length+' ciclo(s)');
 }catch(e){if(seq===searchSeq&&$('globalSearch').open)showSearchResults(shortcuts,e.message)}
}
$('globalSearchToggle').onclick=openGlobalSearch;$('globalSearchClose').onclick=closeGlobalSearch;
$('globalQuery').oninput=()=>{clearTimeout(searchTimer);searchSeq++;showSearchResults([],'Digite para pesquisar…');searchTimer=setTimeout(runGlobalSearch,240)};
$('globalSearch').addEventListener('cancel',e=>{e.preventDefault();closeGlobalSearch()});
$('globalSearch').addEventListener('click',e=>{if(e.target===$('globalSearch')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeGlobalSearch()}});
async function selectSearch(r){
 if(!r||busy)return;closeGlobalSearch();
 if(r.start){
  if(page==='register'&&(editing||$('pdv').value||$('amount').value||[...$('batchRows').querySelectorAll('input')].some(el=>el.value))&&!await askConfirm('Há lançamentos em edição. Trocar o período e descartar os campos não salvos?',{title:'Abrir resultado?',label:'Abrir resultado'}))return;
  try{if(!await load(r.start,r.end))return}catch{return}
 }
 navigate(r.page);
 if(r.page==='register'&&r.date){$('recordSearch').value=String(r.pdv);$('recordFilter').value=r.date;$('recordDateFilter').open=true;filteredRecords()}
}
$('globalSearchResults').onclick=e=>{const b=e.target.closest('[data-search-result]');if(b)selectSearch(searchResults[Number(b.dataset.searchResult)])};
$('globalQuery').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();const first=$('globalSearchResults').querySelector('button');first?.focus()}if(e.key==='ArrowDown'){e.preventDefault();$('globalSearchResults').querySelector('button')?.focus()}};
$('quickReceipt').onclick=async()=>{setFloating(false);const pending=receiptPending();if(pending.length){openReminder(pending[0]);return}const last=state?.lastMovement;if(!last){toast('Nenhum movimento encerrado disponível.','info');return}try{if(await load(last.start,last.end))navigate('counter')}catch{}};
document.addEventListener('keydown',e=>{
 if(!session||busy||e.repeat||e.isComposing||document.querySelector('dialog[open]')||$('app').classList.contains('privacy')||focusKind)return;
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openGlobalSearch();return}
 if(e.target.closest?.('input,textarea,select,[contenteditable]'))return;
 if(e.altKey&&!e.ctrlKey&&!e.metaKey&&$('floatingMenu').hidden){if(e.key.toLowerCase()==='x'){e.preventDefault();openQuick()}else if(e.key.toLowerCase()==='v'){e.preventDefault();void appBack()}}
});
// Connected Edition: integrações opcionais, sem alterar o ledger.
let integrationState=null,integrationBusy=false;
function closeShareCenter(){if($('shareCenter').open)$('shareCenter').close();$('sharePreview').textContent=''}
function shareMessage(){
 if(!state||!session)return '';
 const kind=$('shareKind').value,day=$('shareDate').value;
 const lines=['FUNDO DE TROCO 360 · Loja '+session.store];
 if(kind==='leadership')return leadershipSummary(state,session.store);
 if(kind==='fund')lines.push('Fundo da loja (separado do movimento)','Fundo esperado: '+money(state.fund),'Fundo físico: '+(state.fundPhysical===null?'Não conferido':money(state.fundPhysical)),'Resultado: '+diffText(state.fundDiff));
 else if(kind==='daily'){
  const records=state.records.filter(r=>!r.voided&&r.date===day);
  lines.push('Fechamentos X · '+dateLabel(day),...records.map(r=>'PDV '+r.pdv+' · '+r.time+': '+money(r.amount)),'Soma dos registros do dia: '+money(records.reduce((sum,r)=>sum+r.amount,0)),'Não representa o acumulado progressivo.');
 }else lines.push('Período: '+dateLabel(start)+' a '+dateLabel(end),'Total das X: '+money(state.movement),'Saldo esperado: '+money(state.expected),'Saldo físico: '+(state.movementPhysical===null?'Não conferido':money(state.movementPhysical)),'Resultado: '+diffText(state.movementDiff),'Retirada: '+(state.dispatch&&!state.dispatch.voided?money(state.dispatch.amount):'Não registrada'),'Envio Prosegur: '+(state.dispatch?.receiptConfirmedAt&&!state.dispatch.voided?'Confirmado manualmente':'Não confirmado'),'Fundo não incluído.');
 return lines.join('\n');
}
function renderShare(){ $('shareDateWrap').hidden=$('shareKind').value!=='daily';$('sharePreview').textContent=shareMessage() }
$('openShareCenter').onclick=()=>{if(!state||busy||document.querySelector('dialog[open]'))return;$('shareDate').min=start;$('shareDate').max=end;$('shareDate').value=today()>=start&&today()<=end?today():end;renderShare();$('shareCenter').showModal()};
$('closeShareCenter').onclick=closeShareCenter;$('shareKind').onchange=$('shareDate').onchange=renderShare;
$('shareCenter').addEventListener('close',()=>{$('sharePreview').textContent=''});
$('shareWhatsApp').onclick=()=>{const msg=shareMessage();if(msg.length>5500){toast('Mensagem extensa. Copie o texto ou compartilhe um período menor.','warning');return}window.open('https://wa.me/?text='+encodeURIComponent(msg),'_blank','noopener,noreferrer')};
$('shareCopy').onclick=async()=>{try{await navigator.clipboard.writeText(shareMessage());toast('Mensagem copiada.','success')}catch{toast('Não foi possível copiar neste navegador.','danger')}};
function safeIntegrationLink(el,url){el.hidden=!url;if(url)el.href=url;else el.removeAttribute('href')}
function renderDocuments(){
 if(!integrationState)return;const a=$('documentStart').value,b=$('documentEnd').value,items=integrationState.documents.filter(d=>d.start===a&&d.end===b);
 $('documentList').innerHTML=items.length?items.map(d=>'<article class="history-card"><strong>'+esc(({prosegur:'Comprovante Prosegur',x:'Fechamento X',report:'Relatório'})[d.kind]||d.kind)+'</strong><small>'+esc(d.name)+' · '+stamp(d.at)+'</small><a class="button full" href="'+esc(d.link)+'" target="_blank" rel="noopener noreferrer">Abrir arquivo</a></article>').join(''):'<div class="empty">Sem arquivos neste período entre os últimos 100 armazenados.</div>';
}
async function currentSubscription(){if(!('serviceWorker'in navigator)||!('PushManager'in window))return null;const reg=await navigator.serviceWorker.getRegistration();return reg?await reg.pushManager.getSubscription():null}
async function loadIntegrations(){
 if(!session)return;const current=session;
 try{
  const s=await api('integration_status');if(session!==current)return;integrationState=s;
  $('driveStatus').textContent=s.driveReady?'Conexão verificada':s.caps.drive?'Configuração disponível · verificar':'Aguardando configuração corporativa';
  $('sheetsStatus').textContent=s.lastSheets?'Última sincronização: '+stamp(s.lastSheets):s.caps.sheets?'Pronto para sincronizar':'Aguardando configuração corporativa';
  $('backupStatus').textContent=s.lastBackupError?'A última execução apresentou falha.':s.lastBackup?'Último backup: '+stamp(s.lastBackup):'Nenhum backup enviado ao Drive.';
  $('documentStatus').textContent=s.driveReady?'Destino: pasta corporativa autorizada.':'Configure e verifique o Google Drive em Integrações.';
  $('connectDrive').disabled=!s.caps.drive;$('syncSheets').disabled=!s.caps.sheets;$('backupNow').disabled=!s.driveReady;$('autoBackup').disabled=$('saveBackupPrefs').disabled=!s.driveReady||!s.caps.schedule;$('autoBackup').checked=s.backupEnabled;$('documentUpload').disabled=!s.driveReady;
  safeIntegrationLink($('sheetsLink'),s.sheetsLink);safeIntegrationLink($('backupLink'),s.lastBackupLink);renderDocuments();
  const supported='Notification'in window&&'PushManager'in window&&'serviceWorker'in navigator;
  fillSmartPrefs();$('pushEnable').disabled=!s.caps.push||!supported;$('pushTest').disabled=$('pushDisable').disabled=true;
  $('pushStatus').textContent=!s.caps.push?'Servidor aguardando chaves VAPID':!supported?'Este navegador não oferece push':'Notificações desativadas neste dispositivo';
  if(s.caps.push&&supported){
   const sub=await currentSubscription();
   if(sub){const p=await api('integration_push_status',{subscription:sub.toJSON()});if(session!==current)return;$('pushStatus').textContent=p.enabled?'Inscrição ativa neste dispositivo':'Inscrição ainda não ativa';$('pushTest').disabled=$('pushDisable').disabled=!p.enabled;if(p.enabled&&!s.caps.schedule)$('pushStatus').textContent+=' · agendamento não configurado';if(p.prefs&&!localPref('smartAlerts',null)){alertPrefs=smartPrefs({...alertPrefs,...p.prefs});savePreference('smartAlerts',alertPrefs);fillSmartPrefs();renderNotifications()}}
  }
 }catch(e){toast(e.message,'danger')}
}
async function integrationAction(action,data={},label='Operação concluída.'){
 if(integrationBusy||busy)return false;integrationBusy=true;
 try{await api(action,data);toast(label,'success');await loadIntegrations();return true}catch(e){toast(e.message,'danger');return false}finally{integrationBusy=false}
}
$('refreshIntegrations').onclick=$('refreshDocuments').onclick=loadIntegrations;
$('documentStart').onchange=$('documentEnd').onchange=renderDocuments;
$('connectDrive').onclick=()=>integrationAction('integration_drive_test',{},'Conexão Drive verificada.');
$('syncSheets').onclick=async()=>{if(await askConfirm('Atualizar a aba FT360_Movimentos da planilha autorizada com até 150 ciclos da loja?',{title:'Sincronizar Google Sheets?',label:'Sincronizar'}))integrationAction('integration_sheets',{},'Planilha atualizada.')};
$('backupNow').onclick=async()=>{if(await askConfirm('Enviar uma cópia dos dados financeiros para a pasta corporativa configurada?',{title:'Enviar backup?',label:'Enviar'}))integrationAction('integration_backup',{},'Backup enviado ao Drive.')};
$('saveBackupPrefs').onclick=async()=>{const enabled=$('autoBackup').checked;if(enabled&&!await askConfirm('Autoriza o envio diário de uma cópia integral do movimento à pasta corporativa configurada?',{title:'Ativar backup automático?',label:'Autorizar'}))return;integrationAction('integration_backup_settings',{enabled},'Preferência salva.')};
$('documentUpload').onclick=async()=>{
 const f=$('documentFile').files[0],a=$('documentStart').value,b=$('documentEnd').value;if(!f||f.size>2*1024*1024||!validDate(a)||!validDate(b)||b<a){toast('Selecione período válido e arquivo de até 2 MB.','warning');return}
 if(!await askConfirm('Salvar este arquivo na pasta corporativa de Drive autorizada? Não será enviado ao formulário Prosegur.',{title:'Salvar documento?',label:'Salvar'}))return;
 try{const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(f)});if(await integrationAction('integration_document',{start:a,end:b,kind:$('documentKind').value,mime:f.type,data},'Documento armazenado.'))$('documentFile').value=''}catch{toast('Não foi possível ler o arquivo.','danger')}
};
$('documentPdf').onclick=()=>$('pdf').click();$('documentExcel').onclick=()=>$('excel').click();$('documentBackup').onclick=()=>$('backup').click();
function decodePushKey(x){const s=atob(x.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-x.length%4)%4));return Uint8Array.from(s,c=>c.charCodeAt(0))}

$('pushEnable').onclick=async()=>{
 if(integrationBusy||!integrationState?.pushKey)return;
 try{
  const permission=await Notification.requestPermission();if(permission!=='granted'){toast('Permissão de notificações não concedida.','warning');return}
  const reg=await navigator.serviceWorker.ready;let sub=await reg.pushManager.getSubscription();if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decodePushKey(integrationState.pushKey)});
  const prefs=alertPrefs;savePreference('smartAlerts',prefs);await integrationAction('integration_push_save',{subscription:sub.toJSON(),prefs},'Notificações ativadas neste dispositivo.');
 }catch(e){toast(e.message||'Não foi possível ativar push.','danger')}
};
$('pushDisable').onclick=async()=>{try{const sub=await currentSubscription();if(sub&&await integrationAction('integration_push_off',{subscription:sub.toJSON()},'Notificações desativadas.')){await sub.unsubscribe();await loadIntegrations()}}catch(e){toast(e.message,'danger')}};
$('pushTest').onclick=async()=>{const sub=await currentSubscription();if(sub)integrationAction('integration_push_test',{subscription:sub.toJSON()},'Teste aceito pelo serviço de push. Verifique o dispositivo.')};
function pdfReport(kind='all'){try{const pdf=new jspdf.jsPDF();let y=20;function line(s){for(const l of pdf.splitTextToSize(String(s).replace(/−/g,'-').replace(/→/g,'->').replace(/\u00a0/g,' '),176)){if(y>277){pdf.addPage();y=20}pdf.text(l,17,y);y+=6}}function rows(rs){for(const r of rs)line(r.join(' | '))}pdf.setFillColor(18,61,53);pdf.rect(0,0,210,14,'F');pdf.setTextColor(18,61,53);pdf.setFontSize(16);line('FUNDO DE TROCO 360');pdf.setFontSize(11);line(kind==='audit'?'Trilha de auditoria':kind==='fund'?'Comprovante do fundo':kind==='movement'?'Comprovante do movimento':'Relatório operacional');pdf.setTextColor(35,45,41);pdf.setFontSize(10);rows(kind==='fund'?[['Loja',session.store]]:headRows());if(kind==='audit'){y+=5;line('Eventos conforme filtros da auditoria');for(const a of filterAudit(state.audit||[],{category:$('auditFilter').value,query:$('auditSearch').value,date:$('auditDate').value})){line([auditDateTime(a.at),a.by,AUDIT_ACTIONS[a.action]||a.action].join(' | '));line(auditReadable(a));y+=3}}if(kind!=='fund'&&kind!=='audit'){y+=5;line('MOVIMENTO');rows(movementRows());rows(denRows(state.movementCounts));if(state.countAt)line('Conferência: '+state.countAt+' | '+state.countBy);if(state.dispatch&&!state.dispatch.voided)line('Retirada: '+state.dispatch.at+' | '+state.dispatch.by)}if(kind!=='movement'&&kind!=='audit'){y+=5;line('FUNDO DA LOJA');rows(fundRows());rows(denRows(state.fundCounts,true));if(state.fundCountAt)line('Conferência: '+state.fundCountAt+' | '+state.fundCountBy)}if(kind==='all'){if(state.legacyCount){line('CONTAGEM CONJUNTA HISTORICA');rows(denRows(state.counts))}y+=5;line('DOCUMENTOS X');for(const r of state.records)line([r.date,r.time,'PDV '+r.pdv,money(r.amount),r.voided?'Cancelado':'Ativo'].join(' | '));y+=5;line('RANKING PDVs');for(const r of state.ranking)line('PDV '+r.pdv+' | '+money(r.amount));y+=5;line('AUDITORIA');for(const a of state.audit)line([auditDateTime(a.at),a.by,AUDIT_ACTIONS[a.action]||a.action,auditReadable(a)].join(' | '))}for(let page=1;page<=pdf.getNumberOfPages();page++){pdf.setPage(page);pdf.setFontSize(8);pdf.setTextColor(90,110,100);pdf.text('CE '+session.store+' | Fundo de Troco 360 V3.2.2 | '+page+'/'+pdf.getNumberOfPages(),17,289)}pdf.save('Conferencia_'+kind+'_'+start+'_'+end+'.pdf')}catch(e){toast('Falha ao exportar PDF: '+e.message,'danger')}}
$('pdf').onclick=()=>pdfReport();$('fundReceipt').onclick=()=>pdfReport('fund');
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;$('install').hidden=false});$('install').onclick=async()=>{await installEvent?.prompt();$('install').hidden=true;installEvent=null};if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
api('me').then(enter).catch(()=>showLogin());navigate('dashboard');
