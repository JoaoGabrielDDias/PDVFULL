export const DEN=[20000,10000,5000,2000,1000,500,200,100,50,25,10,5,1];
export const money=n=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n/100);
export function cents(s){s=String(s).trim().replace(/^R\$\s*/i,'');if(!/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$/.test(s))throw Error('Use valor em reais: 1.234,56');const [a,b='']=s.replace(/\./g,'').split(',');const n=Number(a)*100+Number(b.padEnd(2,'0'));if(!Number.isSafeInteger(n)||n>10000000000)throw Error('Valor fora do limite');return n;}
export const iso=d=>d.toISOString().slice(0,10);
export function validDate(s){return /^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&iso(new Date(s+'T12:00:00Z'))===s}
export function weekOf(s){if(!validDate(s))throw Error('Data inválida');let d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return iso(d)}
export function addDays(s,n){let d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return iso(d)}
export function totals(records,mode){const ordered=records.filter(r=>!r.voided).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));if(mode==='daily')return ordered.reduce((s,r)=>s+r.amount,0);const latest=new Map();for(const r of ordered) latest.set(normalizePDV(r.pdv)||r.pdv,r.amount);return [...latest.values()].reduce((a,b)=>a+b,0)}
export function countTotal(counts){if(!Array.isArray(counts)||counts.length!==DEN.length||counts.some(v=>!Number.isInteger(v)||v<0||v>100000))throw Error('Quantidades inválidas');return counts.reduce((s,q,i)=>s+DEN[i]*q,0)}

// PDV mantém os zeros para apresentação; a chave de comparação ignora zeros iniciais.
export function normalizePDV(pdv){const s=String(pdv??'').trim();return /^\d{1,8}$/.test(s)?s.replace(/^0+(?=\d)/,''):''}
export function samePDV(a,b){return !!normalizePDV(a)&&normalizePDV(a)===normalizePDV(b)}

export const normalizeOCR=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[\u00a0\u202f]/g,' ')
  // Correções apenas nos rótulos, jamais trocar caracteres nos valores financeiros.
  .replace(/\bP[ .\t]*D[ .\t]*V\b/g,'PDV')
  .replace(/\bD[1I]NHEIR[O0]\b/g,'DINHEIRO')
  .replace(/\bC[ .\t]*A[ .\t]*[L1I][ .\t]*C[ .\t]*U[ .\t]*[L1I][ .\t]*A[ .\t]*D[ .\t]*[OA0]\b/g,m=>m.endsWith('A')?'CALCULADA':'CALCULADO');
