import {newScore,newMeasure,newNote,uid,PPQ,insertRhythm} from '../js/model.js';
export function chordFixture(){
  const doc=newScore();doc.meta.title='和弦位置排版檢查';doc.meta.subtitle='常見拍位保持外觀 · 其他和弦依時間定位（自製素材）';doc.measures=[];
  const counts=[1,2,3,1,2,1,2,3];
  for(let i=0;i<counts.length;i++){
    const bar=newMeasure();doc.measures.push(bar);
    bar.notes=[1,3,5,3].map((degree,j)=>newNote(degree,{lyrics:[['和','弦','與','旋律'][j],'']}));
    if(i===3)bar.notes=[newNote(1,{value:1,lyrics:['長音','']})];
    if(i===5){bar.notes=[];insertRhythm(doc,bar.id,null,'triplet8');bar.notes.push(newNote(5,{value:2,dotted:true}));}
    const labels=i===4?['F#m7♭5/C#','G7sus4/B']:['C','Am7','G/B'];
    const onsets=counts[i]===1?[PPQ*3]:counts[i]===2?[PPQ*3,PPQ]:[0,PPQ,PPQ*3];
    // Deliberately store two chords in reverse time order to verify visual sorting.
    onsets.forEach((onset,j)=>doc.harmonies.push({id:uid(),measureId:bar.id,onset,text:labels[j]}));
  }
  doc.measures.at(-1).barline='final';return doc;
}
