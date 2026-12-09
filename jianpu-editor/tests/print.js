import {PPQ,newScore,newNote,newMeasure,uid} from '../js/model.js';
import {renderScore} from '../js/render.js';
const d=newScore();d.meta.title='迷錄排版驗證';d.meta.subtitle='自製測試素材 · 多頁／雙段歌詞／跨行弧線／長音中途和弦';
d.measures=Array.from({length:24},(_,i)=>{
  const bar=newMeasure();bar.notes=i%3===0?[newNote(1,{value:2}),newNote(2,{value:4}),newNote(3,{value:4})]:[newNote(5,{value:8}),newNote(6,{value:16,octave:2}),newNote(5,{value:16,octave:-2}),newNote(3,{value:4}),newNote(2,{value:4}),newNote(1,{value:4})];
  bar.notes.forEach((n,j)=>{n.lyrics=['微光在心裡'[j]||'唱','一起往前走'[j]||'吧'];});
  if(i%8===0)bar.section=`段落 ${Math.floor(i/8)+1}`;
  if(i===11)bar.breakAfter='page';if(i===23)bar.barline='final';
  return bar;
});
d.measures.forEach((bar,i)=>{d.harmonies.push({id:uid(),measureId:bar.id,onset:0,text:['C','Am7','F','G/B'][i%4]});if(i%3===0)d.harmonies.push({id:uid(),measureId:bar.id,onset:PPQ,text:'Dm7/G'});});
d.spans=[{id:uid(),type:'slur',start:d.measures[3].notes[2].id,end:d.measures[4].notes[1].id},{id:uid(),type:'slur',start:d.measures[11].notes[2].id,end:d.measures[12].notes[1].id}];
d.spans.push({id:uid(),type:'slur',start:d.measures[0].notes[0].id,end:d.measures[2].notes[3].id},{id:uid(),type:'slur',start:d.measures[0].notes[1].id,end:d.measures[1].notes[3].id});
d.harmonies.push({id:uid(),measureId:d.measures[0].id,onset:PPQ*3,text:'F#m7♭5/C#'});
document.getElementById('proof').append(...renderScore(d,{print:true}).pages);
