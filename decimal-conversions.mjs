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
// Bounded generation without retries: each supported ordered pair can produce
// decimal questions, while mm itself necessarily remains an integer.
export function generateDecimalConversion(from,to,{fractional=true,maxSignificant=4,random=Math.random}={}){
 const high=Math.max(factor(from),factor(to)),low=Math.min(factor(from),factor(to));
 if(from===to)throw new RangeError('Conversion sans changement d’unité');
 if(!Number.isInteger(maxSignificant)||maxSignificant<1||maxSignificant>7)throw new RangeError('Précision invalide');
 const bound=Math.min(MAX_MM,10**maxSignificant-1);
 const pick=n=>Math.min(n-1,Math.max(0,Math.floor(random()*n)));
 let mm;
 if(!fractional){
  mm=(1+pick(Math.max(1,Math.floor(bound/high))))*high;
 }else{
  // Pick a non-multiple of the larger unit, with varying positions of digits.
  const scale=low>1&&pick(2)===0?low:1;
  const span=Math.max(1,Math.floor(Math.max(bound,scale)/scale));
  const period=high/scale;
  const count=span-Math.floor(span/period);
  const k=pick(count);
  mm=(1+k+Math.floor(k/(period-1)))*scale;
 }
 return makeDecimalConversion(mm,from,to);
}
