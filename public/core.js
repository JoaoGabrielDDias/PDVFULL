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
  .replace(/\bC[ .\t]*A[ .\t]*[L1I][ .\t]*C[ .\t]*U[ .\t]*[L1I][ .\t]*A[ .\t]*D[ .\t]*[OA0]\b/g,m=>m.endsWith('A')?'CALCULADA':'CALCULADO');
const calc=/(?:\b(VALOR|SOMA|TOTAL)\s+)?\bCALCULAD[OA0]\b/;
function amountsFromTail(raw){
  // PDV pode estar escrito ao lado, mas nunca deve virar parte do valor.
  const tail=raw.split(/\bPDV\b/)[0].trim();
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
export function extract(text){
  const t=normalizeOCR(text),lines=t.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
  const explicit=[],generic=[];let found=false,explicitFound=false;
  for(let i=0;i<lines.length;i++){
    let line=lines[i];if(/\b(?:VALOR|SOMA|TOTAL)$/.test(line)&&/^CALCULAD[OA0]\b/.test(lines[i+1]||'')){line+=' '+lines[++i]}
    const m=line.match(calc);if(!m||/\bNAO\s*$/.test(line.slice(0,m.index)))continue;
    found=true;const prefix=m[1]||'';if(prefix)explicitFound=true;
    const genericName=line.slice(0,m.index).match(/(?:^|\s)([A-Z]+)\s*$/)?.[1]||'';
    // Não interpretar imposto calculado como valor de fechamento.
    if(!prefix&&/^(?:IMPOSTO|ICMS|ISS|TRIBUTO|TAXA|JUROS)$/.test(genericName))continue;
    const name=((prefix||genericName)?(prefix||genericName)+' ':'')+(m[0].endsWith('A')?'CALCULADA':'CALCULADO');
    let tail=line.slice(m.index+m[0].length);
    if(/^[\s:|.=R$]*$/.test(tail)&&/^\s*(?:R\$\s*)?(?:[\d., ]+|ZERO|ZERAD[OA])\s*$/.test(lines[i+1]||''))tail=lines[i+1];
    for(const candidate of amountsFromTail(tail))(prefix?explicit:generic).push({label:name,...candidate});
  }
  const matches=explicitFound?explicit:generic,unique=[...new Set(matches.map(x=>x.amount))];
  const pdvs=[...t.matchAll(/\bPDV\b[ \t]*(?:(?:N(?:[.º°O]|UMERO)*|#)[ \t]*)?[:#=\-–.]?[ \t]*(?:\r?\n[ \t]*)?(\d{1,8})(?![\dA-Z])/g)].map(m=>m[1]);
  const pdvKeys=[...new Set(pdvs.map(normalizePDV))];
  const d=t.match(/\b(?:DATA\s*[:=]?\s*)?(\d{2})[\/-](\d{2})[\/-](\d{4})\b/);
  const date=d?`${d[3]}-${d[2]}-${d[1]}`:'';
  const time=t.match(/\b(?:HORA(?:RIO)?\s*[:=]?\s*)?([01]\d|2[0-3]):([0-5]\d)\b/)?.[0]?.match(/\d{2}:\d{2}/)?.[0]||'';
  return {amount:unique.length===1?unique[0]:null,label:matches[0]?.label||'',ambiguous:unique.length>1,found,date:validDate(date)?date:'',time,pdv:pdvKeys.length===1?pdvs[0]:'',pdvAmbiguous:pdvKeys.length>1,whole:unique.length===1&&matches.some(m=>m.whole)};
}
// Consenso de leituras: nunca escolhe automaticamente entre valores diferentes.
export function combineReads(reads){
  if(!reads.length)return {...extract(''),review:[]};
  const results=reads.map(r=>r.extracted||r),values=[...new Set(results.filter(r=>r.amount!==null).map(r=>r.amount))];
  const pdvSet=[...new Set(results.filter(r=>r.pdv).map(r=>normalizePDV(r.pdv)))];
  const ambiguous=values.length>1||results.some(r=>r.ambiguous),pdvAmbiguous=pdvSet.length>1||results.some(r=>r.pdvAmbiguous);
  const candidate=results.find(r=>r.amount!==null),p=results.find(r=>r.pdv);
  const whole=results.some(r=>r.whole&&r.amount===candidate?.amount);
  const review=[];
  if(whole&&!ambiguous)review.push('Valor sem centavos na anotação: confira se corresponde a reais inteiros.');
  if(values.length===1&&results.filter(r=>r.amount===values[0]).length===1)review.push('Valor localizado em uma única leitura; confira no papel.');
  if(pdvSet.length===1&&results.filter(r=>samePDV(r.pdv,p?.pdv)).length===1)review.push('PDV localizado em uma única leitura; confirme o número.');
  return {amount:ambiguous?null:candidate?.amount??null,label:candidate?.label||'',ambiguous,pdv:pdvAmbiguous?'':p?.pdv||'',pdvAmbiguous,whole,review,date:results.find(r=>r.date)?.date||'',time:results.find(r=>r.time)?.time||''};
}
