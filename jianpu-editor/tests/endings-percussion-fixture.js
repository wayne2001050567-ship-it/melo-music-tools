import {newScore,newMeasure,newNote,setEnding} from '../js/model.js';
export function endingProof(){
  const doc=newScore();doc.meta.title='反覆結尾與打音檢查譜';doc.meta.subtitle='一房跨行，二房跨頁；混合節奏、三連音、和弦及歌詞';
  doc.settings.noteSize=28;
  doc.measures=Array.from({length:16},(_,i)=>{
    const bar=newMeasure();bar.notes=[newNote(1,{octave:3,lyrics:['試','']}),newNote('x',{value:8,dotted:true}),newNote(2,{value:16}),newNote('x'),newNote(3)];
    if(i===0)bar.leftBarline='repeat-start';
    if(i===5)bar.barline='repeat-end';
    if(i===7)bar.breakAfter='page';
    if(i===15)bar.barline='final';return bar;
  });
  setEnding(doc,1,2,5);setEnding(doc,2,6,9);
  doc.harmonies=doc.measures.map((b,i)=>({id:`proof-h${i}`,measureId:b.id,onset:0,text:i%2?'F#m7♭5':'Cmaj7'}));
  doc.spans=[{id:'proof-slur',type:'slur',start:doc.measures[2].notes[0].id,end:doc.measures[4].notes[0].id}];
  return doc;
}
