import {newNote,addSpan} from './model.js';

// An incomplete group lives only in this transaction buffer, never in the score.
export class TripletEntry {
  constructor(continuous,saved){this.continuous=continuous;this.saved={...saved};this.units=[];this.link=null;}
  get count(){return this.units.length;}
  pitch(degree,defaults){
    if(this.link){const previous=this.units[this.link.index];if(!degree||!previous.degree)throw new Error('弧線端點不能是休止符。');if(this.link.type==='tie'&&(degree==='x'||previous.degree==='x'||previous.degree!==degree||previous.octave!==defaults.octave||previous.accidental!==defaults.accidental))throw new Error('延音線需連接相同音高、八度與升降記號，不能連接打音。');}
    this.units.push({degree,octave:degree&&degree!=='x'?defaults.octave:0,accidental:degree&&degree!=='x'?defaults.accidental:'',link:this.link?{...this.link}:null});this.link=null;
  }
  extend(){if(!this.units.length)throw new Error('請先輸入要延長的音符。');if(this.link)throw new Error('請先輸入弧線終點，或按 Backspace 取消弧線。');this.units.push({extend:true});}
  backspace(){if(this.link)this.link=null;else this.units.pop();}
  span(type){const index=this.units.findLastIndex(u=>!u.extend);if(index<0||!this.units[index].degree)throw new Error('請先輸入有音高的起點。');if(type==='tie'&&this.units[index].degree==='x')throw new Error('打音不能建立延音線。');this.link={type,index};}
  compile(){
    if(this.count!==3||this.link)throw new Error('三連音尚未完成。');
    const notes=[],sourceMap=new Map(),links=[];
    this.units.forEach((u,i)=>{
      if(u.extend){const n=notes.at(-1);if(!n)throw new Error('延長前缺少音符。');if(n.value===8)n.value=4;else n.dotted=true;return;}
      const n=newNote(u.degree,{value:8,octave:u.octave,accidental:u.accidental});sourceMap.set(i,n.id);notes.push(n);
      if(u.link)links.push({type:u.link.type,start:sourceMap.get(u.link.index),end:n.id});
    });return {notes,links};
  }
  commitLinks(doc,links){for(const link of links)addSpan(doc,link.type,link.start,link.end);}
}