const calc=/(?:\b(VALOR|SOMA|TOTAL)\s+)?\bCALCULAD[OA0]\b/;
function amountsFromTail(raw){
  // PDV pode estar escrito ao lado, mas nunca deve virar parte do valor.
  const tail=raw.split(/\bPDV\b/)[0].replace(/\.{2,}|…+/g,' ').trim();
  if(/\b(?:NAO|INDEFINIDO|PENDENTE)\b/.test(tail)||/[-−]\s*(?:R\$\s*)?\d|\(\s*(?:R\$\s*)?\d/.test(tail))return [];
  if(/^\s*[:=|.\s]*\s*(?:R\$\s*)?(?:0|ZERO|ZERAD[OA])\s*$/.test(tail))return [{amount:0,whole:false}];
  // Um inteiro isolado é permitido para anotações manuscritas, mas marcado para revisão.
  const whole=tail.match(/^\s*[:=|.\s]*\s*(?:R\$\s*)?(\d{1,8})\s*$/);
  if(whole){try{return [{amount:cents(whole[1]),whole:true}]}catch{return []}}
  // Um decimal isolado separado por vírgula é também aceito (12,5 = 12,50).
  const oneDecimal=tail.match(/^\s*[:=|\s]*\s*(?:R\$\s*)?(\d+,\d)\s*$/);
  if(oneDecimal){try{return [{amount:cents(oneDecimal[1]),whole:false}]}catch{return []}}
  // Agrupamentos com espaço escrito à mão, somente quando o token inteiro é monetário.
  const grouped=tail.match(/^\s*[:=|\s]*\s*(?:R\$\s*)?(\d{1,3}(?: +\d{3})+,\d{2})\s*$/);
  if(grouped){try{return [{amount:cents(grouped[1].replace(/ /g,'')),whole:false}]}catch{return []}}
  const tokens=[...tail.matchAll(/(?<![\d.,])(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}(?![\d.,])|(?<![\d.,])\d+\.\d{2}(?![\d.,])/g)];
  const result=[];for(const m of tokens){
    // Rejeita outro texto entre o rótulo e o número (exceto R$ ou pontilhado).
    const prefix=tail.slice(0,m.index);
    if(/[A-QS-Z]/.test(prefix.replace(/R\$/g,'')))continue;
    let x=m[0];if(!x.includes(','))x=x.replace('.',',');try{result.push({amount:cents(x),whole:false})}catch{}
  }
  return result;
}
const receiptContext=/\b(?:FECHAMENTO\s+X|CONFERENCIA\s+CEGA|DINHEIRO\s+(?:INFORMADO|CALCULAD[OA]|MALOTE)|VALE\s+TROCA|ANULA\s+VENDA)\b/;
const cashLabel=/\bDINHEIRO\s+CALCULAD[OA]\b/;
const excluded=/\b(?:VALE(?:\s+|[-])TROCA|ANULA(?:CAO)?\s+VENDA|VENDA\s+ONLINE|IMPOSTO|ICMS|ISS|TRIBUTO|TAXA|JUROS|DIVERGENCIA)\b/;
// Pontilhado degradado pode aparecer como uma letra isolada (o, i, l); 
// só tolera esse ruído se houver uma única quantia decimal no final da linha.
function cashAmounts(tail){
  const normal=amountsFromTail(tail);if(normal.length)return normal;
  const m=tail.match(/^[ .:|…=]{2,}[ \t]*(?:[OIL][ .:|…=\t]+)+(?:R\$\s*)?((?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})\s*$/);
  if(!m)return [];try{return [{amount:cents(m[1]),whole:false}]}catch{return []}
}
function dateFrom(t){
  const labeled=[...t.matchAll(/\bDATA\s+MOV(?:IMENTO)?[ .:\t=]*(\d{2})[\/-](\d{2})[\/-](\d{4})\b/g)];
  const ds=labeled.length?labeled:[...t.matchAll(/\b(\d{2})[\/-](\d{2})[\/-](\d{4})\b/g)];
  const dates=[...new Set(ds.map(d=>`${d[3]}-${d[2]}-${d[1]}`).filter(validDate))];
  return dates.length===1?dates[0]:'';
}
function timeFrom(t){
  const labeled=[...t.matchAll(/\bHORA(?:RIO)?[ .:\t=]*([01]\d|2[0-3]):([0-5]\d)\b/g)];
  const times=[...new Set((labeled.length?labeled:[...t.matchAll(/\b([01]\d|2[0-3]):([0-5]\d)\b/g)]).map(m=>m[1]+':'+m[2]))];
  return times.length===1?times[0]:'';
}
export function extract(text){
  const t=normalizeOCR(text),lines=t.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
  const receipt=receiptContext.test(t),cash=[],explicit=[],generic=[];let found=false,explicitFound=false,cashFound=false;
  for(let i=0;i<lines.length;i++){
    let line=lines[i];if(/\b(?:DINHEIRO|VALOR|SOMA|TOTAL)$/.test(line)&&/^CALCULAD[OA]\b/.test(lines[i+1]||''))line+=' '+lines[++i];
    const cashMatch=line.match(cashLabel);
    if(cashMatch){
      cashFound=found=true;
      // No comprovante térmico, a coluna monetária deve estar na mesma linha.
      // Uma linha numérica adjacente pode ser DINHEIRO INFORMADO ou DIVERGENCIA.
      for(const candidate of cashAmounts(line.slice(cashMatch.index+cashMatch[0].length)))cash.push({label:'DINHEIRO CALCULADO',...candidate});
      continue;
    }
    if(receipt||excluded.test(line))continue;
    const m=line.match(calc);if(!m||/\bNAO\s*$/.test(line.slice(0,m.index)))continue;
    found=true;const prefix=m[1]||'';if(prefix)explicitFound=true;
    const genericName=line.slice(0,m.index).match(/(?:^|\s)([A-Z]+)\s*$/)?.[1]||'';
    const name=((prefix||genericName)?(prefix||genericName)+' ':'')+(m[0].endsWith('A')?'CALCULADA':'CALCULADO');
    let tail=line.slice(m.index+m[0].length);
    if(/^[\s:|.=R$]*$/.test(tail)&&/^\s*(?:R\$\s*)?(?:[\d., ]+|ZERO|ZERAD[OA])\s*$/.test(lines[i+1]||''))tail=lines[i+1];
    for(const candidate of amountsFromTail(tail))(prefix?explicit:generic).push({label:name,...candidate});
  }
  const matches=(receipt||cashFound)?cash:explicitFound?explicit:generic,unique=[...new Set(matches.map(x=>x.amount))];
  const pdvs=[...t.matchAll(/\bPDV\b[ \t]*(?:(?:N(?:[.º°O]|UMERO)*|#)[ \t]*)?[ \t.:#=\-–…|]*(?:\r?\n[ \t]*)?(\d{1,8})(?![\dA-Z])/g)].map(m=>m[1]);
  const pdvKeys=[...new Set(pdvs.map(normalizePDV))];
  return {amount:unique.length===1?unique[0]:null,label:matches[0]?.label||'',ambiguous:unique.length>1,found,receipt:receipt||cashFound,cashFound,date:dateFrom(t),time:timeFrom(t),pdv:pdvKeys.length===1?pdvs[0]:'',pdvAmbiguous:pdvKeys.length>1,whole:unique.length===1&&matches.some(m=>m.whole)};
}
// Usa posições dos tokens para reunir as colunas quando o OCR segmenta o comprovante.
export function receiptRows(blocks){
  const words=[];const slopes=[];
  for(const b of blocks||[])for(const p of b.paragraphs||[])for(const l of p.lines||[]){
    const ws=(l.words||[]).filter(w=>w.text?.trim()&&w.bbox&&w.bbox.y1>w.bbox.y0&&w.bbox.x1>w.bbox.x0).map(w=>({text:w.text,x:(w.bbox.x0+w.bbox.x1)/2,y:(w.bbox.y0+w.bbox.y1)/2,h:w.bbox.y1-w.bbox.y0})).sort((a,b)=>a.x-b.x);
    words.push(...ws);
    const letters=ws.filter(w=>/[A-Z]{3}/i.test(w.text));
    if(letters.length>=2){const a=letters[0],z=letters.at(-1);if(z.x-a.x>4*Math.max(a.h,z.h)){const k=(z.y-a.y)/(z.x-a.x);if(Math.abs(k)<.2)slopes.push(k)}}
  }
  if(!words.length)return '';
  const median=xs=>{const sorted=[...xs].sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)]};
  const slope=slopes.length>=3?median(slopes):0;
  const h=median(words.map(w=>w.h)), rows=[];
  for(const w of words){w.y-=slope*w.x}
  for(const w of words.sort((a,b)=>a.y-b.y)){
    const row=rows.at(-1);if(row&&Math.abs(row.y-w.y)<=h*.42){row.words.push(w);row.y=median(row.words.map(a=>a.y))}else rows.push({y:w.y,words:[w]});
  }
  return rows.map(r=>r.words.sort((a,b)=>a.x-b.x).map(w=>w.text).join(' ')).join('\n');
}
// Localiza recortes pequenos a partir de rótulos explícitos, sem coordenadas fixas de loja.
export function receiptTargets(blocks){
  const targets={};let pdvRank=0;
  for(const b of blocks||[])for(const p of b.paragraphs||[])for(const l of p.lines||[]){
    const t=normalizeOCR(l.text),ws=(l.words||[]).filter(w=>w.bbox&&w.text?.trim()),last=ws.at(-1);
    if(!last||ws.length<2)continue;
    if(!targets.amount&&cashLabel.test(t)&&/^\d[\d.,]*[,\.]\d{2}$/.test(last.text.trim())&&ws.slice(0,-1).some(w=>/CALCULAD/.test(normalizeOCR(w.text))))targets.amount=last.bbox;
    const pdvIndex=ws.findIndex(w=>/\bPDV\b/.test(normalizeOCR(w.text)));
    if(pdvIndex>=0&&pdvIndex<ws.length-1&&ws.length-pdvIndex<=3&&!/\b(?:HORA|DATA|AUTORIZ|OPERADOR)\b/.test(t.slice(t.indexOf('PDV')))&&last.text.length<=8){const rank=/^\d{1,8}$/.test(last.text.trim())?2:1;if(rank>pdvRank){pdvRank=rank;targets.pdv=last.bbox}}
  }
  return targets;
}
export function extractOCRData(data){
  const raw=extract(data.text),layout=extract(receiptRows(data.blocks));
  if(!raw.receipt&&!layout.receipt)return raw;
  // A geometria é apoio à associação de colunas; conflitos deixam o valor em branco.
  const merged=combineReads([raw,layout]);
  return {...merged,found:raw.found||layout.found,cashFound:raw.cashFound||layout.cashFound};
}
// Consenso de leituras: nunca escolhe automaticamente entre valores diferentes.
export function combineReads(reads){
  if(!reads.length)return {...extract(''),review:[]};
  const results=reads.map(r=>r.extracted||r),receipt=results.some(r=>r.receipt),eligible=receipt?results.filter(r=>r.receipt&&r.cashFound):results;
  const values=[...new Set(eligible.flatMap(r=>r.amount!==null?[r.amount]:(r.candidates||[])))];
  const pdvSet=[...new Set(results.filter(r=>r.pdv).map(r=>normalizePDV(r.pdv)))];
  const ambiguous=values.length>1||eligible.some(r=>r.ambiguous),pdvAmbiguous=pdvSet.length>1||results.some(r=>r.pdvAmbiguous);
  const candidate=eligible.find(r=>r.amount!==null),p=results.find(r=>r.pdv);
  const whole=eligible.some(r=>r.whole&&r.amount===candidate?.amount);
  const review=[];
  if(whole&&!ambiguous)review.push('Valor sem centavos: confira se corresponde a reais inteiros.');
  if(values.length===1&&eligible.filter(r=>r.amount===values[0]).length===1)review.push('Valor localizado em uma única leitura; confira no papel.');
  if(pdvSet.length===1&&results.filter(r=>samePDV(r.pdv,p?.pdv)).length===1)review.push('PDV localizado em uma única leitura; confirme o número.');
  const dates=[...new Set(results.map(r=>r.date).filter(Boolean))],times=[...new Set(results.map(r=>r.time).filter(Boolean))];
  if(dates.length>1)review.push('Datas diferentes entre as leituras; confira a data.');
  if(times.length>1)review.push('Horários diferentes entre as leituras; confira o horário.');
  return {amount:ambiguous?null:candidate?.amount??null,label:candidate?.label||'',ambiguous,pdv:pdvAmbiguous?'':p?.pdv||'',pdvAmbiguous,whole,receipt,cashFound:eligible.some(r=>r.cashFound),review,candidates:values,date:dates.length===1?dates[0]:'',time:times.length===1?times[0]:''};
}
