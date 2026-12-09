// Exact arithmetic for the advanced length-conversion route.
// The seven abacus columns represent integer millimetres, not binary floats.
// Only the four teaching units may occur in questions.
export const QUESTION_UNITS=Object.freeze(['km','m','cm','mm']);
export const GRID_UNITS=Object.freeze(['km','hm','dam','m','dm','cm','mm']);
const FACTORS=Object.freeze({km:1000000,m:1000,cm:10,mm:1});
export const MAX_MM=9999999;
function factor(unit){
 if(!QUESTION_UNITS.includes(unit))throw new RangeError('Unité non autorisée');
 return FACTORS[unit];
}
function checkMm(mm){
 if(!Number.isSafeInteger(mm)||mm<=0||mm>MAX_MM)throw new RangeError('Longueur hors abaque');
}
export function formatLength(mm,unit){
 checkMm(mm);
 const f=factor(unit),whole=Math.floor(mm/f),rest=mm%f;
 if(!rest)return String(whole);
 return whole+','+String(rest).padStart(String(f).length-1,'0').replace(/0+$/,'');
}
// French comma and physical keyboard dot; equivalent terminal zeros accepted.
// No exponents, signs, mixed separators or rounded values.
export function parseLength(value,unit){
 const f=factor(unit);
 const raw=String(value).trim();
 if(!/^\d+(?:[,.]\d+)?$/.test(raw)||raw.length>40)return null;
 const [whole,fraction='']=raw.split(/[,.]/);
 const places=String(f).length-1;
 const significant=fraction.replace(/0+$/,'');
 if(significant.length>places)return null;
 const n=Number(whole);
 if(!Number.isSafeInteger(n)||n>MAX_MM)return null;
 const mm=n*f+Number(significant.padEnd(places,'0')||'0');
 return Number.isSafeInteger(mm)&&mm>0&&mm<=MAX_MM?mm:null;
}
export function makeDecimalConversion(mm,from,to){
 checkMm(mm);factor(from);factor(to);
 if(from===to)throw new RangeError('Conversion sans changement d’unité');
 return {from,to,mm,source:formatLength(mm,from),result:formatLength(mm,to)};
}
export function correctDecimalAnswer(answer,task){
 return parseLength(answer,task.to)===task.mm;
}
export function abacusDigits(mm){
 checkMm(mm);
 const chars=String(mm).split('');
 const start=GRID_UNITS.length-chars.length;
 return {digits:chars,positions:chars.map((_,i)=>start+i)};
}
export function decimalShape(task){
 const a=task.source.includes(','),b=task.result.includes(',');
 return a?(b?'both':'source'):(b?'result':'integer');
}
// Bound fractional precision in the larger unit, not the physical magnitude.
// Generate ordinary values across the abacus, including values below one.
export function generateDecimalConversion(from,to,{fractional=true,maxDecimalPlaces=3,random=Math.random}={}){
 const high=Math.max(factor(from),factor(to)),low=Math.min(factor(from),factor(to));
 if(from===to)throw new RangeError('Conversion sans changement d’unité');
 if(!Number.isInteger(maxDecimalPlaces)||maxDecimalPlaces<1||maxDecimalPlaces>6)throw new RangeError('Précision invalide');
 const pick=n=>Math.min(n-1,Math.max(0,Math.floor(random()*n)));
 let mm;
 if(!fractional){
  mm=(1+pick(Math.floor(MAX_MM/high)))*high;
 }else{
  const available=Math.min(maxDecimalPlaces,String(high).length-1);
  // When possible, vary whether the smaller unit is itself fractional.
  const gap=String(high/low).length-1;
  const depth=1+pick(available);
  const places=available>gap&&pick(2)===0?Math.min(depth,gap):depth;
  const scale=high/10**places,period=high/scale;
  const span=Math.floor(MAX_MM/scale);
  const count=span-Math.floor(span/period);
  const k=pick(count);
  mm=(1+k+Math.floor(k/(period-1)))*scale;
 }
 return makeDecimalConversion(mm,from,to);
}

