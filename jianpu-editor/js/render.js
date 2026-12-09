import { PPQ, ticks, writtenTicks, beatTicks, meterLabel, total, capacity, meterAt, expectedTicks, hasPitch, keySignatureLabel, meterLabel as labelAt } from './model.js';
export const PAGE = { width:794, height:1123, margin:48 };
const NS='http://www.w3.org/2000/svg';
export const OCTAVE_DOT_GAP=4.5;
const FAMILY='Arial, "PingFang TC", "Microsoft JhengHei", sans-serif';
export function svg(tag,attrs={},content) {
  const node=document.createElementNS(NS,tag);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));
  if(content!==undefined)node.textContent=content;
  return node;
}
const text=(x,y,value,size=18,attrs={})=>svg('text',{x,y,'font-size':size,...attrs},value);
export const beamLevels=n=>n.value>=32?3:n.value>=16?2:n.value>=8?1:0;
export const lowDotY=n=>n.value>=8?38+Math.max(1,beamLevels(n)-1)*6:29;
const line=(x1,y1,x2,y2,attrs={})=>svg('line',{x1,y1,x2,y2,stroke:'currentColor','stroke-width':1.4,...attrs});
let ctx;
function measure(value,size,weight=400) {
  ctx??=document.createElement('canvas').getContext('2d');
  ctx.font=`${weight} ${size}px ${FAMILY}`;
  return ctx.measureText(value).width;
}
// Long sounds retain separate quarter-note dash slots for mid-note harmony anchors.
export function slotsFor(bar) {
  let onset=0;const slots=[];
  for(const note of bar.notes){
    const written=writtenTicks(note),factor=note.tupletId?2/3:1;
    if(written>=PPQ*2)for(let pos=0;pos<written;pos+=PPQ)slots.push({note,onset:onset+pos*factor,duration:Math.min(PPQ,written-pos)*factor,sustain:pos>0});
    else slots.push({note,onset,duration:ticks(note),sustain:false});
    onset+=ticks(note);
  }
  return slots;
}
function measureSpec(doc,bar) {
  const scale=doc.settings.noteSize/28,lyricSize=doc.settings.lyricSize;
  const harmony=doc.harmonies.filter(h=>h.measureId===bar.id).sort((a,b)=>a.onset-b.onset);
  const equalCells=(harmony.length===1&&harmony[0].onset===0)||(harmony.length===2&&harmony[0].onset===0&&harmony[1].onset===expectedTicks(doc,bar)/2);
  const anchored=!equalCells;
  const source=slotsFor(bar);
  for(const h of anchored&&bar.notes.length?harmony:[])if(!source.some(s=>s.onset===h.onset))source.push({onset:h.onset,anchorOnly:true});
  source.sort((a,b)=>a.onset-b.onset);
  const slots=source.map(slot=>{
    const chordHalf=Math.max(0,...(anchored?harmony:[]).filter(h=>h.onset===slot.onset).map(h=>(measure(h.text,16,600)+14)/2));
    const lyricHalf=slot.sustain||slot.anchorOnly?0:Math.max(0,...slot.note.lyrics.map(l=>measure(l,lyricSize)/2+5));
    // Short notes need less empty padding, but glyphs and annotations keep their clearance.
    const padding=slot.anchorOnly?8:slot.sustain?15:slot.note.value>=32?8:slot.note.value>=16?8:slot.note.value>=8?10:15;
    const left=Math.max(slot.anchorOnly?8:padding*scale,lyricHalf,chordHalf+4);
    const right=Math.max(slot.anchorOnly?8:Math.max(padding,!slot.sustain&&slot.note.dotted?21:0)*scale,lyricHalf,chordHalf+4);
    return {...slot,left,right,width:left+right,weight:slot.anchorOnly ? 0.35 :Math.max(.4,Math.min(1,slot.duration/PPQ))};
  });
  // One/two labels occupy equal cells from each cell's left edge, independent of stored onset.
  const labelMinimum=anchored?Math.max(0,...harmony.map(h=>measure(h.text,16,600)+30),...harmony.slice(1).map((h,i)=>((measure(h.text,16,600)+measure(harmony[i].text,16,600))/2+24)*expectedTicks(doc,bar)/(h.onset-harmony[i].onset))):harmony.length*Math.max(0,...harmony.map(h=>measure(h.text,16,600)+30));
  return {bar,duration:expectedTicks(doc,bar),equalCells,meter:meterAt(doc,bar),slots,harmony,min:Math.max(100,slots.reduce((sum,s)=>sum+s.width,0)+28,labelMinimum,...(!bar.notes.length&&anchored?harmony.filter(h=>h.onset>0).map(h=>28+Math.max(0,(measure(h.text,16,600)+14)/2-4)*expectedTicks(doc,bar)/h.onset):[]))};
}
// The same geometry drives screen, print and PNG; computed positions never enter files.
export function layoutScore(doc) {
  const available=PAGE.width-2*PAGE.margin,rawRows=[];let specs=[];
  for(const bar of doc.measures){
    const spec=measureSpec(doc,bar);
    if(specs.length&&(specs.length>=doc.settings.barsPerLine||specs.reduce((s,b)=>s+b.min,0)+spec.min>available||bar.section||bar.pickupTicks)){rawRows.push(specs);specs=[];}
    specs.push(spec);if(bar.breakAfter){rawRows.push(specs);specs=[];}
  }
  if(specs.length)rawRows.push(specs);
  const rows=rawRows.map((specs,index)=>{
    const minimum=specs.reduce((sum,s)=>sum+s.min,0),width=Math.max(available*Math.min(1,specs.length/doc.settings.barsPerLine),minimum),compression=Math.min(1,available/minimum);
    let x=PAGE.margin;
    const placed=specs.map(s=>{
      const w=s.min+(width-minimum)/specs.length;
      const spare=w-28-s.slots.reduce((sum,slot)=>sum+slot.width,0);
      const weight=s.slots.reduce((sum,slot)=>sum+slot.weight,0)||1;let cursor=14;
      const slots=s.slots.map(slot=>{const extra=spare*slot.weight/weight;const cx=cursor+slot.left+extra/2;cursor+=slot.width+extra;return {...slot,x:cx};});
      const out={...s,x,width:w,slots};x+=w;return out;
    });
    return {index,specs:placed,compression,arcSegments:[],tupletSegments:[],arcOverflow:false};
  });
  const locations=new Map(),order=new Map();let ordinal=0;
  rows.forEach(row=>row.specs.forEach(spec=>spec.slots.filter(s=>!s.sustain&&!s.anchorOnly).forEach(s=>{locations.set(s.note.id,{row:row.index,x:spec.x+s.x});order.set(s.note.id,ordinal++);} )));
  // Inner/shorter arcs claim lower lanes; outer and crossing arcs move above them.
  const spans=[...doc.spans].sort((a,b)=>(order.get(a.end)-order.get(a.start))-(order.get(b.end)-order.get(b.start)));
  const scale=doc.settings.noteSize/28;
  for(const row of rows){
    const lanes=Array.from({length:8},()=>[]);
    for(const group of doc.tuplets){
      const spec=row.specs.find(s=>s.bar.notes.some(n=>n.id===group.noteIds[0]));if(!spec)continue;
      const members=spec.slots.filter(s=>!s.anchorOnly&&group.noteIds.includes(s.note.id));
      if(members.length){const pad=members.length===1?12:7;row.tupletSegments.push({id:group.id,start:spec.x+members[0].x-pad*scale,end:spec.x+members.at(-1).x+pad*scale});}
    }
    for(const span of spans){
      const a=locations.get(span.start),b=locations.get(span.end);if(!a||!b||row.index<a.row||row.index>b.row)continue;
      const start=row.index===a.row?a.x:PAGE.margin+2,end=row.index===b.row?b.x:row.specs.at(-1).x+row.specs.at(-1).width-2;
      let lane=lanes.findIndex(items=>items.every(s=>end+10<s.start||start-10>s.end));
      if(lane<0){lane=7;row.arcOverflow=true;}
      const offset=-((row.tupletSegments.length?66:34)+lane*24)*scale,h=Math.min(span.type==='tie'?14:22,Math.max(8,(end-start)*.12))*scale;
      const segment={id:span.id,type:span.type,start,end,lane,offset,h};lanes[lane].push(segment);row.arcSegments.push(segment);
    }
    const notes=row.specs.flatMap(s=>s.bar.notes);
    const noteTop=Math.min(-14*scale,...notes.filter(n=>hasPitch(n)&&n.octave>0).map(n=>(-17-(n.octave-1)*OCTAVE_DOT_GAP-2)*scale),...notes.filter(n=>hasPitch(n)&&n.accidental).map(()=>-30*scale));
    const arcTop=Math.min(noteTop,...(row.tupletSegments.length?[-55*scale]:[]),...row.arcSegments.map(s=>s.offset-s.h));
    row.chordOffset=arcTop-12;
    const hasHarmony=row.specs.some(s=>s.harmony.length),hasSection=Boolean(row.specs[0].bar.section);
    // Bounds include only symbols actually present, with a small collision margin.
    row.top=hasHarmony?row.chordOffset-18:arcTop-3;
    // Stack the section badge above actual content, without an empty chord lane.
    row.sectionOffset=row.top-10;
    if(hasSection)row.top-=30;
    const musicBottom=Math.max(17*scale,...notes.map(n=>(n.value>=8?27+(beamLevels(n)-1)*6:17)*scale),...notes.filter(n=>hasPitch(n)&&n.octave<0).map(n=>(lowDotY(n)+(Math.abs(n.octave)-1)*OCTAVE_DOT_GAP+2)*scale));
    row.hasFirst=notes.some(n=>n.lyrics[0]||n.extends[0]);
    row.hasSecond=notes.some(n=>n.lyrics[1]||n.extends[1]);
    // A missing first verse does not reserve a blank lyric line.
    row.lyricY=[null,null];let bottom=musicBottom;
    for(let verse=0;verse<2;verse++)if(verse===0?row.hasFirst:row.hasSecond){
      const baseline=bottom+4+doc.settings.lyricSize*.8;
      row.lyricY[verse]=baseline;bottom=baseline+doc.settings.lyricSize*.25;
    }
    row.bottom=Math.max(29*scale,bottom)+2;
    for(const spec of row.specs){const bar=spec.bar,previous=doc.measures[doc.measures.indexOf(bar)-1];spec.meterCaption=[previous&&bar.meter&&labelAt(doc,bar)!==labelAt(doc,previous)?labelAt(doc,bar):'',bar.pickupTicks?`弱起 ${bar.pickupTicks/PPQ} 四分拍`:''].filter(Boolean).join(' · ');}
    row.meterCaption=row.specs[0].meterCaption;
    if(row.specs.some(s=>s.meterCaption))row.top-=24;
    row.contentTop=row.top;
    row.endingSegments=[];
    for(const ending of doc.endings||[]){
      const from=doc.measures.findIndex(b=>b.id===ending.startMeasureId),to=doc.measures.findIndex(b=>b.id===ending.endMeasureId);
      const covered=row.specs.filter(s=>{const i=doc.measures.indexOf(s.bar);return i>=from&&i<=to;});
      if(!covered.length)continue;
      const first=covered[0],last=covered.at(-1);
      row.endingSegments.push({id:ending.id,number:ending.number,start:first.x+2,end:last.x+last.width-2,starts:first.bar.id===ending.startMeasureId,ends:last.bar.id===ending.endMeasureId,offset:row.top-22});
    }
    if(row.endingSegments.length)row.top-=25;
    row.height=row.bottom-row.top;
  }
  const pages=[];let page,cursor;
  const newPage=()=>{page={index:pages.length,rows:[]};pages.push(page);cursor=pages.length===1?(doc.meta.subtitle?132:112):64;};newPage();
  for(const row of rows){
    if(page.rows.length&&(cursor+row.height>PAGE.height-44||rows[row.index-1].specs.at(-1).bar.breakAfter==='page'))newPage();
    row.y=cursor-row.top;page.rows.push(row);cursor=row.y+row.bottom+doc.settings.lineGap+6;
  }
  return pages;
}
export function timePositionX(spec,onset){
  const time=Math.max(0,Math.min(spec.duration,onset));
  if(!spec.bar.notes.length)return 14+(spec.width-28)*time/spec.duration;
  const exact=spec.slots.find(s=>s.onset===time);if(exact)return exact.x;
  const before=spec.slots.filter(s=>s.onset<time).at(-1)||{onset:0,x:14};
  const after=spec.slots.find(s=>s.onset>time&&s.onset<=spec.duration)||{onset:spec.duration,x:spec.width-14};
  return before.x+(after.x-before.x)*(time-before.onset)/(after.onset-before.onset||1);
}
export function timeAtX(spec,x){
  let low=0,high=spec.duration-1;while(low<high){const middle=Math.floor((low+high)/2);if(timePositionX(spec,middle)<x)low=middle+1;else high=middle;}
  const before=Math.max(0,low-1);return Math.abs(timePositionX(spec,before)-x)<Math.abs(timePositionX(spec,low)-x)?before:low;
}
function drawBarline(g,x,y,kind,scale){
  const top=y-17*scale,bottom=y+29*scale;g.append(line(x,top,x,bottom,{'stroke-width':kind==='final'?3.5:1.4}));
  if(kind!=='normal')g.append(line(x-5,top,x-5,bottom,{'stroke-width':kind==='final'?1.4:1.5}));
  if(kind.startsWith('repeat'))for(const dy of [-3,10])g.append(svg('circle',{cx:x+(kind==='repeat-start'?7:-12),cy:y+dy*scale,r:2,fill:'currentColor'}));
}
// Adjacent measures share one boundary. Matching choices draw once; different
// special choices remain visible on their respective sides of that boundary.
function drawBoundary(g,x,y,right,left,scale){
  const group=svg('g',{class:'measure-boundary','data-right':right,'data-left':left});
  g.append(group);
  if(right==='repeat-end'&&left==='repeat-start'){
    const top=y-17*scale,bottom=y+29*scale;
    group.append(line(x-5,top,x-5,bottom),line(x,top,x,bottom,{'stroke-width':3.5}),line(x+5,top,x+5,bottom));
    for(const dx of [-12,12])for(const dy of [-3,10])group.append(svg('circle',{cx:x+dx,cy:y+dy*scale,r:2,fill:'currentColor'}));
  }else if(right==='normal'||left==='normal'||right===left){
    drawBarline(group,x,y,right==='normal'?left:right,scale);
  }else{
    drawBarline(group,x-6,y,right,scale);drawBarline(group,x+6,y,left,scale);
  }
}
function drawHeader(root,doc,pageIndex){
  if(pageIndex){root.append(text(48,53,doc.meta.title,15,{'font-weight':600}));return;}
  const title=doc.meta.title||'未命名簡譜';
  root.append(text(397,56,title,30,{'text-anchor':'middle','font-weight':700,textLength:Math.min(680,measure(title,30,700)),lengthAdjust:'spacingAndGlyphs'}));
  if(doc.meta.subtitle)root.append(text(397,79,doc.meta.subtitle,13,{'text-anchor':'middle',textLength:Math.min(680,measure(doc.meta.subtitle,13)),lengthAdjust:'spacingAndGlyphs'}));
  root.append(text(48,doc.meta.subtitle?111:91,`${keySignatureLabel(doc.meta.key)}    ${meterLabel(doc,doc.measures[0])}    ${meterAt(doc,doc.measures[0]).beatUnit===8?'♩.':'♩'} = ${doc.meta.tempo}`,17,{'font-weight':600}));
  root.append(text(746,doc.meta.subtitle?98:78,doc.meta.lyricist?`${doc.meta.lyricist} 詞`:'',13,{'text-anchor':'end'}));
  root.append(text(746,doc.meta.subtitle?116:96,doc.meta.composer?`${doc.meta.composer} 曲`:'',13,{'text-anchor':'end'}));

}
export function renderScore(doc,{selectedId,selectedIds=[],selectedBar,timeCursor=null,editorMode='melody',print=false}={}) {
  const pages=layoutScore(doc),result=[],selection=new Set(selectedIds),scale=doc.settings.noteSize/28;
  for(const p of pages){
    const root=svg('svg',{xmlns:NS,viewBox:`0 0 ${PAGE.width} ${PAGE.height}`,width:PAGE.width,height:PAGE.height,class:'score-svg',role:'img','aria-label':`${doc.meta.title}，第 ${p.index+1} 頁`});
    root.append(svg('rect',{width:PAGE.width,height:PAGE.height,fill:'#fff'}));drawHeader(root,doc,p.index);
    for(const row of p.rows){
      const g=svg('g',{transform:`translate(${PAGE.margin*(1-row.compression)} 0) scale(${row.compression} 1)`});root.append(g);
      for(const spec of row.specs){
        const {bar,x,width,slots}=spec,y=row.y;
        if(!print){
          g.append(svg('rect',{x,y:y+row.top,width,height:row.height,rx:5,fill:selectedBar===bar.id?'#b48a6410':'transparent',stroke:'none','data-bar-id':bar.id,class:'bar-target'}));
          g.append(text(x+4,y+Math.max(row.top+10,row.chordOffset-23),String(doc.measures.indexOf(bar)+1),10,{fill:total(bar)!==expectedTicks(doc,bar)?'#b44537':'#9b9a94',class:'editor-only'}));
        }
        if(spec.meterCaption)g.append(text(x+4,y+row.contentTop+14,spec.meterCaption,13,{'font-weight':600,class:'meter-change'}));
        if(bar.section){
          const labelWidth=Math.min(measure(bar.section,16,700)+20,PAGE.width-PAGE.margin-x-20),labelX=x+20;
          g.append(svg('rect',{x:labelX,y:y+row.sectionOffset-17,width:labelWidth,height:24,rx:4,fill:'#eee7dc',class:'section-badge'}));
          const attrs={'font-weight':700,fill:'#59452f',class:'section-label'};
          if(measure(bar.section,16,700)>labelWidth-20){attrs.textLength=labelWidth-20;attrs.lengthAdjust='spacingAndGlyphs';}
          g.append(text(labelX+10,y+row.sectionOffset,bar.section,16,attrs));
        }
        const index=row.specs.indexOf(spec),next=row.specs[index+1];
        if(index===0)drawBoundary(g,x,y,'normal',bar.leftBarline??'normal',scale);
        drawBoundary(g,x+width,y,bar.barline,next?.bar.leftBarline??'normal',scale);
        for(const slot of slots){
          if(slot.anchorOnly)continue;
          const n=slot.note,cx=x+slot.x,active=!print&&selectedId===n.id,inRange=!print&&selection.has(n.id);
          const group=svg('g',{'data-note-id':n.id,class:`note-target${active?' selected':''}${inRange?' range-selected':''}`,tabindex:print?-1:0,role:'button','aria-label':`${slot.sustain?'延長音':n.degree==='x'?'打音':n.degree===0?'休止符':`音符 ${n.degree}`}，第 ${doc.measures.indexOf(bar)+1} 小節`});
          group.append(svg('rect',{x:cx-slot.left,y:y-27*scale,width:slot.width,height:row.bottom+27*scale,rx:6,class:'note-hit',fill:active?'#b48a6435':inRange?'#b48a6420':'transparent',stroke:active?'#a17650':inRange?'#c2ab91':'none'}));
          group.append(text(cx,y+11*scale,slot.sustain?'－':n.degree==='x'?'×':n.degree,doc.settings.noteSize,{'text-anchor':'middle','font-family':'Arial, sans-serif','font-weight':600,'pointer-events':'none'}));
          if(!slot.sustain){
            if(n.accidental&&hasPitch(n))group.append(text(cx-8*scale,y-12*scale,{'#':'♯',b:'♭',n:'♮'}[n.accidental],14*scale,{'text-anchor':'middle','font-family':FAMILY,class:'accidental'}));
            if(n.dotted&&writtenTicks(n)<PPQ*2)group.append(svg('circle',{cx:cx+13*scale,cy:y+3*scale,r:1.8*scale,fill:'currentColor'}));
            if(hasPitch(n))for(let i=0;i<Math.abs(n.octave);i++)group.append(svg('circle',{cx,cy:y+(n.octave>0?(-17-i*OCTAVE_DOT_GAP):(lowDotY(n)+i*OCTAVE_DOT_GAP))*scale,r:1.7*scale,fill:'currentColor'}));
            n.lyrics.forEach((lyric,i)=>{
              if(row.lyricY[i]===null)return;
              const ly=y+row.lyricY[i];
              if(lyric)group.append(text(cx,ly,lyric,doc.settings.lyricSize,{'text-anchor':'middle'}));
              if(n.extends[i])group.append(line(cx-7,ly-3,cx+7,ly-3,{'stroke-width':1}));
            });
          }g.append(group);
        }
        for(let level=1;level<=3;level++){
          let run=[],beat=-1;
          const flush=()=>{if(run.length)g.append(line(x+run[0].x-7*scale,y+(26+(level-1)*6)*scale,x+run.at(-1).x+7*scale,y+(26+(level-1)*6)*scale,{'stroke-width':1.6*scale,'pointer-events':'none',class:'rhythm-beam','data-level':level,'data-beat':beat}));run=[];};
          for(const slot of slots){if(slot.anchorOnly)continue;const b=slot.note.tupletId||Math.floor(slot.onset/beatTicks(doc,bar)),eligible=!slot.sustain&&beamLevels(slot.note)>=level;if(b!==beat||slot.note.breakBeam||!eligible)flush();beat=b;if(eligible)run.push(slot);}flush();
        }
        for(const [index,h] of spec.harmony.entries()){
          const hy=y+row.chordOffset,hw=measure(h.text,16,600)+14;
          const hx=spec.equalCells?x+index*width/spec.harmony.length+8+hw/2:x+Math.max(hw/2+8,Math.min(width-hw/2-8,timePositionX(spec,h.onset)));
          const hg=svg('g',{'data-harmony-id':h.id,class:`harmony-target${!print&&timeCursor?.measureId===bar.id&&timeCursor.onset===h.onset?' current-harmony':''}`});
          hg.append(svg('rect',{x:hx-hw/2,y:hy-16,width:hw,height:23,rx:5,fill:'#f5f4f0',stroke:'#c5c2bb','stroke-width':.8}));
          hg.append(text(hx,hy+1,h.text,16,{'text-anchor':'middle','font-weight':600}));g.append(hg);
        }
      }
      if(!print&&timeCursor){const spec=row.specs.find(s=>s.bar.id===timeCursor.measureId);if(spec){const cx=spec.x+timePositionX(spec,timeCursor.onset),top=row.y+row.top+12,bottom=row.y+row.bottom;
        const cursor=svg('g',{class:'time-cursor editor-only','data-cursor-measure':timeCursor.measureId,'data-cursor-onset':timeCursor.onset,'aria-label':`時間游標，第 ${doc.measures.indexOf(spec.bar)+1} 小節`,'pointer-events':'none'});
        cursor.append(line(cx,top,cx,bottom,{stroke:editorMode==='chord'?'#a26130':'#846b50','stroke-width':2,'stroke-opacity':.55,'stroke-dasharray':'5 3'}),svg('path',{d:`M ${cx-5} ${top-5} L ${cx+5} ${top-5} L ${cx} ${top+2} Z`,fill:'#a26130'}));g.append(cursor);
      }}
      for(const t of row.tupletSegments){
        const y=row.y-38*scale,c=(t.start+t.end)/2,gap=8*scale;
        const mark=svg('g',{'data-tuplet-id':t.id,class:'tuplet-target','aria-label':'三連音群組'});
        mark.append(line(t.start,y+5*scale,t.start,y),line(t.start,y,c-gap,y),line(c+gap,y,t.end,y),line(t.end,y,t.end,y+5*scale));
        mark.append(svg('rect',{x:c-gap,y:y-16*scale,width:gap*2,height:22*scale,fill:'#fff'}));
        mark.append(text(c,y-1*scale,'3',12*scale,{'text-anchor':'middle','font-weight':600}));g.append(mark);
      }
      for(const s of row.arcSegments){const y=row.y+s.offset;g.append(svg('path',{'data-span-id':s.id,d:`M ${s.start} ${y} C ${s.start+8} ${y-s.h}, ${s.end-8} ${y-s.h}, ${s.end} ${y}`,fill:'none',stroke:'currentColor','stroke-width':1.4*scale,'pointer-events':'none'}));}
      for(const e of row.endingSegments){
        const y=row.y+e.offset,mark=svg('g',{class:'ending-bracket','data-ending-id':e.id,'data-start':e.starts,'data-end':e.ends,'aria-label':`${e.number===1?'一房':'二房'}${e.starts?'':'延續'}`,'pointer-events':'none'});
        mark.append(line(e.start,y,e.end,y));
        if(e.starts)mark.append(line(e.start,y,e.start,y+12));
        if(e.ends&&e.number===1)mark.append(line(e.end,y,e.end,y+12));
        mark.append(text(e.start+7,y+16,e.starts?`${e.number}.`:`${e.number}.（續）`,13,{'font-weight':600}));g.append(mark);
      }
    }
    root.append(text(397,1090,`${p.index+1} / ${pages.length}`,11,{'text-anchor':'middle',fill:'#777'}));result.push(root);
  }
  return {pages:result,layout:pages};
}
