import test from 'node:test';
import assert from 'node:assert/strict';
import {QUESTION_UNITS,MAX_MM,formatLength,parseLength,makeDecimalConversion,correctDecimalAnswer,abacusDigits,decimalShape,generateDecimalConversion} from '../decimal-conversions.mjs';

test('Conversions exactes dans les quatre unités autorisées',()=>{
 for(const [mm,from,to,source,result] of [
  [2500,'m','cm','2,5','250'],
  [450,'cm','m','45','0,45'],
  [1250000,'km','m','1,25','1250'],
  [35,'cm','m','3,5','0,035'],
  [800,'m','mm','0,8','800'],
  [4,'mm','m','4','0,004'],
  [1,'mm','km','1','0,000001'],
  [MAX_MM,'km','mm','9,999999','9999999']
 ]){
  const task=makeDecimalConversion(mm,from,to);
  assert.equal(task.source,source);assert.equal(task.result,result);
  assert.equal(correctDecimalAnswer(result,task),true);
  assert.equal(correctDecimalAnswer(result.replace(',','.'),task),true);
  assert.equal(correctDecimalAnswer('0',task),false);
 }
});
test('Validation décimale stricte et zéros équivalents',()=>{
 assert.equal(parseLength('2,500','m'),2500);
 assert.equal(parseLength('002.50','m'),2500);
 assert.equal(parseLength('35,000','mm'),35);
 for(const x of ['','0','-1','1e3','1,2.3','1,','1.0001','10000','NaN','Infinity'])assert.equal(parseLength(x,'m'),null,x);
 for(const unit of ['hm','dam','dm'])assert.throws(()=>formatLength(1000,unit));
});
test('Représentation physique de la grille sans caractère virgule dans les cases',()=>{
 assert.deepEqual(abacusDigits(30500),{digits:['3','0','5','0','0'],positions:[2,3,4,5,6]});
 assert.deepEqual(abacusDigits(4),{digits:['4'],positions:[6]});
 assert.deepEqual(abacusDigits(MAX_MM),{digits:Array(7).fill('9'),positions:[0,1,2,3,4,5,6]});
 assert.throws(()=>abacusDigits(MAX_MM+1));
});
test('Toutes les paires et tous les niveaux de précision restent exacts et dans la grille',()=>{
 for(const from of QUESTION_UNITS)for(const to of QUESTION_UNITS){
  if(from===to)continue;
  for(let maxDecimalPlaces=1;maxDecimalPlaces<=6;maxDecimalPlaces++){
   for(const fractional of [true,false]){
    for(let i=0;i<100;i++){
     const task=generateDecimalConversion(from,to,{fractional,maxDecimalPlaces,random:()=>i/100});
     assert.equal(parseLength(task.source,from),task.mm);
     assert.equal(parseLength(task.result,to),task.mm);
     assert.equal(decimalShape(task)==='integer',!fractional);
     assert.ok(Math.max((task.source.split(',')[1]||'').length,(task.result.split(',')[1]||'').length)<=maxDecimalPlaces);
     assert.ok(task.mm>0&&task.mm<=MAX_MM);
    }
   }
  }
 }
});

test('Chaque page décimale contient deux passages vers un entier et un passage inverse',async()=>{
 const {generateDecimalSeries,decimalShape,parseLength}=await import('../decimal-conversions.mjs');
 for(const count of [4,5])for(let precision=1;precision<=6;precision++)for(const maxShift of [3,5,6]){
  for(let page=0;page<25;page++){
   const tasks=generateDecimalSeries({count,maxShift,maxDecimalPlaces:precision,offset:page});
   const shapes=tasks.map(decimalShape);
   assert.ok(shapes.filter(x=>x==='source').length>=2);
   assert.ok(shapes.includes('result'));
   assert.equal(new Set(tasks.map(t=>t.from+'/'+t.to+'/'+t.mm)).size,count);
   for(const t of tasks){
    assert.equal(parseLength(t.source,t.from),t.mm);
    assert.equal(parseLength(t.result,t.to),t.mm);
    assert.ok(Math.max((t.source.split(',')[1]||'').length,(t.result.split(',')[1]||'').length)<=precision);
   }
   if(precision>=3)assert.ok(shapes.includes('both'));
  }
 }
 const history=[];
 for(let page=0;page<10;page++){
  const tasks=generateDecimalSeries({count:4,maxShift:3,maxDecimalPlaces:1,offset:page,history,random:()=>0});
  assert.equal(new Set(tasks.map(t=>t.from+'/'+t.to+'/'+t.mm)).size,4);
 }
});