// Choose the mathematical transition first, then a compatible pair and exact value.
// On every ordinary page at least two decimal -> integer and one integer -> decimal.
// Decimal -> decimal appears as soon as the precision and unit gap permit it.
export function generateDecimalSeries({count=4,maxShift=6,maxDecimalPlaces=3,offset=0,history=[],random=Math.random}={}){
 if(![1,4,5].includes(count)||!Number.isInteger(maxShift)||maxShift<1||maxShift>6||
    !Number.isInteger(maxDecimalPlaces)||maxDecimalPlaces<1||maxDecimalPlaces>6)throw new RangeError('Série invalide');
 const pick=n=>Math.min(n-1,Math.max(0,Math.floor(random()*n)));
 const shuffle=xs=>{const a=[...xs];for(let i=a.length-1;i>0;i--){const j=pick(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
 const pairs=QUESTION_UNITS.flatMap(from=>QUESTION_UNITS.filter(to=>to!==from&&Math.abs(GRID_UNITS.indexOf(to)-GRID_UNITS.indexOf(from))<=maxShift).map(to=>({from,to})));
 const candidates=shape=>pairs.flatMap(({from,to})=>{
  const high=Math.max(factor(from),factor(to)),low=Math.min(factor(from),factor(to));
  const gap=String(high/low).length-1,available=Math.min(maxDecimalPlaces,String(high).length-1);
  if(shape==='integer')return [{from,to,scale:high,period:0}];
  if(shape==='source'&&factor(from)<=factor(to)||shape==='result'&&factor(from)>=factor(to))return [];
  const min=shape==='both'?gap+1:1,max=shape==='both'?available:Math.min(gap,available);
  return Array.from({length:Math.max(0,max-min+1)},(_,i)=>({from,to,scale:high/10**(min+i),period:10}));
 });
 const fourth=candidates('both').length?'both':offset%3===2?'integer':'result';
 const cycle=['source','result','source',fourth,'result'];
 const shapes=count===1?[cycle[offset%cycle.length]]:shuffle(cycle.slice(0,count));
 const usedPairs=new Set(),usedSteps=new Set(),out=[];
 for(const shape of shapes){
  const options=shuffle(candidates(shape));
  options.sort((a,b)=>{
   const rank=p=> (usedPairs.has(p.from+'/'+p.to)?0:20)+(usedSteps.has(Math.abs(GRID_UNITS.indexOf(p.from)-GRID_UNITS.indexOf(p.to)))?0:4);
   return rank(b)-rank(a);
  });
  let task;
  for(let attempt=0;attempt<80;attempt++){
   const p=options[attempt<20?0:pick(options.length)];
   if(!p)throw new Error('Transition décimale impossible');
   const span=Math.floor(MAX_MM/p.scale);
   const count=p.period?span-Math.floor(span/p.period):span;
   const k=(pick(count)+attempt)%count,mm=(1+k+(p.period?Math.floor(k/(p.period-1)):0))*p.scale;
   const t=makeDecimalConversion(mm,p.from,p.to);
   const key='decimal:'+t.from+'/'+t.to+'/'+t.mm;
   if(decimalShape(t)!==shape)throw new Error('Transition décimale incohérente');
   if(out.some(x=>x.from===t.from&&x.to===t.to&&x.mm===t.mm))continue;
   if(history.includes(key)&&attempt<79)continue;
   task=t;history.push(key);if(history.length>80)history.shift();break;
  }
  if(!task)throw new Error('Série décimale impossible');
  usedPairs.add(task.from+'/'+task.to);usedSteps.add(Math.abs(GRID_UNITS.indexOf(task.from)-GRID_UNITS.indexOf(task.to)));out.push(task);
 }
 return out;
}
