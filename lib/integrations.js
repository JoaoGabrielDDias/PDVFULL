import {smartPrefs,smartItems,SMART_LABELS} from '../public/smart.js';
import {smartFacts} from './smart.js';
import {createHash,randomUUID} from 'node:crypto';
import {JWT} from 'google-auth-library';
import * as webpush from 'web-push';
import {localDay,periodHistory,pendingReceipts,activeCycle,view} from './ledger.js';
import {validDate} from './core.js';
const error=(message,status=400)=>Object.assign(Error(message),{status});
const idValid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{8,200}$/.test(x);
export const sha=x=>createHash('sha256').update(x).digest('hex');
export function capabilities(env=process.env){
 const google=!!(env.GOOGLE_SERVICE_ACCOUNT_EMAIL&&env.GOOGLE_PRIVATE_KEY);
 return {drive:google&&idValid(env.GOOGLE_DRIVE_FOLDER_ID),sheets:google&&idValid(env.GOOGLE_SHEET_ID),push:!!(env.VAPID_PUBLIC_KEY&&env.VAPID_PRIVATE_KEY&&env.VAPID_SUBJECT),schedule:!!env.CRON_SECRET};
}
export function pushPrefs(b={}){return smartPrefs(b,false)}
export function validateSubscription(b){
 const sub=b?.subscription;
 if(!sub||typeof sub.endpoint!=='string'||sub.endpoint.length>2048)throw error('Inscrição inválida.');
 let url;try{url=new URL(sub.endpoint)}catch{throw error('Inscrição inválida.')}
 const host=url.hostname,allowed=['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(host)||host.endsWith('.push.apple.com')||host.endsWith('.notify.windows.com');
 if(!allowed||url.protocol!=='https:'||url.port||url.username||url.password||url.hash)throw error('Serviço de push não suportado.');
 const p=sub.keys?.p256dh,a=sub.keys?.auth;
 if(typeof p!=='string'||typeof a!=='string'||!/^[\w-]+$/.test(p)||!/^[\w-]+$/.test(a)||Buffer.from(p,'base64url').length!==65||Buffer.from(a,'base64url').length!==16)throw error('Chaves de inscrição inválidas.');
 return {endpoint:sub.endpoint,keys:{p256dh:p,auth:a}};
}
export function pushReasons(l,prefs,now=new Date(),facts=smartFacts(l,now)){
 const p=pushPrefs(prefs),day=localDay(now),cycle=activeCycle(l,day),reasons=new Set();
 const monday=new Date(day+'T12:00:00Z');monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
 if(p.receipt&&pendingReceipts(l).some(r=>localDay(new Date(r.at))<=monday.toISOString().slice(0,10)))reasons.add('receipt');
 for(const item of smartItems(facts,p,now))reasons.add(item.category);
 const s=view(l,day,day);
 if(p.fund&&(s.fundPhysical===null||s.fundDiff!==0))reasons.add('fund');
 if(p.movement&&!cycle.waiting){
  // A visão ativa só é consultada dentro do limite permitido por view().
  try{const active=view(l,cycle.start,cycle.end,{automatic:true,today:day});if(active.movementDiff!==null&&active.movementDiff!==0)reasons.add('movement')}catch{}
 }
 return [...reasons];
}
export function documentInput(b){
 const type=String(b.kind),start=String(b.start),end=String(b.end);
 if(!['prosegur','x','report'].includes(type)||!validDate(start)||!validDate(end)||start>end)throw error('Tipo ou período inválido.');
 const mime=String(b.mime),ext={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png'}[mime];
 if(!ext||typeof b.data!=='string'||b.data.length>2800000||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.data))throw error('Use PDF, JPG ou PNG com até 2 MB.');
 const buffer=Buffer.from(b.data,'base64');
 if(!buffer.length||buffer.length>2*1024*1024)throw error('Arquivo acima de 2 MB.');
 if(ext==='pdf'&&buffer.subarray(0,5).toString()!=='%PDF-'||ext==='jpg'&&buffer.subarray(0,3).toString('hex')!=='ffd8ff'||ext==='png'&&buffer.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw error('O conteúdo não corresponde ao formato informado.');
 return {type,start,end,mime,ext,buffer};
}
function googleClient(scope){
 return new JWT({email:process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,key:process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g,'\n'),scopes:[scope]});
}
async function googleRequest(scope,url,options={}){
 const token=(await googleClient(scope).getAccessToken()).token;
 if(!token)throw error('Não foi possível autorizar o Google.',502);
 const r=await fetch(url,{...options,headers:{...options.headers,Authorization:'Bearer '+token},signal:AbortSignal.timeout(18000),redirect:'error'});
 if(!r.ok)throw error('Google recusou a operação. Verifique a configuração e as permissões ('+r.status+').',502);
 return r.json();
}
const driveScope='https://www.googleapis.com/auth/drive';
export async function uploadDrive(name,mime,buffer,properties={}){
 if(!capabilities().drive)throw error('Google Drive não configurado.',503);
 const boundary='ft360_'+randomUUID();
 const meta={name,parents:[process.env.GOOGLE_DRIVE_FOLDER_ID],appProperties:properties};
 const body=Buffer.concat([Buffer.from('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(meta)+'\r\n--'+boundary+'\r\nContent-Type: '+mime+'\r\n\r\n'),buffer,Buffer.from('\r\n--'+boundary+'--\r\n')]);
 const result=await googleRequest(driveScope,'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
 if(!idValid(result.id))throw error('Google não retornou identificador de arquivo.',502);
 return {id:result.id,name,link:'https://drive.google.com/open?id='+result.id};
}
export async function testDrive(){
 if(!capabilities().drive)throw error('Google Drive não configurado.',503);
 const f=await googleRequest(driveScope,'https://www.googleapis.com/drive/v3/files/'+process.env.GOOGLE_DRIVE_FOLDER_ID+'?supportsAllDrives=true&fields=id,mimeType,driveId,capabilities(canAddChildren)');
 if(!f.driveId||f.mimeType!=='application/vnd.google-apps.folder'||!f.capabilities?.canAddChildren)throw error('Use uma pasta autorizada em Drive compartilhado.',403);
 return true;
}
export async function syncSheets(l){
 if(!capabilities().sheets)throw error('Google Sheets não configurado.',503);
 const id=process.env.GOOGLE_SHEET_ID,scope='https://www.googleapis.com/auth/spreadsheets',base='https://sheets.googleapis.com/v4/spreadsheets/'+id;
 const meta=await googleRequest(scope,base+'?fields=sheets(properties(sheetId,title))');
 if(!meta.sheets?.some(s=>s.properties.title==='FT360_Movimentos'))await googleRequest(scope,base+':batchUpdate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requests:[{addSheet:{properties:{title:'FT360_Movimentos'}}}]})});
 const rows=[['Loja','Início','Fim','Status','Registros X','Esperado (R$)','Físico (R$)','Resultado (R$)','Retirado (R$)','Envio confirmado']];
 for(const w of periodHistory(l))rows.push([l._id,w.start,w.end,w.closed?'Encerrado':'Em aberto',w.records,w.expected/100,w.movementPhysical===null?'':w.movementPhysical/100,w.movementDiff===null?'':w.movementDiff/100,w.dispatch&&!w.dispatch.voided?w.dispatch.amount/100:'',w.dispatch?.receiptConfirmedAt&&!w.dispatch.voided?'Sim':'Não']);
 // Reescreve apenas aba reservada, incluindo vazios para remover dados obsoletos.
 while(rows.length<151)rows.push(Array(10).fill(''));
 await googleRequest(scope,base+'/values/'+encodeURIComponent('FT360_Movimentos!A1:J151')+'?valueInputOption=RAW',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({values:rows})});
 return {link:'https://docs.google.com/spreadsheets/d/'+id+'/edit'};
}
export async function sendPush(subscription,reasons){
 const title='Fundo de Troco 360',body=reasons.length===1&&reasons[0]==='test'?'Notificação de teste recebida.':reasons.map(k=>SMART_LABELS[k]).filter(Boolean).join(' · ')+'. Abra o sistema para consultar.';
 return webpush.sendNotification(subscription,JSON.stringify({title,body}),{TTL:3600,timeout:10000,vapidDetails:{subject:process.env.VAPID_SUBJECT,publicKey:process.env.VAPID_PUBLIC_KEY,privateKey:process.env.VAPID_PRIVATE_KEY}});
}
