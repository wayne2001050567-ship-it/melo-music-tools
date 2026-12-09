import {layoutScore,renderScore} from '../js/render.js';
import {newScore,newMeasure,newNote} from '../js/model.js';
const logs=[],assert=(v,m)=>{if(!v)throw Error(m);};
function test(name,run){try{run();logs.push('PASS '+name);}catch(e){logs.push('FAIL '+name+': '+e.message);}}
function fixture(value,size=22){const doc=newScore();doc.settings.noteSize=size;doc.measures=Array.from({length:4},()=>({...newMeasure(),notes:Array.from({length:value},()=>newNote(1,{value}))}));return doc;}
test('22 字級的四小節八分音符保持同一行',()=>{assert(layoutScore(fixture(8))[0].rows[0].specs.length===4,'提前換行');});
test('十六分縮至可讀下限，其餘符值維持原寬',()=>{const widths=[4,8,16,32].map(value=>layoutScore(fixture(value,28))[0].rows[0].specs[0].slots[0].width);assert(JSON.stringify(widths)===JSON.stringify([30,20,16,16]),'十六分間距或其他符值改變');});
test('22 字級的滿拍十六分音符每行可容納三小節',()=>{const doc=fixture(16),rows=layoutScore(doc).flatMap(p=>p.rows);assert(rows.map(r=>r.specs.length).join(',')==='3,1','十六分音符仍提前換行');assert(rows.flatMap(r=>r.specs).every(s=>s.slots.length===16),'排版遺失音符');assert(rows.every(r=>r.compression===1),'靠縮小整行才容納三小節');});
test('左上記號不加寬，附點與歌詞仍保有留白',()=>{const doc=fixture(16,28);doc.measures[0].notes[0]=newNote(1,{value:16,dotted:true,lyrics:['很長的歌詞','']});const before=layoutScore(doc)[0].rows[0].specs[0].slots[0];doc.measures[0].notes[0].accidental='#';const s=layoutScore(doc)[0].rows[0].specs[0].slots[0];assert(s.left===before.left&&s.width===before.width&&s.right>=21&&s.width>=90,'記號加寬或附點歌詞空間不足');});
test('混合節奏與和弦位置有序，排版不更改資料',()=>{const doc=fixture(8);doc.measures[0].notes=[newNote(1),newNote(2,{value:8}),newNote(3,{value:16,dotted:true}),newNote(4,{value:32})];doc.harmonies=[{id:'h1',measureId:doc.measures[0].id,onset:48,text:'Cmaj7'}];const before=JSON.stringify(doc);const slots=layoutScore(doc)[0].rows[0].specs[0].slots;assert(slots.every((s,i)=>!i||s.x>slots[i-1].x),'音符順序錯誤');assert(JSON.stringify(doc)===before,'資料被更動');});
test('八分與十六分的畫面及列印共用相同音符位置',()=>{for(const value of [8,16]){const doc=fixture(value);const positions=print=>renderScore(doc,{print}).pages.map(p=>Array.from(p.querySelectorAll('.note-target text'),n=>n.getAttribute('x')));assert(JSON.stringify(positions(false))===JSON.stringify(positions(true)),'輸出位置不同');}});
document.getElementById('results').textContent=logs.join('\n');document.title=logs.some(l=>l.startsWith('FAIL'))?'FAIL':'PASS';
