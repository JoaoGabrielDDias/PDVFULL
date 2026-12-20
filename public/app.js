import {DEN,money,cents,weekOf,addDays,totals,countTotal,extract,samePDV,combineReads,normalizeOCR,extractOCRData,validDate,receiptTargets} from './core.js?v=1.3';
import {preprocessPixels} from './ocr-image.js?v=1.3';
const $=id=>document.getElementById(id), esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const dateLabel=s=>s.split('-').reverse().join('/');
let week=weekOf(today()),state,session,page='dashboard',pageTrail=[],chart,counts=DEN.map(()=>0),photo='',ocrPhoto='',source='manual',label='',busy=false,scanGeneration=0,scanning=false,worker=null,installEvent,toastTimer;
const actionNames={record:'Registro X',void:'Cancelamento',settings:'Configuração',count:'Conferência',close:'Fechamento',reopen:'Reabertura'};
const fmtInput=n=>(n/100).toFixed(2).replace('.',',');
const expected=()=>totals(state.records,state.mode)+state.adjustment;
const active=()=>state.records.filter(r=>!r.voided);
const toast=t=>{clearTimeout(toastTimer);$('toast').textContent=t;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,4500)};
async function api(action,body,params={}){let query=new URLSearchParams({action,...params});const r=await fetch('/api/index?'+query,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),credentials:'same-origin'});const d=await r.json();if(!r.ok){if(r.status===401&&action!=='login'&&action!=='me')showLogin();throw Error(d.error||'Erro na solicitação')}return d}
function showLogin(){clearPhoto();pageTrail=[];navigate('dashboard',false);$('login').hidden=false;$('app').hidden=true;session=null}
async function enter(s){session=s;$('login').hidden=true;$('app').hidden=false;$('identity').textContent=s.user+' · Loja '+s.store;$('store').textContent='LOJA '+s.store;$('demoBanner').hidden=!s.demo;await load(week)}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);$('loginError').textContent='';try{await enter(await api('login',{user:f.get('user'),password:f.get('password')}))}catch(e){$('loginError').textContent=e.message;showLogin()}});
async function logout(){try{await api('logout',{});showLogin();$('loginForm').reset()}catch(e){toast(e.message)}}
$('logout').onclick=$('mobileLogout').onclick=logout;
function setTheme(dark){document.body.classList.toggle('dark',dark);localStorage.setItem('ft-theme',dark?'dark':'light');if(state)drawChart()}
setTheme(localStorage.getItem('ft-theme')==='dark');$('theme').onclick=$('mobileTheme').onclick=()=>setTheme(!document.body.classList.contains('dark'));
const pages={dashboard:'Visão geral',scanner:'Scanner de fechamento X',counter:'Conferência física',history:'Histórico e relatórios',audit:'Auditoria',settings:'Configurações'};
function navigate(p,remember=true){if(!pages[p])return;if(remember&&p!==page){pageTrail.push(page);if(pageTrail.length>30)pageTrail.shift()}page=p;for(const key of Object.keys(pages))$(key).hidden=key!==p;$('pageTitle').textContent=pages[p];$('returnBar').hidden=p==='dashboard';document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===p));if(p==='dashboard'&&state)drawChart();if(p==='history'&&session)history();window.scrollTo(0,0)}
$('backPage').onclick=()=>navigate(pageTrail.pop()||'dashboard',false);
$('homePage').onclick=()=>{pageTrail=[];navigate('dashboard',false)};
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>navigate(b.dataset.page));document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>navigate(b.dataset.go));
async function load(w,{preserveScan=false}={}){if(busy)return;busy=true;try{const next=await api('state',undefined,{week:w});if(week!==w&&!preserveScan)clearPhoto();week=w;state=next;counts=state.counts?[...state.counts]:DEN.map(()=>0);$('countReason').value=state.countReason||'';if(!preserveScan){$('recordDate').value=weekOf(today())===week?today():week;$('recordTime').value=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());}else $('confirmRecord').checked=false;refreshScanSummary();render();if(page==='history')history()}catch(e){toast(e.message);throw e}finally{busy=false}}
async function mutate(action,body={}){if(busy)return false;busy=true;try{state=await api(action,{...body,week,version:state.version});counts=state.counts?[...state.counts]:DEN.map(()=>0);$('countReason').value=state.countReason||'';render();toast('Registro atualizado com sucesso.');return true}catch(e){toast(e.message);return false}finally{busy=false}}
function changeWeek(w){load(w).catch(()=>{})}
$('prevWeek').onclick=()=>changeWeek(addDays(week,-7));$('nextWeek').onclick=()=>changeWeek(addDays(week,7));$('weekDate').onchange=e=>{if(e.target.value)changeWeek(weekOf(e.target.value))};
function recordList(list){return list.length?list.map(r=>`<div class="item ${r.voided?'voided':''}"><div><strong>PDV ${esc(r.pdv)}</strong><small>${dateLabel(r.date)} · ${esc(r.time)} · ${esc(r.source)} ${r.voided?' · Cancelado: '+esc(r.voidReason):''}</small></div><div class="item-actions"><strong>${money(r.amount)}</strong>${r.amount===0?'<span class="pill">Zerado</span>':''}${r.hasImage?`<button data-image="${r.id}">Foto</button>`:''}${!state.closed&&!r.voided?`<button data-void="${r.id}">Cancelar</button>`:''}</div></div>`).join(''):'<div class="empty">Nenhum fechamento registrado nesta semana.</div>'}
function render(){if(!state)return;$('weekLabel').textContent=dateLabel(week)+' — '+dateLabel(addDays(week,6));$('weekDate').value=week;$('weekStatus').textContent=state.closed?'Encerrada':'Em aberto';$('weekStatus').className='pill '+(state.closed?'':'warn');const e=expected(),p=state.counts?countTotal(state.counts):null,d=p===null?null:p-e;
$('heroValue').textContent=money(e);$('heroSub').textContent=active().length+(active().length===1?' documento ativo · ':' documentos ativos · ')+(state.mode==='daily'?'Soma diária':'Acumulado progressivo');$('modeTag').textContent=state.mode==='daily'?'Soma diária':'Progressivo';$('chartNote').textContent=state.mode==='daily'?'Fechamentos independentes por dia':'Saldo acumulado até cada dia';
$('metrics').innerHTML=[['Dinheiro físico',p===null?'Não conferido':money(p),'Última conferência salva'],['Divergência',d===null?'—':money(d),d===null?'Aguardando contagem':d===0?'Valores conciliados':d<0?'Falta em dinheiro':'Sobra em dinheiro'],['Documentos X',active().length,'Registros ativos na semana']].map(([l,v,s],i)=>`<div class="metric"><small>${l}</small><strong class="${i===1&&d!==null?(d===0?'positive':'negative'):''}">${v}</strong><span>${s}</span></div>`).join('');
$('reconcile').innerHTML=`<div class="summary-lines"><div>Registros X<strong>${money(totals(state.records,state.mode))}</strong></div><div>Ajuste<strong>${money(state.adjustment)}</strong></div><div>Dinheiro físico<strong>${p===null?'—':money(p)}</strong></div></div><div class="count-result"><small>DIVERGÊNCIA</small><strong class="${d===0?'positive':d===null?'':'negative'}">${d===null?'—':money(d)}</strong><span>${d===null?'Faça uma conferência':d===0?'Conferência correta':d<0?'Falta':'Sobra'}</span></div>`;
$('recent').innerHTML=recordList([...state.records].reverse().slice(0,5));$('records').innerHTML=recordList([...state.records].reverse());$('scannerCount').textContent=active().length+(active().length===1?' registro':' registros');$('auditList').innerHTML=state.audit.length?[...state.audit].reverse().map(a=>`<div class="item"><div><strong>${esc(actionNames[a.action]||a.action)}</strong><small>${esc(a.by)} · ${new Date(a.at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</small><p>${esc(a.detail)}</p></div></div>`).join(''):'<div class="empty">Nenhuma alteração registrada.</div>';
$('mode').value=state.mode;$('adjustSign').value=state.adjustment<0?'-1':'1';$('adjustAmount').value=fmtInput(Math.abs(state.adjustment));$('adjustReason').value=state.adjustReason||'';
for(const id of ['recordForm','settingsForm'])$(id).querySelectorAll('input,select,textarea,button').forEach(x=>x.disabled=state.closed|| (id==='recordForm'&&scanning));refreshScanSummary();
$('saveCount').disabled=state.closed;$('zero').disabled=state.closed;$('closeWeek').disabled=state.closed||!state.counts;$('reopenWeek').hidden=!state.closed;$('countSaved').textContent=state.counts?'Conferido por '+state.countBy+' em '+new Date(state.countAt).toLocaleString('pt-BR'):'Conferência ainda não salva.';renderDen();updateCount();if(page==='dashboard')drawChart();}
function drawChart(){if(!state||!window.Chart||page!=='dashboard')return;chart?.destroy();const days=Array.from({length:7},(_,i)=>addDays(week,i));const data=days.map(d=>totals(state.records.filter(r=>state.mode==='daily'?r.date===d:r.date<=d),state.mode)/100);chart=new Chart($('chart'),{type:'bar',data:{labels:['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'],datasets:[{data,backgroundColor:'#269e7b',borderRadius:6}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>money(Math.round(c.raw*100))}}},scales:{y:{beginAtZero:true,ticks:{callback:v=>'R$ '+v.toLocaleString('pt-BR')}}}}})}
function renderDen(){const card=(d,i)=>`<div class="den"><img src="/assets/${d}.png" alt="${money(d)}"><div class="sub"><strong>${money(d)}</strong><span id="sub${i}">${money(d*counts[i])}</span></div><div class="qty"><button type="button" data-minus="${i}" aria-label="Diminuir ${money(d)}" ${state.closed?'disabled':''}>−</button><input type="number" min="0" max="100000" step="1" data-qty="${i}" value="${counts[i]}" aria-label="Quantidade de ${money(d)}" ${state.closed?'disabled':''}><button type="button" data-plus="${i}" aria-label="Aumentar ${money(d)}" ${state.closed?'disabled':''}>+</button></div></div>`;$('notes').innerHTML=DEN.slice(0,7).map(card).join('');$('coins').innerHTML=DEN.slice(7).map((d,i)=>card(d,i+7)).join('')}
function updateCount(){const n=countTotal(counts),e=expected(),diff=n-e;for(let i=0;i<DEN.length;i++)$('sub'+i).textContent=money(DEN[i]*counts[i]);$('countExpected').textContent=money(e);$('noteTotal').textContent=money(counts.slice(0,7).reduce((s,c,i)=>s+c*DEN[i],0));$('coinTotal').textContent=money(counts.slice(7).reduce((s,c,i)=>s+c*DEN[i+7],0));$('physical').textContent=money(n);$('quickTotal').textContent=money(n);$('quickDiff').textContent=diff===0?'Correto':(diff>0?'Sobra ':'Falta ')+money(Math.abs(diff));$('difference').textContent=(diff===0?'Correto':diff>0?'Sobra: ':'Falta: ')+(diff===0?'':money(Math.abs(diff)));$('difference').className=diff===0?'positive':'negative'}
function editQty(i,x){if(state.closed)return;counts[i]=Math.max(0,Math.min(100000,Math.floor(Number(x)||0)));document.querySelector('[data-qty="'+i+'"]').value=counts[i];updateCount();$('closeWeek').disabled=true;$('countSaved').textContent='Contagem em edição — salve para concluir.'}
document.addEventListener('input',e=>{if(e.target.matches('[data-qty]'))editQty(Number(e.target.dataset.qty),e.target.value)});
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||!state)return;if(b.dataset.plus!==undefined){const i=Number(b.dataset.plus);editQty(i,counts[i]+1)}if(b.dataset.minus!==undefined){const i=Number(b.dataset.minus);editQty(i,counts[i]-1)}if(b.dataset.void){const reason=prompt('Por que cancelar este fechamento?');if(reason?.trim())await mutate('void',{id:b.dataset.void,reason})}if(b.dataset.image){try{const r=await api('image',undefined,{week,id:b.dataset.image});if(r.image){$('detailImage').src=r.image;$('imageDialog').showModal()}}catch(e){toast(e.message)}}if(b.dataset.week){await load(b.dataset.week);navigate('dashboard')}});
$('closeDialog').onclick=()=>$('imageDialog').close();$('zero').onclick=()=>{if(confirm('Zerar a contagem em edição?')){counts=DEN.map(()=>0);renderDen();updateCount();$('closeWeek').disabled=true}};
$('counterQuick').onclick=()=>$('counterSummary').scrollIntoView({behavior:'smooth'});
$('saveCount').onclick=()=>mutate('count',{counts,reason:$('countReason').value});$('closeWeek').onclick=()=>{if(confirm('Encerrar a semana e bloquear alterações?'))mutate('close')};$('reopenWeek').onclick=()=>{const reason=prompt('Justificativa da reabertura:');if(reason?.trim())mutate('reopen',{reason})};
$('settingsForm').onsubmit=async e=>{e.preventDefault();try{await mutate('settings',{mode:$('mode').value,adjustment:Number($('adjustSign').value)*cents($('adjustAmount').value||'0'),reason:$('adjustReason').value})}catch(e){toast(e.message)}};

