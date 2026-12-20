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
const normalizeText=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\u00a0/g,' ');
const calc=/(?:\b(VALOR|SOMA|TOTAL)\s+)?\bCALCULAD[OA0]\b/;
function amountsFromTail(tail){
  // Nunca interpretar texto de outro campo, negativos, milhar incompleto ou inteiro não monetário como valor.
  if(/\b(?:NAO|INDEFINIDO|PENDENTE)\b/.test(tail)||/[-−]\s*(?:R\$\s*)?\d|\(\s*(?:R\$\s*)?\d/.test(tail))return [];
  if(/^\s*[:=|.\s]*\s*(?:R\$\s*)?(?:0|ZERO|ZERAD[OA])\s*$/.test(tail))return [0];
  const tokens=[...tail.matchAll(/(?<![\d.,])(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}(?![\d.,])|(?<![\d.,])\d+\.\d{2}(?![\d.,])/g)].map(m=>m[0]);
  const result=[];for(let x of tokens){if(!x.includes(','))x=x.replace('.',',');try{result.push(cents(x))}catch{}}
  return result;
}
export function extract(text){
  const t=normalizeText(text),lines=t.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
  const explicit=[],generic=[];let found=false,explicitFound=false;
  for(let i=0;i<lines.length;i++){
    let line=lines[i];if(/\b(?:VALOR|SOMA|TOTAL)$/.test(line)&&/^CALCULAD[OA0]\b/.test(lines[i+1]||'')){line+=' '+lines[++i]}
    const m=line.match(calc);if(!m||/\bNAO\s*$/.test(line.slice(0,m.index)))continue;
    found=true;const prefix=m[1]||'';if(prefix)explicitFound=true;const genericName=line.slice(0,m.index).match(/(?:^|\s)([A-Z]+)\s*$/)?.[1]||'';const name=((prefix||genericName)?(prefix||genericName)+' ':'')+(m[0].endsWith('A')?'CALCULADA':'CALCULADO');
    let tail=line.slice(m.index+m[0].length);
    // A linha seguinte só é candidata se contiver exclusivamente moeda/número, nunca outro rótulo.
    if(/^[\s:|.=R$]*$/.test(tail)&&/^\s*(?:R\$\s*)?(?:[\d.,]+|ZERO|ZERAD[OA])\s*$/.test(lines[i+1]||''))tail=lines[i+1];
    for(const amount of amountsFromTail(tail))(prefix?explicit:generic).push({label:name,amount});
  }
  const matches=explicitFound?explicit:generic,unique=[...new Set(matches.map(x=>x.amount))];
  const pdvs=[...t.matchAll(/\bPDV\b[ \t]*(?:(?:N(?:[.º°O]|UMERO)*|#)[ \t]*)?[:#=\-–.]?[ \t]*(?:\r?\n[ \t]*)?(\d{1,8})(?!\d)/g)].map(m=>m[1]);
  const pdvKeys=[...new Set(pdvs.map(normalizePDV))];
  const d=t.match(/\b(?:DATA\s*[:=]?\s*)?(\d{2})[\/-](\d{2})[\/-](\d{4})\b/);
  const date=d?`${d[3]}-${d[2]}-${d[1]}`:'';
  const time=t.match(/\b(?:HORA(?:RIO)?\s*[:=]?\s*)?([01]\d|2[0-3]):([0-5]\d)\b/)?.[0]?.match(/\d{2}:\d{2}/)?.[0]||'';
  return {amount:unique.length===1?unique[0]:null,label:matches[0]?.label||'',ambiguous:unique.length>1,found,date:validDate(date)?date:'',time,pdv:pdvKeys.length===1?pdvs[0]:'',pdvAmbiguous:pdvKeys.length>1};
}
