import {OUTLIER_ALERTS_ENABLED} from '../public/smart.js';
import {activeCycle,localDay,fundHistory} from './ledger.js';
import {addDays,normalizePDV,countTotal} from './core.js';
const dayCount=(a,b)=>Math.max(0,Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000)+1);
const median=values=>{const s=[...values].sort((a,b)=>a-b),i=Math.floor(s.length/2);return s.length%2?s[i]:Math.round((s[i-1]+s[i])/2)};
export function smartFacts(l,now=new Date()){
 const day=localDay(now),cycle=activeCycle(l,day),periods=Object.values(l.periods||{}),closed=periods.filter(p=>p.closed);
 const all=l.records.filter(r=>!r.voided&&normalizePDV(r.pdv)&&r.date<=day);
 const active=cycle.waiting?[]:all.filter(r=>r.date>=cycle.start&&!closed.some(p=>r.date>=p.start&&r.date<=p.end));
 const todayPDVs=[...new Set(active.filter(r=>r.date===day).map(r=>normalizePDV(r.pdv)))];
 const days=new Set(active.map(r=>r.date)),missingDays=[];
 if(!cycle.waiting)for(let d=addDays(day,-7);d<day;d=addDays(d,1))if(d>=cycle.start&&!days.has(d)&&!closed.some(p=>d>=p.start&&d<=p.end))missingDays.push(d);
 const recent=active.filter(r=>r.date>=addDays(day,-6)),groups=new Map();
 for(const r of recent){if(r.amount<=0)continue;const pdv=normalizePDV(r.pdv),key=r.date+':'+pdv+':'+r.amount,g=groups.get(key)||{pdv,date:r.date,amount:r.amount,count:0};g.count++;groups.set(key,g)}
 const duplicates=[...groups.values()].filter(r=>r.count>1).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
 const current=periods.filter(p=>!p.closed&&p.start===cycle.start&&p.end<=day).sort((a,b)=>b.end.localeCompare(a.end))[0];
 const outliers=[];
 if(OUTLIER_ALERTS_ENABLED&&current?.mode!=='progressive'&&!periods.some(p=>!p.closed&&p.mode==='progressive'&&p.start<=day&&p.end>=cycle.start)){
  const byPDV=new Map();
  for(const r of all){if(r.amount<=0||r.date<addDays(day,-34)||closed.some(p=>p.mode==='progressive'&&r.date>=p.start&&r.date<=p.end))continue;const id=normalizePDV(r.pdv);if(!byPDV.has(id))byPDV.set(id,[]);byPDV.get(id).push(r)}
  const baseline=new Map();
  for(const r of recent){if(r.amount<=0)continue;const pdv=normalizePDV(r.pdv),key=pdv+':'+r.date;
   if(!baseline.has(key)){const floor=addDays(r.date,-28),past=(byPDV.get(pdv)||[]).filter(p=>p.date<r.date&&p.date>=floor).map(p=>p.amount);baseline.set(key,past.length>=5?{median:median(past),samples:past.length}:null)}
   const b=baseline.get(key);if(b&&r.amount>=b.median*2&&r.amount-b.median>=10000)outliers.push({id:r.id,pdv,date:r.date,amount:r.amount,...b})
  }
 }
 const fh=fundHistory(l).slice(0,3);
 const withdrawals=closed.filter(p=>p.independentClosed&&Array.isArray(p.movementCounts)&&countTotal(p.movementCounts)>0&&(!p.dispatch||p.dispatch.voided)).sort((a,b)=>b.end.localeCompare(a.end)).slice(0,5).map(p=>({start:p.start,end:p.end,closedAt:p.closedAt||''}));
 return {day,cycle,cycleDays:cycle.waiting?0:dayCount(cycle.start,day),todayPDVs,missingDays,duplicates,outliers:outliers.sort((a,b)=>b.date.localeCompare(a.date)||b.amount-a.amount).slice(0,5),fundRecurring:fh.filter(f=>f.diff!==null&&f.diff!==0).length>=2,fundCountAt:fh[0]?.at||null,withdrawals};
}