function refreshScanSummary(){
  let value=null;try{if($('amount').value.trim())value=cents($('amount').value)}catch{}
  $('ocrValue').textContent=value===null?'—':money(value);
  $('ocrPDV').textContent=$('pdv').value?'PDV '+$('pdv').value:'PDV não informado';
  $('ocrResult').classList.toggle('zero',value===0);$('ocrResult').classList.toggle('resolved',value!==null);
  $('recordDateSummary').textContent=$('recordDate').value&&$('recordTime').value?dateLabel($('recordDate').value)+' · '+$('recordTime').value:'Data e horário do registro';
  const date=$('recordDate').value,otherWeek=validDate(date)&&weekOf(date)!==week;
  $('scanWeek').hidden=!otherWeek;
  $('scanWeek').disabled=scanning;
  $('scanWeek').textContent=otherWeek?'Abrir semana de '+dateLabel(weekOf(date)):'';
  $('saveRecord').disabled=!!state?.closed||scanning||otherWeek;
  $('ocrField').textContent=label==='DINHEIRO CALCULADO'?'DINHEIRO CALCULADO':'VALOR CALCULADO';
}
$('scanWeek').onclick=()=>{const d=$('recordDate').value;if(validDate(d))load(weekOf(d),{preserveScan:true}).catch(()=>{})};
function updateScanStatus(text,badge,kind=''){ $('ocrStatus').textContent=text;$('scanBadge').textContent=badge;$('scanBadge').className='pill '+kind; }
function setScanning(v){scanning=v;$('progress').hidden=!v;$('scan').disabled=v||!photo;$('rotateImage').disabled=v||!ocrPhoto;$('recordForm').querySelectorAll('input,button').forEach(el=>el.disabled=v||!!state?.closed);refreshScanSummary();}
function resetInputs(){ $('pdv').value='';$('amount').value='';$('confirmRecord').checked=false;refreshScanSummary(); }
function cancelOCR(){++scanGeneration;setScanning(false);if(worker){const prev=worker;worker=null;prev.terminate().catch(()=>{});}}
async function choosePhoto(f){
  if(!f)return;
  cancelOCR();const gen=scanGeneration;photo='';ocrPhoto='';source='manual';label='';resetInputs();$('preview').hidden=true;$('preview').removeAttribute('src');$('ocrDetails').hidden=true;$('ocrText').value='';$('scan').hidden=true;$('clearImage').hidden=false;$('rotateImage').hidden=true;$('readPasses').hidden=true;setScanning(true);updateScanStatus('Preparando a foto…','Processando');
  try{
    if(!f.type.startsWith('image/')||f.size>20*1024*1024)throw Error('Selecione imagem de até 20 MB.');
    const img=await createImageBitmap(f);let scale=Math.min(1,2400/Math.max(img.width,img.height)),c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);img.close();
    // A leitura usa resolução maior; só a evidência armazenada é comprimida.
    const hi=c.toDataURL('image/png');let q=.85,data=c.toDataURL('image/jpeg',q);
    while(data.length>175000&&q>.25){q-=.10;data=c.toDataURL('image/jpeg',q)}
    while(data.length>175000&&Math.min(c.width,c.height)>120){const t=document.createElement('canvas');t.width=Math.round(c.width*.8);t.height=Math.round(c.height*.8);t.getContext('2d').drawImage(c,0,0,t.width,t.height);c=t;data=c.toDataURL('image/jpeg',.6)}
    if(data.length>175000)throw Error('Foto muito grande; faça outra captura.');if(gen!==scanGeneration)return;
    photo=data;ocrPhoto=hi;$('rotateImage').hidden=false;$('preview').src=hi;$('preview').hidden=false;$('clearImage').hidden=false;$('ocrHint').textContent='Aguarde a leitura automática.';await recognizePhoto(gen);
  }catch(e){if(gen!==scanGeneration)return;setScanning(false);$('ocrHint').textContent='Não foi possível ler a foto. Você pode informar os dados manualmente.';updateScanStatus(e.message,'Atenção','warn');}
}
$('camera').onchange=e=>choosePhoto(e.target.files[0]);$('upload').onchange=e=>choosePhoto(e.target.files[0]);
function clearPhoto(){cancelOCR();photo='';ocrPhoto='';source='manual';label='';$('preview').hidden=true;$('preview').removeAttribute('src');$('scan').hidden=true;$('scan').disabled=true;$('clearImage').hidden=true;$('rotateImage').hidden=true;$('readPasses').hidden=true;$('camera').value=$('upload').value='';$('ocrText').value='';$('ocrDetails').hidden=true;$('ocrHint').textContent='Você também pode preencher sem foto. Valor zero é aceito.';updateScanStatus('A leitura começa após escolher a imagem.','Aguardando foto');resetInputs()}
$('clearImage').onclick=clearPhoto;

