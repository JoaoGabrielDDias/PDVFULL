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

