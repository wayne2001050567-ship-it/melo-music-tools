import {newScore,newMeasure,newNote,uid,rhythmDemo} from '../js/model.js';
import {renderScore} from '../js/render.js';
const scores=[];
for(const lyrics of [false,true]){
 const d=newScore();d.meta.title=lyrics?'緊湊排版 · 單段歌詞':'緊湊排版 · 十二行無歌詞';
 d.measures=Array.from({length:48},(_,i)=>{const b=newMeasure();b.notes=[1,3,5,2].map((degree,j)=>newNote(degree,{lyrics:lyrics?['微光前行'[j],'']:['','']}));if(i===47)b.barline='final';return b;});
 d.measures.forEach((b,i)=>d.harmonies.push({id:uid(),measureId:b.id,onset:0,text:['C','Am','F','G'][i%4]}));scores.push(d);
}
const complex=rhythmDemo(false);complex.meta.title='緊湊排版 · 三連音與雙段歌詞';complex.measures.forEach(b=>b.notes.forEach((n,i)=>{n.lyrics=['微光前行'[i%4],'一起歌唱'[i%4]];if(i%3===0)n.octave=-2;}));complex.spans.push({id:uid(),type:'slur',start:complex.measures[0].notes[0].id,end:complex.measures[1].notes.at(-1).id});scores.push(complex);
for(const d of scores)document.getElementById('proof').append(...renderScore(d,{print:true}).pages);