async function enhancedImage(uri,mode){
 const i=new Image();i.src=uri;await i.decode();const c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(i,0,0);const d=ctx.getImageData(0,0,c.width,c.height);d.data.set(preprocessPixels(d.data,c.width,c.height,mode));ctx.putImageData(d,0,0);return c.toDataURL('image/png');
}
function pdvConfidence(data,pdv){
 if(!pdv)return null;const matches=[];
 for(const b of data.blocks||[])for(const p of b.paragraphs||[])for(const l of p.lines||[]){
   if(!/\bPDV\b/.test(normalizeOCR(l.text)))continue;
   for(const w of l.words||[]){const digits=w.text.trim().match(/^\d{1,8}$/)?.[0];if(digits&&samePDV(digits,pdv)&&Number.isFinite(w.confidence))matches.push(w.confidence)}
 }
 return matches.length?Math.min(...matches):null;
}
function amountConfidence(data,amount,receipt){
 if(amount===null)return null;const scores=[];
 for(const b of data.blocks||[])for(const p of b.paragraphs||[]){const lines=p.lines||[];for(let i=0;i<lines.length;i++){
   if(receipt?!/\bDINHEIRO\s+CALCULAD[OA]\b/.test(normalizeOCR(lines[i].text)):!/\bCALCULAD[OA]\b/.test(normalizeOCR(lines[i].text)))continue;
   for(const l of (receipt?[lines[i]]:[lines[i],lines[i+1]]).filter(Boolean))for(const w of l.words||[]){if(!Number.isFinite(w.confidence))continue;
      const token=w.text.replace(/^R\$\s*/,'').trim();if(!/^\d[\d.,]*$/.test(token))continue;
      try{if(cents(/^\d+\.\d{2}$/.test(token)?token.replace('.',','):token)===amount)scores.push(w.confidence)}catch{}
   }
 }}
 return scores.length?Math.min(...scores):null;
}
async function zoomTarget(uri,bbox){
 const i=new Image();i.src=uri;await i.decode();const h=bbox.y1-bbox.y0,pad=Math.max(2,Math.round(h*.17));
 const x=Math.max(0,bbox.x0-pad),y=Math.max(0,bbox.y0-pad),w=Math.min(i.naturalWidth-x,bbox.x1-bbox.x0+2*pad),hh=Math.min(i.naturalHeight-y,h+2*pad);
 if(w<5||hh<5)throw Error('Recorte insuficiente');
 const scale=Math.max(1,Math.min(4,80/hh));const c=document.createElement('canvas');c.width=Math.ceil(w*scale)+24;c.height=Math.ceil(hh*scale)+24;
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(i,x,y,w,hh,12,12,w*scale,hh*scale);const d=ctx.getImageData(0,0,c.width,c.height);d.data.set(preprocessPixels(d.data,c.width,c.height,'contrast'));ctx.putImageData(d,0,0);return c.toDataURL('image/png');
}
async function recognizePhoto(gen,deep=false){
 let w,currentPass='Leitura original',passNo=1;setScanning(true);$('progress').value=0;$('readPasses').hidden=false;$('passLabel').textContent=currentPass;$('passCount').textContent='1 / 3';updateScanStatus('Preparando reconhecimento…','Processando');$('ocrHint').textContent='Aguarde a leitura automática.';
 try{
  if(!window.Tesseract)throw Error('Biblioteca OCR não carregada.');
  w=await Tesseract.createWorker('por',1,{workerPath:'/vendor/worker.min.js',corePath:'/vendor',langPath:'/vendor',logger:m=>{if(gen!==scanGeneration)return;$('ocrStatus').textContent=m.status==='recognizing text'?currentPass+' · lendo texto…':'Preparando OCR…';$('progress').value=m.progress||0}});
  if(gen!==scanGeneration)return;worker=w;
  const reads=[],raw=[];let targets={};
  const run=async(uri,psm,title,n)=>{
    if(gen!==scanGeneration)return false;currentPass=title;passNo=n;$('passLabel').textContent=title;$('passCount').textContent=n+' / 3';$('progress').value=0;
    await w.setParameters({tessedit_pageseg_mode:String(psm),preserve_interword_spaces:'1'});
    const {data}=await w.recognize(uri,{},{text:true,blocks:true});if(gen!==scanGeneration)return false;
    const extracted=extractOCRData(data);if(extracted.receipt){const found=receiptTargets(data.blocks);if(n===1)targets=found;else{if(!targets.amount&&found.amount)targets.amount=found.amount;if(found.pdv)targets.pdv=found.pdv}}reads.push({extracted,pdvConf:pdvConfidence(data,extracted.pdv),amountConf:amountConfidence(data,extracted.amount,extracted.receipt),confidence:data.confidence});raw.push('--- '+title.toUpperCase()+' ---\n'+data.text);return true;
  };
  if(!await run(ocrPhoto,6,'Imagem original',1))return;
  // Verificação adicional sempre: papel desbotado pode produzir uma leitura incorreta convincente.
  try{const contrast=await enhancedImage(ocrPhoto,'contrast');if(!await run(contrast,6,'Contraste reforçado',2))return;}catch(e){if(gen!==scanGeneration)return}
  let x=combineReads(reads);
  const weak=reads.some(r=>(r.pdvConf!==null&&r.pdvConf<70)||(r.amountConf!==null&&r.amountConf<70)||r.confidence<65);
  if(deep||x.amount===null||!x.pdv||weak||reads.length<2||x.review.length){
    try{const adaptive=await enhancedImage(ocrPhoto,'adaptive');if(!await run(adaptive,11,'Leitura de traços e sombras',3))return;}catch(e){if(gen!==scanGeneration)return}
    x=combineReads(reads);
  }
  // Releitura dos números em ampliação, com alfabeto limitado a dígitos.
  // Não substitui um conflito por uma suposição: a confirmação continua obrigatória.
  if(x.receipt&&Object.keys(targets).length){
    currentPass='Ampliação dos campos';$('passLabel').textContent=currentPass;$('passCount').textContent='Verificação extra';
    try{
      const extra={...extract(''),receipt:true,cashFound:false};let amountConf=null,pdvConf=null;
      for(const field of ['amount','pdv']){
        if(!targets[field]||gen!==scanGeneration)continue;
        const uri=await zoomTarget(ocrPhoto,targets[field]);
        await w.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:field==='amount'?'0123456789,.':'0123456789'});
        const {data}=await w.recognize(uri);const token=data.text.trim();
        if(data.confidence<65)continue;
        if(field==='amount'&&/^\d[\d.,]*[,\.]\d{2}$/.test(token)){
          const v=extract('DINHEIRO CALCULADO '+token);if(v.amount!==null){extra.amount=v.amount;extra.label=v.label;extra.cashFound=true;amountConf=data.confidence}
        }else if(field==='pdv'&&/^\d{1,8}$/.test(token)){extra.pdv=token;pdvConf=data.confidence}
      }
      if(extra.amount!==null||extra.pdv){reads.push({extracted:extra,amountConf,pdvConf,confidence:100});raw.push('--- AMPLIAÇÃO DOS CAMPOS ---\n'+ (extra.amount!==null?'DINHEIRO CALCULADO '+fmtInput(extra.amount)+'\n':'')+(extra.pdv?'PDV '+extra.pdv:''));x=combineReads(reads)}
    }catch(e){if(gen!==scanGeneration)return}
  }
  if(gen!==scanGeneration)return;
  // Uma leitura de baixa confiança isolada não deve aparecer como se fosse confirmada.
  const matchingPDV=reads.filter(r=>r.extracted.pdv&&samePDV(r.extracted.pdv,x.pdv));
  const matchingAmount=reads.filter(r=>r.extracted.amount!==null&&r.extracted.amount===x.amount&&(!x.receipt||r.extracted.cashFound));
  if(x.pdv&&matchingPDV.length===1&&matchingPDV[0].pdvConf!==null&&matchingPDV[0].pdvConf<60){x.pdv='';x.pdvUncertain=true}
  if(x.amount!==null&&matchingAmount.length===1&&matchingAmount[0].amountConf!==null&&matchingAmount[0].amountConf<60){x.amount=null;x.amountUncertain=true}
  $('ocrText').value=raw.join('\n\n');$('ocrDetails').hidden=false;source='ocr';label=x.receipt?'DINHEIRO CALCULADO':x.label;
  $('amount').value=x.amount===null?'':fmtInput(x.amount);$('pdv').value=x.pdv||'';
  if(x.date)$('recordDate').value=x.date;if(x.time)$('recordTime').value=x.time;$('confirmRecord').checked=false;
  $('passLabel').textContent='Leituras concluídas';$('passCount').textContent=reads.length+' executadas';
  const problems=[];if(x.amount===null)problems.push(x.ambiguous?'Valores diferentes entre as leituras'+(x.candidates?.length?' ('+x.candidates.map(money).join(' / ')+')':'')+'.':x.amountUncertain?'Valor com baixa confiança.':x.receipt?'DINHEIRO CALCULADO não localizado; outros valores foram ignorados.':'Valor calculado não localizado.');if(!x.pdv)problems.push(x.pdvAmbiguous?'PDVs diferentes entre as leituras.':x.pdvUncertain?'PDV com baixa confiança.':'PDV não localizado.');
  if(problems.length){$('ocrHint').textContent=problems.join(' ')+' Preencha ou corrija manualmente. O texto reconhecido está disponível.';updateScanStatus('Leitura parcial. Confira os campos.','Revisar','warn')}
  else if(x.review.length){$('ocrHint').textContent=x.review.join(' ')+' Confira antes de salvar.';updateScanStatus('Leitura disponível, confira no papel.',x.amount===0?'Valor zerado · revisar':'Revisar','warn')}
  else if(x.amount===0){$('ocrHint').textContent='Valor calculado zerado (R$ 0,00). Confirme para registrar o PDV sem movimentação.';updateScanStatus('PDV e valor zero identificados.','Valor zerado')}
  else{$('ocrHint').textContent=x.label+' identificado. Confira os dados antes de salvar.';updateScanStatus('Leitura concluída automaticamente.','Reconhecido')}
 }catch(e){if(gen===scanGeneration){$('ocrHint').textContent='OCR indisponível. Informe PDV e valor manualmente.';updateScanStatus('Falha na leitura. Tente reprocessar ou digitar.','Revisar','warn')}}
 finally{if(w&&worker===w)worker=null;if(w)try{await w.terminate()}catch{}if(gen===scanGeneration){setScanning(false);$('scan').hidden=!photo;$('scan').disabled=!photo;$('rotateImage').hidden=!photo;refreshScanSummary();if(page==='scanner'&&matchMedia('(max-width: 760px)').matches)requestAnimationFrame(()=>document.querySelector('.validation').scrollIntoView({behavior:'smooth',block:'start'}));}}
}
$('scan').onclick=()=>{if(!photo||scanning)return;resetInputs();recognizePhoto(++scanGeneration,true)};
$('rotateImage').onclick=async()=>{if(!ocrPhoto||scanning)return;const gen=++scanGeneration;setScanning(true);try{const i=new Image();i.src=ocrPhoto;await i.decode();const c=document.createElement('canvas');c.width=i.naturalHeight;c.height=i.naturalWidth;const ctx=c.getContext('2d');ctx.translate(c.width,0);ctx.rotate(Math.PI/2);ctx.drawImage(i,0,0);if(gen!==scanGeneration)return;ocrPhoto=c.toDataURL('image/png');$('preview').src=ocrPhoto;resetInputs();await recognizePhoto(gen,true)}catch(e){if(gen===scanGeneration){setScanning(false);toast('Não foi possível girar a foto.')}}};
for(const id of ['pdv','amount','recordDate','recordTime'])$(id).addEventListener('input',()=>{$('confirmRecord').checked=false;refreshScanSummary()});
$('recordForm').onsubmit=async e=>{e.preventDefault();if(scanning||busy||state.closed)return;try{const date=$('recordDate').value,time=$('recordTime').value,pdv=$('pdv').value,amount=cents($('amount').value);if(weekOf(date)!==week)throw Error('A data pertence a outra semana. Ajuste a data ou selecione a semana correspondente.');const repeated=active().some(r=>r.date===date&&samePDV(r.pdv,pdv)&&r.amount===amount);if(repeated&&!confirm('Este PDV já possui o mesmo valor nesta data. É realmente um novo fechamento?'))return;const ok=await mutate('record',{date,time,pdv,amount,image:photo,source,label,allowRepeat:repeated});if(ok){clearPhoto();updateScanStatus('Fechamento salvo. Capture o próximo comprovante.','Pronto para o próximo');$('scanZone').scrollIntoView({behavior:'smooth',block:'center'});$('recordTime').value=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());refreshScanSummary()}}catch(e){toast(e.message)}};
async function history(){try{const a=await api('history');$('historyList').innerHTML=a.length?a.map(w=>`<div class="item"><div><strong>${dateLabel(w.week)} – ${dateLabel(addDays(w.week,6))}</strong><small>${w.records} registros · ${w.closed?'Encerrada':'Em aberto'} · X: ${money(w.expected)}</small><small>Físico: ${w.physical===null?'—':money(w.physical)} · Diferença: ${w.physical===null?'—':money(w.physical-w.expected)}</small></div><button data-week="${w.week}">Abrir</button></div>`).join(''):'<div class="empty">Nenhuma semana registrada.</div>'}catch(e){toast(e.message)}}
$('refreshHistory').onclick=history;
function exportRows(){return [['Fundo de Troco 360','Loja '+session.store],['Semana',week,addDays(week,6)],['Modalidade',state.mode],['Status',state.closed?'Encerrada':'Em aberto'],['X',totals(state.records,state.mode)/100],['Ajuste',state.adjustment/100],['Esperado',expected()/100],['Físico',state.counts?countTotal(state.counts)/100:'Não conferido'],['Diferença',state.counts?(countTotal(state.counts)-expected())/100:'—'],['Justificativa',state.countReason||'']]}
$('excel').onclick=async()=>{try{const wb=new ExcelJS.Workbook();const sheets=[['Resumo',exportRows()],['Fechamentos',[['Data','Hora','PDV','Valor (R$)','Campo','Fonte','Responsável','Status','Justificativa'],...state.records.map(r=>[r.date,r.time,r.pdv,r.amount/100,r.label||'',r.source,r.by,r.voided?'Cancelado':'Ativo',r.voidReason||''])]],['Contagem',[['Denominação (R$)','Quantidade','Subtotal (R$)'],...DEN.map((d,i)=>[d/100,state.counts?state.counts[i]:'—',state.counts?d*state.counts[i]/100:'—'])]],['Auditoria',[['Data','Responsável','Ação','Detalhe'],...state.audit.map(a=>[a.at,a.by,actionNames[a.action]||a.action,a.detail])]]];for(const [name,rows] of sheets){const s=wb.addWorksheet(name);s.addRows(rows);s.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};s.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF123D35'}};s.columns.forEach(c=>c.width=26)}const url=URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));const a=document.createElement('a');a.href=url;a.download='Fundo_Troco_'+week+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)}catch(e){toast('Falha ao exportar Excel: '+e.message)}};
$('pdf').onclick=()=>{try{const pdf=new jspdf.jsPDF();let y=20;function line(s){for(const l of pdf.splitTextToSize(String(s),176)){if(y>277){pdf.addPage();y=20}pdf.text(l,17,y);y+=6}}pdf.setFontSize(16);line('FUNDO DE TROCO 360');pdf.setFontSize(10);for(const row of exportRows().slice(1))line(row.join(' | '));y+=5;line('DOCUMENTOS X');for(const r of state.records)line([r.date,r.time,'PDV '+r.pdv,money(r.amount),r.label||'',r.voided?'Cancelado':'Ativo',r.voidReason||''].join(' | '));y+=5;line('CONTAGEM FISICA');for(let i=0;i<DEN.length;i++)line(money(DEN[i])+' x '+(state.counts?state.counts[i]+' = '+money(DEN[i]*state.counts[i]):'—'));y+=5;line('AUDITORIA');for(const a of state.audit)line([a.at,a.by,actionNames[a.action],a.detail].join(' | '));pdf.save('Fundo_Troco_'+week+'.pdf')}catch(e){toast('Falha ao exportar PDF: '+e.message)}};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;$('install').hidden=false});$('install').onclick=async()=>{await installEvent?.prompt();$('install').hidden=true;installEvent=null};if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
api('me').then(enter).catch(()=>showLogin());navigate('dashboard');
