import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
test('GRAN : moteur autonome, ressources locales et aucune écriture Connect',()=>{
 const html=read('index.html');
 assert.doesNotMatch(html,/fetch\(|XMLHttpRequest|createClient|sendBeacon|(?:src|href)=["']https?:/);
 assert.match(read('environment.js'),/laboratory:false/);
 assert.match(read('demo-controls.mjs'),/get\('demo'\)==='1'/);
 assert.doesNotMatch(read('demo-controls.mjs'),/fetch\(|getSession|createClient|localStorage|sessionStorage/);
});

// Zéros de la manipulation : calcul déterministe et réversible, sans modifier l'énoncé.
test('Virgule : zéros nécessaires automatiques et zéros internes conservés',()=>{
 const code=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const start=code.indexOf('function automaticHelpDigits(state){'),end=code.indexOf('function renderBoard(i){',start);
 assert.ok(start>=0&&end>start);
 const fn=new Function(code.slice(start,end)+'return automaticHelpDigits')();
 const state={digits:['3','0','5','0','0'],positions:[1,2,3,4,5],original:5,comma:5};
 for(const [comma,expected] of [[5,'30500'],[6,'305000'],[3,'305'],[0,'0305'],[5,'30500']]){
  state.comma=comma;assert.equal(fn(state).join(''),expected);
 }
 assert.deepEqual(state.digits,['3','0','5','0','0']);
});
