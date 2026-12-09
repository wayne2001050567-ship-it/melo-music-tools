import {newScore,newMeasure,newNote,uid,insertTimedNotes,addSpan,validateScore} from '../js/model.js';
import {TripletEntry} from '../js/entry.js';
export function highspeedFixture(){
 const d=newScore();d.meta.title='高速打譜與變拍號驗證';d.meta.subtitle='自製素材 · 3:2／自然複合拍／三十二分／弱起／雙段歌詞';d.meta.lyricist='MELO.';d.meta.composer='MELO.';
 function bar(section,meter=null,pickupTicks=null){const b=d.measures.length===1&&!d.measures[0].notes.length?d.measures[0]:newMeasure();if(!d.measures.includes(b))d.measures.push(b);b.section=section;b.meter=meter;b.pickupTicks=pickupTicks;return b;}
 function triple(b,units,octave=0){const buffer=new TripletEntry(false,{});units.forEach(u=>u==='-'?buffer.extend():buffer.pitch(u,{octave,accidental:u===3?'#':''}));const {notes,links}=buffer.compile();insertTimedNotes(d,b.id,b.notes.at(-1)?.id,notes,{unit:8});buffer.commitLinks(d,links);}
 let b=bar('4/4 · 四組八分三連音');for(let i=0;i<4;i++)triple(b,[1,2,3],i%2?1:0);
 b=bar('4/4 · 長短、短長與休止符');triple(b,[1,'-',2]);triple(b,[1,2,'-']);triple(b,[1,0,3],-1);triple(b,[5,5,5]);addSpan(d,'tie',b.notes.at(-2).id,b.notes.at(-1).id);
 b=bar('6/8 · 兩個自然大拍',{beats:6,beatUnit:8});b.notes=Array.from({length:6},(_,i)=>newNote(i%7+1,{value:8,lyrics:['微風陪我前行'[i],'一起歌唱好嗎'[i]]}));
 b=bar('9/8 · 三個自然大拍',{beats:9,beatUnit:8});b.notes=Array.from({length:9},(_,i)=>newNote(i%7+1,{value:8}));
 b=bar('12/8 · 四個自然大拍',{beats:12,beatUnit:8});b.notes=Array.from({length:12},(_,i)=>newNote(i%7+1,{value:8,octave:i%4===0?-2:0}));
 b=bar('回到 4/4 · 密集三十二分',{beats:4,beatUnit:4});b.notes=Array.from({length:32},(_,i)=>newNote(i%7+1,{value:32,octave:i%3===0?-2:i%3===1?2:0,accidental:i%5===0?'#':''}));
 b=bar('4/4 · 弱起一拍',null,48);b.notes=[newNote(5,{value:4,lyrics:['唱','起']})];
 b=bar('4/4 · 雙段歌詞與跨行圓滑線');b.notes=[1,3,5,1].map((n,i)=>newNote(n,{octave:i%2?-2:2,lyrics:['讓微風唱'[i],'陪我前行'[i]]}));
 const first=b;b.breakAfter='line';b=bar('4/4 · 延音線');b.notes=[newNote(1,{value:2}),newNote(1,{value:2})];addSpan(d,'tie',b.notes[0].id,b.notes[1].id);addSpan(d,'slur',first.notes[1].id,b.notes[1].id);
 d.measures.forEach((b,i)=>d.harmonies.push({id:uid(),measureId:b.id,onset:0,text:['C','Am7','F','G/B'][i%4]}));d.measures.at(-1).barline='final';return validateScore(d);
}
