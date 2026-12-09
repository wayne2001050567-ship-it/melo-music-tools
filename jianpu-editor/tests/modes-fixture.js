import {newScore,newMeasure,newNote,putHarmony,insertTimedNotes,validateScore} from '../js/model.js';
export function modesFixture(){
 const d=newScore();d.meta.title='分模式打譜與和弦時間軸';d.meta.subtitle='自製驗證素材 · 和弦先行／旋律填入／歌詞與分數拍';d.chordLibrary=['C','Am','F','G','G7','C/E','Dm7'];d.measures=Array.from({length:8},()=>newMeasure());
 for(let i=0;i<4;i++){putHarmony(d,d.measures[i].id,0,['C','F','C/E','Dm7'][i]);putHarmony(d,d.measures[i].id,96,['Am','G','F','G7'][i]);}
 let cursor={measureId:d.measures[0].id,onset:0};for(let i=0;i<16;i++){const n=newNote([1,3,5,3,2,4,6,5][i%8],{lyrics:['讓微風陪我把旋律唱進心裡你也來唱'[i]||'唱','一起向前唱出我們心裡的那道光芒吧'[i]||'光']});cursor=insertTimedNotes(d,cursor.measureId,null,[n],{onset:cursor.onset}).cursor;}
 d.measures[0].section='先建立和弦骨架，再填旋律與歌詞';d.measures[3].breakAfter='line';
 d.measures[4].meter={beats:6,beatUnit:8};d.measures[4].section='6/8 · 半拍與三分之一大拍';d.measures[4].notes=Array.from({length:6},(_,i)=>newNote(i%7+1,{value:8,lyrics:['微風繼續前行'[i],'']}));putHarmony(d,d.measures[4].id,36,'C/E');putHarmony(d,d.measures[4].id,60,'G7');
 d.measures[5].meter={beats:4,beatUnit:4};d.measures[5].section='4/4 · 三分之一拍和弦定位';const notes=[1,3,5].map(n=>newNote(n,{value:8}));insertTimedNotes(d,d.measures[5].id,null,notes,{unit:8});d.measures[5].notes.push(newNote(6,{value:2,dotted:true}));putHarmony(d,d.measures[5].id,16,'F');putHarmony(d,d.measures[5].id,32,'G');
 d.measures[6].section='無旋律也能建立和弦';putHarmony(d,d.measures[6].id,0,'Am');putHarmony(d,d.measures[6].id,96,'F');putHarmony(d,d.measures[7].id,0,'G7');d.measures[7].barline='final';return validateScore(d);
}
