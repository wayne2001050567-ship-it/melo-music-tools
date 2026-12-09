import {normalizeCursor,moveTime,adjacentMeasure,stepTicks,cursorLabel,parseBeatFraction} from './timeline.js';
import {TripletEntry} from './entry.js';
import {setupWorkspace} from './workspace.js';
import {VERSION,keySignatureLabel,hasPitch,setEnding,PPQ,insertEmptyMeasure,putHarmony,meterAt,expectedTicks,setMeasureMeter,insertTimedNotes,extendNote,chordNames,parseChordLibrary,beatTicks,beatCount,meterLabel,clone,uid,newNote,newMeasure,newScore,demoScore,ticks,total,capacity,allNotes,locate,removeDangling,addSpan,reconcileTies,validateScore,lyricTokens,noteRange,copyFragment,pasteFragment,copyMeasures,pasteMeasureChords,guardTupletInsertion,makeTuplet,dissolveTuplet,deleteSelection,RHYTHMS,insertRhythm,rhythmDemo} from './model.js';
import {renderScore,PAGE,timePositionX,timeAtX} from './render.js';
import {pageToPng,downloadBlob} from './export.js';
const $=id=>document.getElementById(id);
const DRAFT='melo-jianpu-draft-v1';
let projectFileHandle=null,fileBusy=false,fileGeneration=0;
let doc=demoScore(),selectedId=doc.measures[0].notes[0].id,selectedBar=doc.measures[0].id;
let editorMode='melody',timeCursor={measureId:selectedBar,onset:0},changingMode=false;
let chordStepState={kind:'measure',fraction:'1/2'},paletteOrder=[],paletteRemembered=new Set(doc.harmonies.map(h=>h.text));
let past=[],future=[],spanStart=null,selectedChord=null,zoom=.9,dirty=false;
let defaults={value:4,octave:0,accidental:'',dotted:false};
let draftTimer;
let entry=null,textMode=null,imeActive=false,pendingAction=null;
let measureClipboard=null,selectedEndingId='',endingEditorBarId=null;
let inputMode='replace',rangeAnchor=selectedId,clipboard=null,lyricVerse=0,latestLayout=[];
const selectedEntries=()=>noteRange(doc,rangeAnchor||selectedId,selectedId);
function resetRange(){rangeAnchor=selectedId;}
const say=(message,error=false)=>{$('status').textContent=message;$('status').classList.toggle('error',error);$('status').hidden=!error;};
const currentBar=()=>doc.measures.find(b=>b.id===selectedBar)||doc.measures[0];
const currentNote=()=>locate(doc,selectedId)?.note;
function preserveSelection(){
  if(!doc.measures.some(b=>b.id===selectedBar))selectedBar=doc.measures[0].id;
  if(selectedId&&!locate(doc,selectedId))selectedId=currentBar().notes[0]?.id||null;
  if(selectedChord&&!doc.harmonies.some(h=>h.id===selectedChord))selectedChord=null;
  if(!locate(doc,rangeAnchor))resetRange();
  if(timeCursor.measureId!==selectedBar)timeCursor={measureId:selectedBar,onset:noteOnset(selectedId)};
  if(editorMode==='chord'||editorMode==='measure'){if(timeCursor.onset>=expectedTicks(doc,currentBar()))timeCursor.onset=0;selectedId=null;rangeAnchor=null;}
  timeCursor=normalizeCursor(doc,timeCursor,{allowEnd:editorMode==='melody'});
}
function mutate(action,message){
  const before=clone(doc),selectionBefore={selectedId,selectedBar,rangeAnchor,selectedChord,timeCursor:clone(timeCursor)};
  try{action();removeDangling(doc);reconcileTies(doc);validateScore(doc);}
  catch(error){doc=before;({selectedId,selectedBar,rangeAnchor,selectedChord,timeCursor}=selectionBefore);preserveSelection();render();say(error.message,true);return false;}
  if(JSON.stringify(before)===JSON.stringify(doc))return false;
  if(JSON.stringify(timeCursor)===JSON.stringify(selectionBefore.timeCursor)&&(selectedId!==selectionBefore.selectedId||selectedBar!==selectionBefore.selectedBar))timeCursor={measureId:selectedBar,onset:noteOnset(selectedId)};
  past.push({doc:before,ui:selectionBefore});if(past.length>80)past.shift();future=[];dirty=true;
  preserveSelection();render();scheduleDraft();if(message)say(message);return true;
}
function scheduleDraft(){
  clearTimeout(draftTimer);$('saveStatus').textContent='正在儲存草稿…';
  draftTimer=setTimeout(()=>{try{localStorage.setItem(DRAFT,JSON.stringify({savedAt:Date.now(),score:doc}));$('saveStatus').textContent='草稿已存於此瀏覽器';}catch{$('saveStatus').textContent='草稿無法儲存，請下載專案備份';}},450);
}
function syncPanel(){
  const note=currentNote(),bar=currentBar(),meter=meterAt(doc,bar);
  for(const el of document.querySelectorAll('[data-meta]'))el.value=doc.meta[el.dataset.meta];
  $('beats').value=meterLabel(doc);
  $('tempoCaption').textContent=meter.beatUnit===8?'♩. 速度':'♩ 速度';
  $('meterHint').textContent=meter.beatUnit===8?`${meterLabel(doc,bar)}：${beatCount(doc,bar)} 個大拍，每大拍三個普通八分音符；速度以附點四分音符計。`:'一般拍：每大拍為四分音符，可混用局部三連音。';
  for(const el of document.querySelectorAll('[data-setting]'))el.value=doc.settings[el.dataset.setting];
  $('selectionLabel').textContent=note?(note.degree==='x'?'× 打音':`音符 ${note.degree}`):'新增音符';
  const range=selectedEntries();
  $('rangeLabel').textContent=range.length>1?`已選 ${range.length} 音`:'未選取片段';
  $('copyFragmentBtn').disabled=!range.length;$('pasteFragmentBtn').disabled=!clipboard;
  $('inputMode').value=inputMode;
  for(const id of ['copyBarFrom','copyBarTo','pasteBarTarget'])$(id).max=doc.measures.length;
  $('pasteBarTarget').value=doc.measures.indexOf(bar)+1;
  $('pasteMeasuresBtn').disabled=!measureClipboard;$('pasteChordsBtn').disabled=!measureClipboard;
  $('measureClipboardStatus').textContent=measureClipboard?`已複製 ${measureClipboard.measures.length} 小節、${measureClipboard.harmonies.length} 個和弦（${measureClipboard.beats}/${measureClipboard.beatUnit}）${measureClipboard.omittedEndings?`；略過 ${measureClipboard.omittedEndings} 個未完整複製的房子`:''}${measureClipboard.omittedSpans?`；略過 ${measureClipboard.omittedSpans} 條跨出範圍的弧線`:''}`:'尚未複製小節';
  [...$('pitchKeys').children].forEach((button,i)=>{button.title=`${inputMode==='insert'?'插入':inputMode==='replace'?'改音':'覆寫'}${i===8?'× 打音（*）':i===0?'休止符':'音符 '+i}`;});
  $('lyricPrevBtn').disabled=!note;$('lyricNextBtn').disabled=!note;
  $('barLabel').textContent=`第 ${doc.measures.indexOf(bar)+1} 小節`;
  for(const [id,prop] of [['duration','value'],['octave','octave'],['accidental','accidental'],['dotted','dotted']]){
    const el=$(id),value=note&&!entry&&inputMode!=='insert'?note[prop]:defaults[prop];if(el.type==='checkbox')el.checked=value;else el.value=value;
  }
  $('degree').value=note?.degree??1;$('degree').disabled=!note;
  for(const id of ['octave','accidental'])$(id).disabled=note?.degree==='x'&&!entry&&inputMode!=='insert';
  $('breakBeam').checked=note?.breakBeam||false;$('breakBeam').disabled=!note;
  for(let i=0;i<2;i++){ $('lyric'+(i+1)).value=note?.lyrics[i]||'';$('lyric'+(i+1)).disabled=!note;$('extend'+(i+1)).checked=note?.extends[i]||false;$('extend'+(i+1)).disabled=!note; }
  for(const id of ['slurBtn','tieBtn','removeSpanBtn','deleteNoteBtn'])$(id).disabled=!note;
  for(const id of ['section','barline','breakAfter'])$(id).value=bar[id];
  $('leftBarline').value=bar.leftBarline??'normal';
  syncEndingPanel();
  $('undoBtn').disabled=!past.length;$('redoBtn').disabled=!future.length;
  $('cancelSpanBtn').hidden=!spanStart;$('slurBtn').classList.toggle('active',spanStart?.type==='slur');$('tieBtn').classList.toggle('active',spanStart?.type==='tie');
  $('chordBeat').max=beatCount(doc,bar);
  $('measureMeter').value=bar.meter?`${bar.meter.beats}/${bar.meter.beatUnit}`:'';
  $('pickupBeats').value=bar.pickupTicks?bar.pickupTicks/PPQ:0;
  $('tripletState').textContent=note?.tupletId?'目前音符屬於三連音；點譜上「3」可選整組。':'選取等值三音或長短兩音，再建立三連音。';
  $('dissolveTupletBtn').disabled=!note?.tupletId;
  $('deleteNoteBtn').textContent=range.length>1?'刪除選取片段':'刪除音符';
  $('duration').disabled=Boolean(note?.tupletId)&&!entry;$('dotted').disabled=Boolean(note?.tupletId)&&!entry;
  [...$('rhythmPattern').options].forEach(o=>o.disabled=Boolean(RHYTHMS[o.value]?.compound&&meter.beatUnit!==8));
  if($('rhythmPattern').selectedOptions[0]?.disabled)$('rhythmPattern').value='triplet8';
  const harmony=harmonyAtCursor();selectedChord=harmony?.id||null;
  if(document.activeElement!==$('chordText'))$('chordText').value=harmony?.text||'';
  setHarmonyPosition(Math.min(expectedTicks(doc,bar)-1,timeCursor.onset));
  $('applyChordBtn').textContent='套用';$('deleteChordBtn').disabled=!harmony;
  renderChordLibrary();updateChordPlacement();updateEntryUI();updateModeUI();updateFileUI();
}
function syncEndingPanel(){
  const index=doc.measures.indexOf(currentBar()),endings=doc.endings||[];
  if(endingEditorBarId!==selectedBar){
    endingEditorBarId=selectedBar;
    selectedEndingId=endings.find(e=>index>=doc.measures.findIndex(b=>b.id===e.startMeasureId)&&index<=doc.measures.findIndex(b=>b.id===e.endMeasureId))?.id||'';
  }
  if(!endings.some(e=>e.id===selectedEndingId))selectedEndingId='';
  const sorted=[...endings].sort((a,b)=>doc.measures.findIndex(m=>m.id===a.startMeasureId)-doc.measures.findIndex(m=>m.id===b.startMeasureId));
  $('endingSelect').replaceChildren(new Option('新增一房／二房',''),...sorted.map(e=>new Option(`${e.number===1?'一房':'二房'} · 第 ${doc.measures.findIndex(b=>b.id===e.startMeasureId)+1}～${doc.measures.findIndex(b=>b.id===e.endMeasureId)+1} 小節`,e.id)));
  $('endingSelect').value=selectedEndingId;
  const ending=endings.find(e=>e.id===selectedEndingId);
  $('endingNumber').value=ending?.number||1;
  $('endingFrom').max=doc.measures.length;$('endingTo').max=doc.measures.length;
  $('endingFrom').value=ending?doc.measures.findIndex(b=>b.id===ending.startMeasureId)+1:index+1;
  $('endingTo').value=ending?doc.measures.findIndex(b=>b.id===ending.endMeasureId)+1:index+1;
  $('removeEndingBtn').disabled=!ending;
  $('applyEndingBtn').textContent=ending?'更新房子':'新增房子';
}
$('endingSelect').onchange=()=>{selectedEndingId=$('endingSelect').value;syncEndingPanel();};
$('applyEndingBtn').onclick=()=>{
  const number=Number($('endingNumber').value),from=Number($('endingFrom').value)-1,to=Number($('endingTo').value)-1;
  mutate(()=>{const ending=setEnding(doc,number,from,to,selectedEndingId||null);selectedEndingId=ending.id;},'反覆結尾已更新。');
};
$('removeEndingBtn').onclick=()=>mutate(()=>{doc.endings=(doc.endings||[]).filter(e=>e.id!==selectedEndingId);selectedEndingId='';},'已移除房子括線，旋律與反覆小節線保留。');
function render(){
  const active=document.activeElement;
  const focusNote=active?.getAttribute('data-note-id');
  const {pages,layout}=renderScore(doc,{selectedId,selectedBar,selectedIds:selectedEntries().map(x=>x.note.id),timeCursor,editorMode});
  latestLayout=layout;
  $('pages').replaceChildren(...pages.map(page=>{const wrap=document.createElement('div');wrap.className='page-wrap';wrap.append(page);return wrap;}));
  applyZoom();syncPanel();
  $('scoreSummary').textContent=`${doc.measures.length} 小節 · ${pages.length} 頁 · ${meterLabel(doc,currentBar())}`;
  const warnings=doc.measures.map((bar,i)=>({bar,i,difference:total(bar)-expectedTicks(doc,bar)})).filter(x=>x.difference!==0);
  $('validationSummary').textContent=warnings.length?`${warnings.length} 小節需確認`:'所有小節拍數正確';
  $('warnings').replaceChildren(...warnings.map(({bar,i,difference})=>{
    const b=document.createElement('button');b.textContent=`第 ${i+1} 小節 ${difference>0?'多':'少'} ${Number((Math.abs(difference)/beatTicks(doc,bar)).toFixed(4))} 拍`;
    b.onclick=()=>{selectedBar=bar.id;selectedId=bar.notes[0]?.id||null;resetRange();selectedChord=null;render();scrollToSelection();};return b;
  }));
  for(const row of layout.flatMap(p=>p.rows)){
    if(row.compression<1||row.arcOverflow){const item=document.createElement('span');item.className='layout-warning';item.textContent=`第 ${doc.measures.indexOf(row.specs[0].bar)+1} 小節起：${row.arcOverflow?'弧線超過 8 層，建議分行':'單一小節過密，已縮窄此行'}`;$('warnings').append(item);}
  }
  if(focusNote){const el=[...$('pages').querySelectorAll('[data-note-id]')].find(n=>n.dataset.noteId===focusNote);el?.focus({preventScroll:true});}
}
function applyZoom(){
  for(const wrap of $('pages').children){wrap.style.width=`${PAGE.width*zoom}px`;wrap.style.height=`${PAGE.height*zoom}px`;const page=wrap.firstChild;page.style.width=`${PAGE.width*zoom}px`;page.style.height=`${PAGE.height*zoom}px`;}
  $('zoomLabel').value=`${Math.round(zoom*100)}%`;$('zoomLabel').textContent=`${Math.round(zoom*100)}%`;
}
let autoFit=true;
function fit(){autoFit=true;zoom=Math.min(1.15,Math.max(.25,($('pages').clientWidth-50)/PAGE.width));applyZoom();}
function scrollToSelection(){const target=editorMode==='chord'||!selectedId?$('pages').querySelector('.time-cursor'):[...$('pages').querySelectorAll('[data-note-id]')].find(n=>n.dataset.noteId===selectedId);target?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'auto'});}
function selectNote(id,extend=false){
  const found=locate(doc,id);if(!found)return;
  if(spanStart){const start=spanStart;const done=mutate(()=>addSpan(doc,start.type,start.id,id),'弧線已加入。');if(done)spanStart=null;}
  if(!extend||!locate(doc,rangeAnchor))rangeAnchor=id;
  selectedId=id;selectedBar=found.measure.id;selectedChord=null;
  const onset=found.measure.notes.slice(0,found.measure.notes.indexOf(found.note)).reduce((s,n)=>s+ticks(n),0);
  timeCursor={measureId:found.measure.id,onset};setHarmonyPosition(Math.min(expectedTicks(doc,found.measure)-1,onset));
  defaults={value:found.note.value,octave:found.note.octave,accidental:found.note.accidental,dotted:found.note.dotted};
  render();
  if(spanStart)say('請選擇起點之後的音符；按 Esc 可取消。');
}
function insertNote(degree){
  if(entry){inputTriplet(degree);return;}
  const pitched=degree!==0&&degree!=='x';
  if(inputMode==='replace'){
    const note=currentNote();if(!note){say('請先點選要修改的音符；要新增音符請切換插入模式。',true);return;}
    mutate(()=>{note.degree=degree;if(!pitched){note.octave=0;note.accidental='';}},'已修改音高；A／S／D 選八度，方向鍵移動。');
    return;
  }
  if(inputMode==='overwrite'&&currentNote()){
    const note=currentNote(),bar=currentBar(),onset=noteOnset(note.id);
    const done=mutate(()=>{note.degree=degree;note.octave=pitched?defaults.octave:0;note.accidental=pitched?defaults.accidental:'';const next=bar.notes[bar.notes.indexOf(note)+1];
      if(next){selectedId=next.id;timeCursor={measureId:bar.id,onset:onset+ticks(note)};}
      else{timeCursor=nextInsertionCursor(bar,onset+ticks(note));selectedBar=timeCursor.measureId;selectedId=currentBar().notes.find(n=>noteOnset(n.id)===timeCursor.onset)?.id||null;}
      resetRange();selectedChord=null;
    },'已覆寫音高，保留時值與歌詞。');
    if(done){focusScore();scrollToSelection();}return;
  }
  mutate(()=>{const n=newNote(degree,{...defaults,accidental:pitched?defaults.accidental:'',octave:pitched?defaults.octave:0});const result=insertTimedNotes(doc,currentBar().id,selectedId,[n],{autoBar:$('autoBars').checked,onset:selectedId?null:timeCursor.onset,mode:inputMode==='overwrite'?'overwrite':'insert'});applyMelodyResult(result);},'已新增音符。');focusScore();scrollToSelection();
}
for(const degree of [0,1,2,3,4,5,6,7]){const b=document.createElement('button');b.textContent=degree==='x'?'×':degree;b.title=degree==='x'?'× 打音（*）':degree===0?'新增休止符':'新增音符 '+degree;b.onclick=()=>insertNote(degree);$('pitchKeys').append(b);}
$('percussionBtn').onclick=()=>{insertNote('x');focusScore();};
$('pages').addEventListener('click',event=>{
  if(entry){clickPageAfterEntry(event);return;}
  if(editorMode==='chord'||editorMode==='measure'){clickTimePoint(event);return;}
  const tuplet=event.target.closest('[data-tuplet-id]');
  if(tuplet){const group=doc.tuplets.find(g=>g.id===tuplet.dataset.tupletId);if(group){selectNote(group.noteIds[0]);selectNote(group.noteIds.at(-1),true);}return;}
  const harmony=event.target.closest('[data-harmony-id]');
  if(harmony){const h=doc.harmonies.find(h=>h.id===harmony.dataset.harmonyId);setEditorMode('chord',{focus:false});setTimeCursor({measureId:h.measureId,onset:editorMode==='measure'?0:h.onset});return;}
  const note=event.target.closest('[data-note-id]');if(note){selectNote(note.dataset.noteId,event.shiftKey);if(editorMode==='lyric'){const field=$('lyric'+(lyricVerse+1));field.focus({preventScroll:true});field.select();}else focusScore();return;}
  const bar=event.target.closest('[data-bar-id]');if(bar){selectedBar=bar.dataset.barId;selectedId=null;timeCursor={measureId:selectedBar,onset:0};if(!currentBar().notes.length)inputMode='insert';resetRange();selectedChord=null;render();focusScore();}
});
$('pages').addEventListener('keydown',event=>{if(event.key===' '){const n=event.target.closest('[data-note-id]');if(n){event.preventDefault();selectNote(n.dataset.noteId);}}});
$('beats').onchange=()=>{
  const [beats,beatUnit]=$('beats').value.split('/').map(Number);
  mutate(()=>{doc.meta.beats=beats;doc.meta.beatUnit=beatUnit;if(doc.harmonies.some(h=>h.onset>=expectedTicks(doc,doc.measures.find(b=>b.id===h.measureId))))throw new Error('有和弦超出新拍號範圍，請先調整和弦位置。');},'曲首拍號已更新；保留原有節奏及小節拍號變更，請檢查拍數。');
};
$('measureMeter').onchange=()=>{const value=$('measureMeter').value;mutate(()=>{const index=doc.measures.indexOf(currentBar()),next=doc.measures[index+1],restore=next?{...meterAt(doc,next)}:null;if($('measureMeterScope').value==='single'&&next&&!next.meter)next.meter=restore;setMeasureMeter(doc,currentBar().id,value?{beats:Number(value.split('/')[0]),beatUnit:Number(value.split('/')[1])}:null);},'已更新小節拍號，保留既有內容。');};
$('pickupBeats').onchange=()=>{const amount=Number($('pickupBeats').value)*PPQ;mutate(()=>{const bar=currentBar();if(!Number.isInteger(amount)||amount<0||amount>=capacity(doc,bar))throw new Error('弱起容量需小於整小節，請使用可精確表示的拍數，例如 0.5、1、1.5；0 表示完整小節。');bar.pickupTicks=amount||null;if(doc.harmonies.some(h=>h.measureId===bar.id&&h.onset>=expectedTicks(doc,bar)))throw new Error('和弦超出弱起範圍。');},'弱起設定已更新。');};
for(const el of document.querySelectorAll('[data-meta]'))el.addEventListener('change',()=>{
  const k=el.dataset.meta,value=k==='tempo'?Number(el.value):el.value;
  if(k==='tempo'&&(!Number.isInteger(value)||value<30||value>240)){say('速度請輸入 30～240 的整數。',true);syncPanel();return;}
  mutate(()=>{doc.meta[k]=value;},k==='key'?`調性已更新為 ${keySignatureLabel(value)}；旋律與和弦保持原樣。`:'曲目資訊已更新。');
});
for(const el of document.querySelectorAll('[data-setting]'))el.addEventListener('change',()=>mutate(()=>{doc.settings[el.dataset.setting]=Number(el.value);},'版面已更新。'));
for(const [id,prop] of [['duration','value'],['octave','octave'],['degree','degree'],['accidental','accidental'],['dotted','dotted'],['breakBeam','breakBeam']])$(id).addEventListener('change',()=>{
  const el=$(id),value=el.type==='checkbox'?el.checked:prop==='degree'&&el.value==='x'?'x':['value','octave','degree'].includes(prop)?Number(el.value):el.value;
  if(entry){if(prop in defaults)defaults[prop]=value;updateEntryUI();return;}
  const note=currentNote();
  if(note?.tupletId&&['value','dotted'].includes(prop)){syncPanel();say('請先解除整組三連音，再修改時值或附點。',true);return;}
  if(prop in defaults)defaults[prop]=value;
  if(note)mutate(()=>{note[prop]=value;if(!hasPitch(note)){note.accidental='';note.octave=0;}},'音符已更新。');
});
for(let i=0;i<2;i++){
  $('lyric'+(i+1)).addEventListener('change',()=>{const n=currentNote();if(n)mutate(()=>{n.lyrics[i]=$('lyric'+(i+1)).value;},'歌詞已更新。');});
  $('extend'+(i+1)).addEventListener('change',()=>{const n=currentNote();if(n)mutate(()=>{n.extends[i]=$('extend'+(i+1)).checked;},'歌詞延伸線已更新。');});
}
$('applyLyricsBtn').onclick=()=>{
  const tokens=lyricTokens($('pasteLyrics').value);if(tokens.some(t=>t.length>40)){say('單一歌詞單位不可超過 40 字，請以空白分開。',true);return;}if(!tokens.length){say('請先輸入歌詞。',true);return;}
  const notes=allNotes(doc).map(x=>x.note),start=notes.findIndex(n=>n.id===selectedId);
  if(start<0){say('請先選取歌詞開始的音符。',true);return;}
  const targets=notes.slice(start).filter(n=>n.degree!==0),verse=Number($('pasteVerse').value);
  if(tokens.length>targets.length){say(`歌詞有 ${tokens.length} 個單位，後方僅有 ${targets.length} 個可用音符。請增加音符或縮短歌詞，內容尚未套用。`,true);return;}
  if(targets.slice(0,tokens.length).some(n=>n.lyrics[verse]||n.extends[verse])&&!confirm('將覆蓋這些音符目前的歌詞，是否套用？'))return;
  mutate(()=>tokens.forEach((t,i)=>{targets[i].lyrics[verse]=t==='_'?'':t;targets[i].extends[verse]=t==='_';}),`已套用 ${tokens.length} 個歌詞單位，休止符已略過。`);
};
function startSpan(type){if(!currentNote())return;spanStart={id:selectedId,type};render();say(`已選弧線起點，請在譜面點選${type==='tie'?'下一個同音':'後方音符'}作為終點。`);}
$('slurBtn').onclick=()=>startSpan('slur');$('tieBtn').onclick=()=>startSpan('tie');
$('cancelSpanBtn').onclick=()=>{spanStart=null;render();say('已取消弧線。');};
$('removeSpanBtn').onclick=()=>mutate(()=>{doc.spans=doc.spans.filter(s=>s.start!==selectedId&&s.end!==selectedId);},'已移除以此音為端點的弧線。');
function deleteNote(){
  if(!currentNote())return;
  mutate(()=>{const bar=currentBar(),index=bar.notes.findIndex(n=>n.id===selectedId);deleteSelection(doc,rangeAnchor||selectedId,selectedId);selectedId=bar.notes[Math.min(index,bar.notes.length-1)]?.id||null;resetRange();},'已刪除選取音符；和弦保留在原拍位。');
}
$('deleteNoteBtn').onclick=deleteNote;
for(const k of ['section','leftBarline','barline','breakAfter'])$(k).addEventListener('change',()=>mutate(()=>{currentBar()[k]=$(k).value;},'小節設定已更新。'));
$('addBarBtn').onclick=addEmptyBar;
$('copyBarBtn').onclick=()=>{
  mutate(()=>{
    const bar=currentBar();
    const index=doc.measures.indexOf(bar),fragment=copyMeasures(doc,index,index);
    const result=pasteFragment(doc,fragment,bar.id);selectedBar=result.measureId;selectedId=result.first;resetRange();selectedChord=null;
  },'已複製整個小節，含歌詞、和弦、弧線及三連音。');
};
$('copyMeasuresBtn').onclick=()=>{
  try{measureClipboard=copyMeasures(doc,Number($('copyBarFrom').value)-1,Number($('copyBarTo').value)-1);syncPanel();say(`已複製小節範圍，可選擇目標並重複貼上。${measureClipboard.omittedEndings?`略過 ${measureClipboard.omittedEndings} 個未完整複製的房子。`:''}`);}catch(error){say(error.message,true);}
};
$('pasteMeasuresBtn').onclick=()=>{
  const target=doc.measures[Number($('pasteBarTarget').value)-1];
  if(!target){say('請選擇有效的目標小節。',true);return;}
  mutate(()=>{const result=pasteFragment(doc,measureClipboard,target.id);selectedBar=result.measureId;selectedId=result.last;resetRange();selectedChord=null;},'已完整插入小節；可繼續貼上相同進行。');
};
$('pasteChordsBtn').onclick=()=>{
  const start=Number($('pasteBarTarget').value)-1;
  // Validate on a snapshot before asking about replacement.
  try{pasteMeasureChords(clone(doc),measureClipboard,start);}catch(error){say(error.message,true);return;}
  const targets=new Set(doc.measures.slice(start,start+measureClipboard.measures.length).map(b=>b.id));
  if(doc.harmonies.some(h=>targets.has(h.measureId))&&!confirm('將取代目標範圍的既有和弦（複製來源無和弦的小節會清空目標和弦），保留旋律與歌詞。可復原，繼續？'))return;
  mutate(()=>{pasteMeasureChords(doc,measureClipboard,start);selectedChord=null;},'已貼上和弦進行；旋律與歌詞保持原樣。');
};
$('deleteBarBtn').onclick=()=>{
  const bar=currentBar();if((bar.notes.length||doc.harmonies.some(h=>h.measureId===bar.id))&&!confirm('刪除此小節與其中內容？可使用復原還原。'))return;
  mutate(()=>{const index=doc.measures.indexOf(bar),following=doc.measures[index+1],followingMeter=following?{...meterAt(doc,following)}:null;if(following&&!following.meter)following.meter=followingMeter;doc.measures.splice(index,1);if(!doc.measures.length)doc.measures.push(newMeasure());selectedBar=doc.measures[Math.min(index,doc.measures.length-1)].id;selectedId=null;resetRange();selectedChord=null;},'已刪除小節。');
};
function refreshHarmonyParts(preferred=Number($('chordPart').value)||0){
  const compound=meterAt(doc,currentBar()).beatUnit===8;
  const parts=compound?[0,6,12,18,24,30,36,42,48,54,60,66]:[0,6,12,16,18,24,30,32,36,42];
  if(preferred>=0&&preferred<beatTicks(doc,currentBar())&&!parts.includes(preferred))parts.push(preferred);
  parts.sort((a,b)=>a-b);
  $('chordPart').replaceChildren(...parts.map(t=>new Option(t===0?'拍頭':compound&&t%24===0?`第 ${t/24+1} 分拍`:!compound&&t===16?'1/3 拍（三連音）':!compound&&t===32?'2/3 拍（三連音）':`${Number((t/beatTicks(doc,currentBar())).toFixed(4))} 大拍後`,t)));
  $('chordPart').value=parts.includes(preferred)?preferred:0;
}
function setHarmonyPosition(onset){
  const beat=Math.floor(onset/beatTicks(doc,currentBar()));$('chordBeat').value=beat+1;refreshHarmonyParts(onset-beat*beatTicks(doc,currentBar()));
}
function updateChordPlacement(){
  const harmony=harmonyAtCursor();
  $('chordCursorLabel').textContent=`${cursorLabel(doc,timeCursor)} · ${harmony?.text||'無和弦'}`;
  $('chordCursorLabel').title=$('chordCursorLabel').textContent;
  for(const button of $('chordChoices').children){const active=button.dataset.chord===harmony?.text;button.setAttribute('aria-pressed',String(active));button.classList.toggle('active',active);}
}
function renderChordLibrary(){
  const names=chordNames(doc),used=new Set(doc.harmonies.map(h=>h.text.trim()));
  paletteOrder=paletteOrder.filter(n=>names.includes(n)||paletteRemembered.has(n));for(const name of names)if(!paletteOrder.includes(name))paletteOrder.push(name);
  $('chordLibraryCount').textContent=`${paletteOrder.length} 個`;$('chordLibraryEmpty').hidden=paletteOrder.length>0;
  if(document.activeElement!==$('preparedChords'))$('preparedChords').value=(doc.chordLibrary||[]).join(' ');
  const existing=new Map([...$('chordChoices').children].map(b=>[b.dataset.chord,b]));
  const buttons=paletteOrder.map(name=>{let button=existing.get(name);if(!button){button=document.createElement('button');button.type='button';button.textContent=name;button.dataset.chord=name;button.onclick=event=>{requestEntryExit(()=>{setEditorMode('chord',{focus:false});applyHarmony(name,{advance:$('chordAutoAdvance').checked});if(event.detail===0)button.focus({preventScroll:true});else focusScore();});};}
    button.title=used.has(name)?`${name} · 譜上已使用`:`${name} · 可直接套用`;return button;});
  if(buttons.length!==$('chordChoices').children.length||buttons.some((b,i)=>$('chordChoices').children[i]!==b))$('chordChoices').replaceChildren(...buttons);
}
$('saveChordLibraryBtn').onclick=()=>{
  try{const names=parseChordLibrary($('preparedChords').value);mutate(()=>{doc.chordLibrary=names;paletteRemembered=new Set(doc.harmonies.map(h=>h.text));},'預備清單已儲存，點和弦即可套用。');}catch(error){say(error.message,true);}
};
$('chordText').addEventListener('input',updateChordPlacement);
for(const id of ['chordBeat','chordPart'])$(id).addEventListener('change',()=>{const onset=(Number($('chordBeat').value)-1)*beatTicks(doc,currentBar())+Number($('chordPart').value);if(!Number.isInteger(onset)||onset<0||onset>=expectedTicks(doc,currentBar())){say('請選擇合法拍點。',true);syncPanel();return;}setTimeCursor({measureId:currentBar().id,onset},{focus:false,follow:false});});
$('clearChordBtn').onclick=()=>{$('chordText').value='';$('chordText').focus();};
$('applyChordBtn').onclick=()=>{
  const value=$('chordText').value,onset=(Number($('chordBeat').value)-1)*beatTicks(doc,currentBar())+Number($('chordPart').value);
  if(!Number.isInteger(Number($('chordBeat').value))||!Number.isInteger(onset)||onset<0||onset>=expectedTicks(doc,currentBar())){say('請選擇有效的大拍與拍內位置。',true);return;}
  timeCursor={measureId:currentBar().id,onset};applyHarmony(value,{advance:$('chordAutoAdvance').checked});
};
$('deleteChordBtn').onclick=deleteCursorHarmony;
function historyUI(){return {selectedId,selectedBar,rangeAnchor,selectedChord,timeCursor:clone(timeCursor)};}
function restoreHistory(snapshot){doc=snapshot.doc;({selectedId,selectedBar,rangeAnchor,selectedChord,timeCursor}=snapshot.ui);dirty=true;spanStart=null;preserveSelection();render();scheduleDraft();}
function undo(){if(entry?.count){entry.backspace();updateEntryUI();return;}if(entry)stopEntry();if(!past.length)return;future.push({doc:clone(doc),ui:historyUI()});restoreHistory(past.pop());say('已復原。');}
function redo(){if(entry)stopEntry();if(!future.length)return;past.push({doc:clone(doc),ui:historyUI()});restoreHistory(future.pop());say('已重做。');}
$('undoBtn').onclick=undo;$('redoBtn').onclick=redo;
function replaceScore(next,message){projectFileHandle=null;fileGeneration++;if(entry)stopEntry();textMode=null;editorMode='melody';doc=next;paletteOrder=[];paletteRemembered=new Set(doc.harmonies.map(h=>h.text));$('chordText').value='';past=[];future=[];spanStart=null;selectedChord=null;selectedBar=doc.measures[0].id;timeCursor={measureId:selectedBar,onset:0};selectedId=doc.measures[0].notes[0]?.id||null;resetRange();dirty=false;setHarmonyPosition(0);render();scheduleDraft();say(message);}
const allowReplace=()=>!dirty||confirm('目前尚有未儲存的變更。要捨棄並繼續嗎？');
$('newBtn').onclick=()=>{if(allowReplace()){inputMode='insert';defaults={value:4,octave:0,accidental:'',dotted:false};replaceScore(newScore(),'已建立空白簡譜並進入插入模式；按 0–7 或 U 開始輸入。');}};
$('demoBtn').onclick=()=>{if(allowReplace())replaceScore(demoScore(),'已載入 MELO. 原創示範曲。');};
const projectFileTypes=[{description:'迷錄簡譜專案',accept:{'application/json':['.melojianpu','.json']}}];
const canSaveToFile=()=>window.isSecureContext&&typeof window.showSaveFilePicker==='function';
const canOpenFile=()=>canSaveToFile()&&typeof window.showOpenFilePicker==='function';
function updateFileUI(){
  for(const id of ['saveBtn','saveAsBtn','openBtn','newBtn','demoBtn'])$(id).disabled=fileBusy;
  const name=projectFileHandle?.name;
  $('fileStatus').textContent=fileBusy?'正在處理本機檔案…':name?`本機檔案：${name}${dirty?'（有未儲存變更）':''}`:canSaveToFile()?'尚未連結本機檔案；首次儲存請選位置':'下載模式：此瀏覽器不支援直接更新原檔';
  $('saveBtn').title=name?`儲存回 ${name}`:canSaveToFile()?'選擇檔案位置並儲存':'下載一份專案副本';
}
function downloadProject(contents,name){
  const blob=new Blob([contents],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function save(saveAs=false){
  if(fileBusy)return;
  let writer=null;
  const generation=fileGeneration;
  try{
    const active=document.activeElement;
    if(active?.matches('input:not([type="file"]),select,textarea'))active.dispatchEvent(new Event('change',{bubbles:true}));
    active?.blur();
    const contents=JSON.stringify(validateScore(doc),null,2),name=(doc.meta.title||'未命名簡譜').replace(/[\\/:*?"<>|]/g,'_')+'.melojianpu';
    if(!canSaveToFile()){
      downloadProject(contents,name);dirty=false;updateFileUI();say('已下載專案副本；此瀏覽器無法直接更新原檔。');return;
    }
    fileBusy=true;updateFileUI();
    const handle=saveAs||!projectFileHandle?await window.showSaveFilePicker({suggestedName:projectFileHandle?.name||name,types:projectFileTypes}):projectFileHandle;
    if(generation!==fileGeneration)return;
    if(typeof handle.queryPermission==='function'&&await handle.queryPermission({mode:'readwrite'})!=='granted'){
      if(typeof handle.requestPermission!=='function'||await handle.requestPermission({mode:'readwrite'})!=='granted')throw new Error('尚未取得檔案寫入權限，內容未儲存。');
    }
    if(generation!==fileGeneration)return;
    writer=await handle.createWritable();await writer.write(contents);await writer.close();writer=null;
    if(generation===fileGeneration){
      projectFileHandle=handle;
      // Edits made while the write was pending remain marked as unsaved.
      dirty=JSON.stringify(validateScore(doc),null,2)!==contents;
      say(dirty?'檔案已儲存；儲存期間的新變更仍需再次儲存。':`已儲存至 ${handle.name}。`);
    }
  }catch(error){
    if(writer)try{await writer.abort();}catch{}
    if(generation===fileGeneration){
      if(error.name==='AbortError')say('已取消儲存，內容保持原樣。');
      else say(`儲存失敗：${error.message}`,true);
    }
  }finally{fileBusy=false;updateFileUI();}
}
async function readProjectFile(file,handle=null){
  const generation=fileGeneration;
  if(file.size>2*1024*1024)throw new Error('檔案超過 2 MB。');
  const source=JSON.parse(await file.text()),next=validateScore(source);
  if(generation!==fileGeneration||!allowReplace())return;
  replaceScore(next,source.version<VERSION?`已升級為第 ${VERSION} 版，原檔會在按下儲存後更新。`:'專案已開啟。');
  projectFileHandle=handle;updateFileUI();
}
async function openProject(){
  if(fileBusy)return;
  if(!canOpenFile()){$('fileInput').click();return;}
  const generation=fileGeneration;
  fileBusy=true;updateFileUI();
  try{
    const [handle]=await window.showOpenFilePicker({types:projectFileTypes,multiple:false});
    const file=await handle.getFile();
    if(generation===fileGeneration)await readProjectFile(file,handle);
  }catch(error){if(generation===fileGeneration&&error.name!=='AbortError')say(`無法開啟：${error.message}`,true);}
  finally{fileBusy=false;updateFileUI();}
}
$('saveBtn').onclick=()=>requestEntryExit(()=>save());
$('saveAsBtn').onclick=()=>requestEntryExit(()=>save(true));
$('openBtn').onclick=()=>requestEntryExit(openProject);
$('fileInput').onchange=async()=>{
  const file=$('fileInput').files[0];if(!file)return;
  try{await readProjectFile(file);}
  catch(error){say(`無法開啟：${error.message}`,true);}finally{$('fileInput').value='';}
};
function preparePrint(){if(entry?.count){const notice=document.createElement('p');notice.textContent='三連音尚未完成，請返回編輯器補完或取消本組後再匯出。';$('printPages').replaceChildren(notice);say(notice.textContent,true);return;}const {pages}=renderScore(doc,{print:true});$('printPages').replaceChildren(...pages);}
window.addEventListener('beforeprint',preparePrint);
$('printBtn').onclick=async()=>{document.activeElement?.blur();await document.fonts.ready;preparePrint();say('請選 A4、100% 縮放，關閉瀏覽器頁首頁尾，再列印或儲存 PDF。');window.print();};
$('zoomOutBtn').onclick=()=>{autoFit=false;zoom=Math.max(.25,zoom-.1);applyZoom();};$('zoomInBtn').onclick=()=>{autoFit=false;zoom=Math.min(1.6,zoom+.1);applyZoom();};$('fitBtn').onclick=fit;
$('helpBtn').onclick=()=>$('helpDialog').showModal();
for(const [key,pattern] of Object.entries(RHYTHMS))$('rhythmPattern').append(new Option(pattern.name,key));
$('insertRhythmBtn').onclick=()=>mutate(()=>{
  const result=insertRhythm(doc,currentBar().id,inputMode==='overwrite'?null:selectedId,$('rhythmPattern').value,currentNote()?.degree||1,{...defaults,autoBar:$('autoBars').checked,mode:inputMode==='overwrite'?'overwrite':'insert',onset:inputMode==='overwrite'||!selectedId?timeCursor.onset:null});
  applyMelodyResult(result);
},'節奏型已插入，可用覆寫模式輸入旋律。');
$('makeTupletBtn').onclick=()=>mutate(()=>makeTuplet(doc,rangeAnchor||selectedId,selectedId,Number($('tupletUnit').value)),'已建立 3:2 三連音，請確認小節拍數。');
$('dissolveTupletBtn').onclick=()=>mutate(()=>dissolveTuplet(doc,selectedId),'已解除整組三連音，恢復原符值並保留歌詞與音高。');
$('rhythmDemoBtn').onclick=()=>{if(allowReplace())replaceScore(rhythmDemo(false),'已載入自製 Slow Rock 三連音示範。');};
$('compoundDemoBtn').onclick=()=>{if(allowReplace())replaceScore(rhythmDemo(true),'已載入自製 12/8 示範，每大拍三個八分音符。');};
$('inputMode').onchange=()=>{inputMode=$('inputMode').value;if(inputMode!=='insert'&&!currentNote()){selectedId=currentBar().notes.find(n=>noteOnset(n.id)===timeCursor.onset)?.id||null;resetRange();render();}focusScore();say(inputMode==='insert'?'數字鍵在選取音符後新增。':inputMode==='replace'?'數字鍵修改目前音高並停留；A／S／D 選八度，方向鍵移動。':'數字鍵覆寫目前音高後前進，保留時值與歌詞。');};
$('clearRangeBtn').onclick=()=>{resetRange();render();};
function copySelection(){
  try{clipboard=copyFragment(doc,rangeAnchor||selectedId,selectedId);syncPanel();say(`已複製 ${clipboard.noteCount} 個音符、${clipboard.measures.length} 個小節片段。${clipboard.omittedEndings?`略過 ${clipboard.omittedEndings} 個未完整選取的房子。`:''}${clipboard.omittedSpans?`略過 ${clipboard.omittedSpans} 條跨出選取範圍的弧線。`:''}`);if(clipboard.omittedEndings)$('status').hidden=false;}
  catch(error){say(error.message,true);}
}
function pasteSelection(){
  mutate(()=>{const result=pasteFragment(doc,clipboard,currentBar().id);selectedId=result.last;selectedBar=result.measureId;rangeAnchor=result.first;selectedChord=null;},'已在目前小節後貼上片段；原有內容完整保留。');scrollToSelection();
}
$('copyFragmentBtn').onclick=copySelection;$('pasteFragmentBtn').onclick=pasteSelection;
function moveLyric(direction){
  const entries=allNotes(doc).filter(x=>x.note.degree!==0),index=entries.findIndex(x=>x.note.id===selectedId),next=entries[index+direction];
  if(index<0||!next){say(direction>0?'已到最後一個歌詞音符。':'已到第一個歌詞音符。');return;}
  selectNote(next.note.id);scrollToSelection();const field=$('lyric'+(lyricVerse+1));field.focus({preventScroll:true});field.select();
}
function deleteLyricBackward(){
  const note=currentNote();if(!note||note.degree===0)return;
  const entries=allNotes(doc).filter(x=>x.note.degree!==0),index=entries.findIndex(x=>x.note.id===selectedId),previous=entries[index-1];
  const move=()=>{if(previous){selectedId=previous.note.id;selectedBar=previous.measure.id;resetRange();timeCursor={measureId:selectedBar,onset:noteOnset(selectedId)};}};
  const changed=mutate(()=>{note.lyrics[lyricVerse]='';note.extends[lyricVerse]=false;move();},'已刪除此音歌詞。');
  if(!changed){move();render();}
  scrollToSelection();const field=$('lyric'+(lyricVerse+1));field.focus({preventScroll:true});field.select();
}
for(let verse=0;verse<2;verse++){
  const field=$('lyric'+(verse+1));field.addEventListener('focus',()=>{lyricVerse=verse;});
  field.addEventListener('keydown',event=>{
    if(editorMode==='lyric'&&(event.key==='Delete'||event.key==='Backspace'&&field.value==='')&&!event.isComposing&&event.keyCode!==229&&!imeActive&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.shiftKey){event.preventDefault();event.stopPropagation();deleteLyricBackward();return;}
    if(!$('continuousLyrics').checked||event.isComposing||event.keyCode===229||event.ctrlKey||event.metaKey||event.altKey||!['Enter','Tab'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();field.dispatchEvent(new Event('change',{bubbles:true}));moveLyric(event.shiftKey?-1:1);
  });
}
$('lyricPrevBtn').onclick=()=>moveLyric(-1);$('lyricNextBtn').onclick=()=>moveLyric(1);
$('pngBtn').onclick=()=>{
  const current=latestLayout.findIndex(p=>p.rows.some(row=>row.specs.some(s=>s.bar.id===selectedBar)));
  $('pngStatus').textContent='';
  $('pngPage').replaceChildren(...latestLayout.map((p,i)=>new Option(`第 ${i+1} 頁`,i)));$('pngPage').value=Math.max(0,current);$('pngDialog').showModal();
};
$('pngCloseBtn').onclick=()=>$('pngDialog').close();
$('downloadPngBtn').onclick=async()=>{
  const button=$('downloadPngBtn'),pageIndex=Number($('pngPage').value),scale=Number($('pngScale').value);
  button.disabled=true;$('pngCloseBtn').disabled=true;$('pngStatus').textContent='正在產生 PNG…';
  try{
    const snapshot=clone(doc),page=renderScore(snapshot,{print:true}).pages[pageIndex];
    const blob=await pageToPng(page,scale),title=(snapshot.meta.title||'未命名簡譜').replace(/[\\/:*?"<>|]/g,'_');
    downloadBlob(blob,`${title}-第${pageIndex+1}頁.png`);$('pngDialog').close();say(`已下載第 ${pageIndex+1} 頁 PNG（${PAGE.width*scale} × ${PAGE.height*scale}，白色背景）。`);
  }catch(error){$('pngStatus').textContent=`匯出失敗：${error.message}`;}
  finally{button.disabled=false;$('pngCloseBtn').disabled=false;}
};
$('pngDialog').addEventListener('cancel',event=>{if($('downloadPngBtn').disabled)event.preventDefault();});
function focusScore(){
  const target=editorMode==='chord'||editorMode==='measure'?null:[...$('pages').querySelectorAll('[data-note-id]')].find(n=>n.dataset.noteId===selectedId);
  (target||$('pages')).focus({preventScroll:true});
}
function updateEntryUI(){
  $('undoBtn').disabled=!past.length&&!entry?.count;
  $('redoBtn').disabled=!future.length||Boolean(entry?.count);
  if(entry)$('tripletState').textContent=`${entry.continuous?'持續':'單次'}輸入：${entry.count}/3 單位，完整後才寫入譜面。` ;
  $('entryStatus').textContent=entry?`${entry.continuous?'持續':'單次'}八分三連音 · ${entry.count}/3${entry.count?'（未寫入）':''}`:textMode==='chord'?'和弦輸入':textMode==='lyric'?'歌詞輸入':`一般 · ${defaults.value} 分音符${defaults.dotted?' · 附點':''} · ${['低三八度','低兩八度','低八度','中央','高八度','高兩八度','高三八度'][defaults.octave+3]}`;
  $('pendingPreview').textContent=entry?entry.units.map(u=>u.extend?'−':`${u.accidental}${u.octave>0?'˙'.repeat(u.octave):u.octave<0?'̣'.repeat(-u.octave):''}${u.degree==='x'?'×':u.degree}`).join(' '):'';
  $('continuousTripletBtn').setAttribute('aria-pressed',String(Boolean(entry?.continuous)));
  $('singleTripletBtn').classList.toggle('active',Boolean(entry&&!entry.continuous));
  $('continuousTripletBtn').classList.toggle('active',Boolean(entry?.continuous));
  $('exitEntryBtn').hidden=!entry;
  $('entryStatus').hidden=!entry;
  $('retryEntryBtn').hidden=entry?.count!==3;
  document.querySelector('.entry-toolbar').classList.toggle('pending',Boolean(entry?.count));
}
function stopEntry(){
  if(!entry)return;
  defaults.value=entry.saved.value;defaults.dotted=entry.saved.dotted;inputMode=entry.saved.inputMode;
  entry=null;render();
}
function startEntry(continuous){
  requestEntryExit(()=>{setEditorMode('melody',{focus:false});textMode=null;entry=new TripletEntry(continuous,{...defaults,inputMode});defaults.value=8;defaults.dotted=false;spanStart=null;render();focusScore();say('每三個單位合為一拍；數字新增音符，減號延長上一音一個單位。');});
}
function commitEntry(){
  if(!entry||entry.count!==3)return;
  const buffer=entry,{notes,links}=buffer.compile();
  const done=mutate(()=>{const result=insertTimedNotes(doc,currentBar().id,inputMode==='overwrite'?null:selectedId,notes,{autoBar:$('autoBars').checked,unit:8,mode:inputMode==='overwrite'?'overwrite':'insert',onset:inputMode==='overwrite'||!selectedId?timeCursor.onset:null});buffer.commitLinks(doc,links.map(l=>({...l,start:result.idMap[l.start]||l.start,end:result.idMap[l.end]||l.end})));applyMelodyResult(result);},'三連音已完整寫入一拍。');
  if(!done){updateEntryUI();return;}
  if(buffer.continuous){buffer.units=[];buffer.link=null;updateEntryUI();}else stopEntry();
  focusScore();scrollToSelection();
}
function inputTriplet(degree){
  if(entry.count===3){say('這組尚未寫入，請修正容量設定後按「重試寫入」，或 Backspace 退回。',true);return;}
  try{entry.pitch(degree,defaults);updateEntryUI();if(entry.count===3)commitEntry();}catch(error){say(error.message,true);}
}
function requestEntryExit(action=()=>{}){
  if(entry?.count){pendingAction=action;$('pendingMessage').textContent=`目前${entry.continuous?'持續':'單次'}三連音已輸入 ${entry.count}/3 個單位。`;
    if(!$('pendingDialog').open)$('pendingDialog').showModal();return;}
  stopEntry();action();
}
$('keepPendingBtn').onclick=()=>{pendingAction=null;$('pendingDialog').close();syncPanel();focusScore();};
$('discardPendingBtn').onclick=()=>{const action=pendingAction;pendingAction=null;$('pendingDialog').close();stopEntry();action?.();};
$('pendingDialog').addEventListener('cancel',event=>{event.preventDefault();$('keepPendingBtn').click();});
$('singleTripletBtn').onclick=()=>startEntry(false);
$('continuousTripletBtn').onclick=()=>startEntry(true);
$('exitEntryBtn').onclick=()=>requestEntryExit(()=>{setEditorMode('melody');spanStart=null;render();focusScore();});
$('retryEntryBtn').onclick=commitEntry;
// Resolve incomplete input before other mouse actions; no partial music is exported or edited.
document.addEventListener('click',event=>{
  if(!entry||event.target.closest('#pendingDialog'))return;
  const button=event.target.closest('button');
  if(!button||button.closest('#pitchKeys')||['percussionBtn','singleTripletBtn','continuousTripletBtn','exitEntryBtn','retryEntryBtn','helpBtn','zoomInBtn','zoomOutBtn','fitBtn','undoBtn'].includes(button.id))return;
  if(!entry.count){stopEntry();return;}
  event.preventDefault();event.stopImmediatePropagation();requestEntryExit(()=>button.click());
},true);
document.addEventListener('change',event=>{
  if(!entry||['octave','accidental','autoBars'].includes(event.target.id))return;
  const el=event.target,value=el.value,checked=el.checked;
  event.stopImmediatePropagation();requestEntryExit(()=>{el.value=value;el.checked=checked;el.dispatchEvent(new Event('change',{bubbles:true}));});
},true);
function clickPageAfterEntry(event){
  const source=event.target.closest('[data-note-id],[data-harmony-id],[data-tuplet-id],[data-bar-id]');
  const data=source?{...source.dataset}:null;
  requestEntryExit(()=>{if(!data)return;const target=[...$('pages').querySelectorAll('[data-note-id],[data-harmony-id],[data-tuplet-id],[data-bar-id]')].find(n=>Object.entries(data).every(([k,v])=>n.dataset[k]===v));target?.dispatchEvent(new MouseEvent('click',{bubbles:true,shiftKey:event.shiftKey}));});
}
function chooseDuration(value){
  defaults.value=value;defaults.dotted=false;
  const n=currentNote();if(n&&inputMode!=='insert'&&!n.tupletId)mutate(()=>{n.value=value;n.dotted=false;},'音符時值已更新。');
  syncPanel();say(`時值：${value} 分音符。`);
}
function choosePitchSetting(prop,value){
  defaults[prop]=value;
  const n=currentNote();if(!entry&&inputMode!=='insert'&&hasPitch(n))mutate(()=>{n[prop]=value;},'音高記號已更新。');
  syncPanel();
}
function moveCursor(key,extend){
  if(key==='ArrowLeft'||key==='ArrowRight'){
    const list=allNotes(doc),index=list.findIndex(x=>x.note.id===selectedId);
    let next;
    if(index>=0)next=list[Math.max(0,Math.min(list.length-1,index+(key==='ArrowRight'?1:-1)))];
    else{
      // A completed/empty measure can have a time cursor without a selected note.
      // Locate the neighboring note from that position, never from index -1.
      const bar=currentBar(),barIndex=doc.measures.indexOf(bar),left=key==='ArrowLeft';
      const cursorOnset=timeCursor.measureId===bar.id?timeCursor.onset:0,candidates=[];
      doc.measures.forEach((measure,i)=>{
        let onset=0;
        for(const note of measure.notes){
          if(left?(i<barIndex||i===barIndex&&onset<cursorOnset):(i>barIndex||i===barIndex&&onset>=cursorOnset))candidates.push({note,measure});
          onset+=ticks(note);
        }
      });
      next=left?candidates.at(-1):candidates[0];
    }
    if(next)selectNote(next.note.id,extend);
    else render();
  }else{
    const rows=latestLayout.flatMap(p=>p.rows),index=rows.findIndex(r=>r.specs.some(s=>s.bar.id===selectedBar));
    const current=rows[index],target=rows[index+(key==='ArrowDown'?1:-1)];
    if(!target)return;
    const spec=current?.specs.find(s=>s.bar.id===selectedBar),slot=spec?.slots.find(n=>n.note?.id===selectedId&&!n.sustain);
    const x=spec?PAGE.margin+(spec.x+(slot?.x||0)-PAGE.margin)*current.compression:PAGE.margin;
    const candidates=target.specs.flatMap(s=>s.slots.filter(n=>!n.anchorOnly&&!n.sustain).map(n=>({id:n.note.id,x:PAGE.margin+(s.x+n.x-PAGE.margin)*target.compression})));
    candidates.sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x));
    if(candidates[0])selectNote(candidates[0].id,extend);else{selectedBar=target.specs[0].bar.id;selectedId=null;resetRange();render();}
  }
  focusScore();scrollToSelection();
}
function endMeasure(double=false,newLine=false){
  mutate(()=>{const bar=currentBar();if(newLine)bar.breakAfter='line';else bar.barline=double?'double':'normal';
    let next=doc.measures[doc.measures.indexOf(bar)+1];if(!next){if(doc.measures.length>=200)throw new Error('小節數量已達上限。');next=newMeasure();doc.measures.push(next);}
    selectedBar=next.id;timeCursor={measureId:next.id,onset:0};selectedId=next.notes[0]?.id||null;if(!next.notes.length)inputMode='insert';selectedChord=null;resetRange();},newLine?'已新增譜行。':'已結束目前小節。');focusScore();scrollToSelection();
}
function enterTextMode(mode){setEditorMode(mode==='chord'?'chord':'lyric');}
$('chordText').addEventListener('keydown',event=>{if(editorMode==='chord'&&event.key==='Enter'&&!event.isComposing&&event.keyCode!==229&&!imeActive){event.preventDefault();event.stopPropagation();$('applyChordBtn').click();if(!$('status').classList.contains('error'))focusScore();}});
function handleScoreKey(event){
  if(event.isComposing||event.keyCode===229||imeActive||$('helpDialog').open||$('pngDialog').open||$('pendingDialog').open)return;
  const key=event.key.toLowerCase(),editing=event.target.closest('input,select,textarea,[contenteditable="true"]'),mod=event.metaKey||event.ctrlKey;
  if(event.altKey)return;
  if(mod&&event.shiftKey&&key!=='z')return;
  const scoreTarget=event.target===document.body||event.target===document.documentElement||Boolean(event.target.closest('#pages'))||Boolean(event.target.closest('#chordDock,.mode-toolbar'));
  if(mod&&key==='s'){event.preventDefault();requestEntryExit(()=>save());return;}
  if(mod&&key==='p'&&entry?.count){event.preventDefault();requestEntryExit(()=>window.print());return;}
  if(key==='escape'&&(textMode||entry||editorMode!=='melody'||!editing&&scoreTarget)){event.preventDefault();requestEntryExit(()=>{if(editing)event.target.dispatchEvent(new Event('change',{bubbles:true}));setEditorMode('melody',{focus:false});spanStart=null;resetRange();render();focusScore();say('已返回旋律模式。');});return;}
  if(editing||!scoreTarget)return;
  if(['Enter',' '].includes(event.key)&&event.target.closest('button')&&!mod)return;
  if(mod){
    if(key==='z'){event.preventDefault();if(entry?.count&&event.shiftKey){say('請先補完或取消目前三連音，再重做。',true);return;}event.shiftKey?redo():undo();return;}
    if(editorMode==='melody'&&key==='c'&&selectedEntries().length){event.preventDefault();requestEntryExit(copySelection);return;}
    if(editorMode==='melody'&&key==='v'&&clipboard){event.preventDefault();requestEntryExit(pasteSelection);return;}
    if(editorMode==='melody'&&key==='d'&&selectedEntries().length){event.preventDefault();requestEntryExit(()=>{try{const fragment=copyFragment(doc,rangeAnchor||selectedId,selectedId);mutate(()=>{const result=pasteFragment(doc,fragment,currentBar().id);selectedBar=result.measureId;selectedId=result.last;rangeAnchor=result.first;selectedChord=null;},'已複製選取內容並插入小節後。');}catch(error){say(error.message,true);}});return;}
    return;
  }
  if(event.altKey)return;
  if((event.key==='+'||event.code==='NumpadAdd'||event.code==='Equal'&&event.shiftKey)&&editorMode!=='lyric'){event.preventDefault();requestEntryExit(addEmptyBar);return;}
  if(editorMode==='chord'){handleChordKey(event);return;}
  if(editorMode==='measure'){handleMeasureKey(event);return;}
  if(editorMode==='lyric'){if(event.key==='Delete'&&!event.shiftKey){event.preventDefault();deleteLyricBackward();}else if(event.key.startsWith('Arrow')){event.preventDefault();moveCursor(event.key,event.shiftKey);}else if(key==='v'||key==='c'){event.preventDefault();setEditorMode(key==='v'?'lyric':'chord');}return;}
  const commands='qwertyuasdfghzxcbv.-[]*';
  if(event.repeat&&(/^[0-7]$/.test(key)||commands.includes(key)||['backspace','delete','enter'].includes(key))) {event.preventDefault();return;}
  if(key==='u'){event.preventDefault();startEntry(event.shiftKey);return;}
  const durations={q:1,w:2,e:4,r:8,t:16,y:32};
  if(durations[key]){event.preventDefault();requestEntryExit(()=>chooseDuration(durations[key]));return;}
  if(key==='*'||event.code==='NumpadMultiply'){event.preventDefault();if(!event.repeat)insertNote('x');return;}
  if(/^[0-7]$/.test(key)){event.preventDefault();insertNote(Number(key));return;}
  if(key==='['||key===']'){event.preventDefault();choosePitchSetting('octave',Math.max(-3,Math.min(3,defaults.octave+(key==='['?-1:1))));return;}
  if(['a','s','d'].includes(key)){event.preventDefault();choosePitchSetting('octave',{a:event.shiftKey?-2:-1,s:0,d:event.shiftKey?2:1}[key]);return;}
  if(['f','g','h'].includes(key)){event.preventDefault();const value={f:'#',g:'b',h:'n'}[key];choosePitchSetting('accidental',defaults.accidental===value?'':value);return;}
  if(key==='-'){event.preventDefault();if(entry){try{if(entry.count>=3)throw new Error('請先重試寫入或退回目前群組。');entry.extend();updateEntryUI();if(entry.count===3)commitEntry();}catch(error){say(error.message,true);}}else mutate(()=>{const result=extendNote(doc,extensionTarget(),{autoBar:$('autoBars').checked});const found=locate(doc,result.last);result.cursor=nextInsertionCursor(found.measure,noteOnset(result.last)+ticks(found.note));applyMelodyResult(result);},'已延長一個四分音符拍。');return;}
  if(key==='.'){event.preventDefault();requestEntryExit(()=>{defaults.dotted=!defaults.dotted;const n=currentNote();if(n&&inputMode!=='insert'&&!n.tupletId)mutate(()=>{n.dotted=defaults.dotted;},'附點已更新。');syncPanel();});return;}
  if(key==='z'||key==='x'){event.preventDefault();try{if(entry?.count){entry.span(key==='z'?'tie':'slur');updateEntryUI();say('請輸入下一個音符作為弧線終點。');}else startSpan(key==='z'?'tie':'slur');}catch(error){say(error.message,true);}return;}
  if(key==='backspace'||key==='delete'){event.preventDefault();if(entry?.count){entry.backspace();updateEntryUI();}else if(entry)say('目前群組尚無輸入，按 Esc 退出後可刪除譜面音符。');else deleteNote();return;}
  if(key.startsWith('arrow')){event.preventDefault();requestEntryExit(()=>moveCursor(event.key,event.shiftKey));return;}
  if(key==='b'||key==='enter'){event.preventDefault();requestEntryExit(()=>endMeasure(event.shiftKey,key==='enter'));return;}
  if(key==='c'||key==='v'){event.preventDefault();requestEntryExit(()=>enterTextMode(key==='c'?'chord':'lyric'));return;}
  if(key==='insert'){event.preventDefault();requestEntryExit(()=>{const modes=['replace','insert','overwrite'];inputMode=modes[(modes.indexOf(inputMode)+1)%3];syncPanel();$('inputMode').onchange();});}
}

function extensionTarget(){if(currentNote())return selectedId;const bar=currentBar(),last=bar.notes.filter(n=>noteOnset(n.id)+ticks(n)<=timeCursor.onset).at(-1);if(last)return last.id;if(timeCursor.onset===0)return doc.measures[doc.measures.indexOf(bar)-1]?.notes.at(-1)?.id;return null;}
function noteOnset(id){const found=locate(doc,id);return found?found.measure.notes.slice(0,found.measure.notes.indexOf(found.note)).reduce((sum,n)=>sum+ticks(n),0):0;}
function harmonyAtCursor(){return doc.harmonies.find(h=>h.measureId===timeCursor.measureId&&h.onset===timeCursor.onset);}
function nextInsertionCursor(bar,onset){const next=doc.measures[doc.measures.indexOf(bar)+1];return onset===expectedTicks(doc,bar)&&next?{measureId:next.id,onset:0}:{measureId:bar.id,onset};}
function applyMelodyResult(result){
  timeCursor=clone(result.cursor);selectedBar=timeCursor.measureId;
  const advanced=selectedBar!==result.measureId||timeCursor.onset===expectedTicks(doc,currentBar());
  selectedId=advanced?null:result.last;
  if(inputMode==='overwrite'){const found=currentBar().notes.find(n=>noteOnset(n.id)===timeCursor.onset);selectedId=found?.id||null;}
  selectedChord=null;resetRange();
}
function addEmptyBar(){
  mutate(()=>{const bar=insertEmptyMeasure(doc,currentBar().id);selectedBar=bar.id;selectedId=null;selectedChord=null;timeCursor={measureId:bar.id,onset:0};resetRange();},'已在目前小節後新增空白小節。');focusScore();scrollToSelection();
}
function setTimeCursor(cursor,{focus=true,follow=true}={}){
  timeCursor=normalizeCursor(doc,cursor);selectedBar=timeCursor.measureId;selectedId=null;selectedChord=harmonyAtCursor()?.id||null;resetRange();render();if(focus)focusScore();if(follow)scrollToSelection();
}
function applyHarmony(name,{advance=false}={}){
  const value=name.trim();let successful=false;
  const done=mutate(()=>{putHarmony(doc,timeCursor.measureId,timeCursor.onset,value);paletteRemembered.add(value);successful=true;},'和弦已套用到目前拍點。');
  if(successful&&!done){updateChordPlacement();say('目前拍點已使用此和弦。');}
  if(successful&&advance)moveChordCursor(1);else if(successful){$('chordText').value=value;updateChordPlacement();}
  return successful;
}
function deleteCursorHarmony(){
  if(!harmonyAtCursor()){say('目前拍點沒有和弦。');return;}
  mutate(()=>{doc.harmonies=doc.harmonies.filter(h=>h.measureId!==timeCursor.measureId||h.onset!==timeCursor.onset);selectedChord=null;},'已刪除目前拍點和弦，其他拍點保持原樣。');focusScore();
}
function loadChordNavigation(){
  try{const value=JSON.parse(localStorage.getItem('melo-jianpu-chord-nav-v1')||'null');if(value&&['half','beat','two','measure','custom'].includes(value.kind)){parseBeatFraction(value.fraction);chordStepState={kind:value.kind,fraction:value.fraction};}}catch{}
}
function saveChordNavigation(){try{localStorage.setItem('melo-jianpu-chord-nav-v1',JSON.stringify(chordStepState));}catch{}}
function chooseChordStep(kind){chordStepState.kind=kind;saveChordNavigation();updateModeUI();focusScore();}
function moveChordCursor(direction,{start=false}={}){
  try{const next=start?adjacentMeasure(doc,timeCursor,direction,{start:true}):moveTime(doc,timeCursor,direction,chordStepState);const unchanged=next.measureId===timeCursor.measureId&&next.onset===timeCursor.onset;setTimeCursor(next);if(unchanged)say('已到已建立小節的邊界；需要延伸時可按 + 新增小節。');}catch(error){say(error.message,true);}
}
function moveChordRow(direction){
  const rows=latestLayout.flatMap(p=>p.rows),index=rows.findIndex(row=>row.specs.some(s=>s.bar.id===timeCursor.measureId)),row=rows[index],target=rows[index+direction];
  if(!target)return;
  const column=row.specs.findIndex(s=>s.bar.id===timeCursor.measureId),bar=target.specs[Math.min(column,target.specs.length-1)].bar;
  const fromBeat=beatTicks(doc,currentBar()),toBeat=beatTicks(doc,bar),onset=timeCursor.onset*toBeat/fromBeat;
  if(!Number.isInteger(onset)){say('目標拍號無法精確保留此拍內位置，請先移到共同拍點。',true);return;}
  setTimeCursor({measureId:bar.id,onset:onset<expectedTicks(doc,bar)?onset:0});
}
function updateModeUI(){
  const labels={melody:'旋律編輯',chord:'和弦編輯',lyric:'歌詞編輯',measure:'小節編輯'};
  const help={melody:'0–7 音高 · * 打音 · Q–Y 時值 · U 三連音 · C 和弦 · V 歌詞 · + 新小節',chord:'←→ 依間隔移動 · ↑↓ 譜行 · 1 半拍／2 一拍／3 兩拍／4 小節 · Delete 刪和弦 · Esc 旋律',lyric:'Delete 刪詞並退至上一音 · Enter／Tab 下一歌詞音 · Shift 返回 · Esc 旋律；文字輸入不觸發旋律快捷鍵',measure:'←→ 小節 · ↑↓ 譜行 · + 新增 · Delete 刪小節 · Enter 換行 · Esc 旋律'};
  document.querySelector('.entry-toolbar').hidden=editorMode!=='melody';
  for(const group of document.querySelectorAll('[data-panel-mode]'))group.hidden=group.dataset.panelMode!==editorMode;
  $('notePanelTitle').textContent=editorMode==='lyric'?'歌詞編輯':'旋律編輯';
  $('tab-melody').textContent=editorMode==='lyric'?'歌詞':'旋律';
  $('modeLabel').textContent=labels[editorMode];$('modeHelp').textContent=help[editorMode];$('helpCurrentMode').textContent=`目前：${labels[editorMode]}。${help[editorMode]}`;
  for(const button of document.querySelectorAll('[data-editor-mode]'))button.setAttribute('aria-pressed',String(button.dataset.editorMode===editorMode));
  $('chordDock').hidden=editorMode!=='chord';$('measureEditor').hidden=editorMode!=='measure';
  $('scoreSettingsBtn').setAttribute('aria-pressed',String(!$('panel-details').hidden));$('chordStep').value=chordStepState.kind;$('customStepLabel').hidden=chordStepState.kind!=='custom';
  if(document.activeElement!==$('customChordStep'))$('customChordStep').value=chordStepState.fraction;
  const compound=meterAt(doc,currentBar()).beatUnit===8;
  $('chordStepHint').textContent=`${meterLabel(doc,currentBar())}：一拍＝${compound?'附點四分音符（三個八分音符）':'四分音符'}；一小節依實際小節／弱起容量。`;
}
function setEditorMode(mode,{focus=true}={}){
  if(!['melody','chord','lyric','measure'].includes(mode))return;
  if(entry){requestEntryExit(()=>setEditorMode(mode,{focus}));return;}
  const previousMode=editorMode;
  editorMode=mode;textMode=mode==='lyric'?'lyric':null;spanStart=null;
  if(mode!=='melody'&&timeCursor.onset>=expectedTicks(doc,currentBar()))timeCursor.onset=0;
  timeCursor=normalizeCursor(doc,timeCursor,{allowEnd:mode==='melody'});selectedBar=timeCursor.measureId;
  if(mode==='chord'||mode==='measure'){selectedId=null;resetRange();}
  else if(!selectedId){selectedId=currentBar().notes.find(n=>noteOnset(n.id)>=timeCursor.onset)?.id||(mode==='lyric'?currentBar().notes.at(-1)?.id:null)||null;resetRange();}
  if(mode==='melody'&&!currentBar().notes.length)inputMode='insert';
  if(mode==='lyric'&&selectedId)timeCursor={measureId:selectedBar,onset:noteOnset(selectedId)};
  changingMode=true;$(mode==='chord'||mode==='measure'?'tab-harmony':'tab-melody').click();changingMode=false;
  render();
  if(previousMode!==mode)document.querySelector('.panel-scroll').scrollTop=0;
  if(mode==='lyric'){
    $('continuousLyrics').checked=true;
    if(selectedId){if(focus){$('lyric1').focus({preventScroll:true});$('lyric1').select();}}
    else say('請先建立旋律，再選取要輸入歌詞的音符。',true);
  }else if(focus)focusScore();
  if(focus)scrollToSelection();
}
function clickTimePoint(event){
  const harmony=event.target.closest('[data-harmony-id]');
  if(harmony){const h=doc.harmonies.find(h=>h.id===harmony.dataset.harmonyId);setTimeCursor({measureId:h.measureId,onset:editorMode==='measure'?0:h.onset});return;}
  const note=event.target.closest('[data-note-id]');if(note){const found=locate(doc,note.dataset.noteId);setTimeCursor({measureId:found.measure.id,onset:editorMode==='measure'?0:noteOnset(found.note.id)});return;}
  const target=event.target.closest('[data-bar-id]');if(!target)return;
  const rows=latestLayout.flatMap(p=>p.rows),row=rows.find(r=>r.specs.some(s=>s.bar.id===target.dataset.barId)),spec=row?.specs.find(s=>s.bar.id===target.dataset.barId);
  if(!spec)return;
  const svg=target.ownerSVGElement,matrix=target.getScreenCTM();let onset=0;
  if(matrix){const point=svg.createSVGPoint();point.x=event.clientX;point.y=event.clientY;const local=point.matrixTransform(matrix.inverse());const raw=timeAtX(spec,local.x-spec.x),quantum=chordStepState.kind==='custom'?stepTicks(doc,{measureId:spec.bar.id,onset:0},chordStepState):beatTicks(doc,spec.bar)/4;onset=Math.max(0,Math.min(expectedTicks(doc,spec.bar)-1,Math.round(raw/quantum)*quantum));}
  setTimeCursor({measureId:spec.bar.id,onset:editorMode==='measure'?0:onset});
}
function handleChordKey(event){
  const key=event.key.toLowerCase();
  if(['1','2','3','4'].includes(key)){event.preventDefault();chooseChordStep({1:'half',2:'beat',3:'two',4:'measure'}[key]);return;}
  if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();moveChordCursor(event.key==='ArrowRight'?1:-1,{start:event.shiftKey});return;}
  if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();moveChordRow(event.key==='ArrowDown'?1:-1);return;}
  if(key==='backspace'||key==='delete'){event.preventDefault();deleteCursorHarmony();return;}
  if(key==='enter'){event.preventDefault();$('chordText').focus();$('chordText').select();return;}
  if(key==='v'){event.preventDefault();setEditorMode('lyric');}
}
function handleMeasureKey(event){
  if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();setTimeCursor(adjacentMeasure(doc,timeCursor,event.key==='ArrowRight'?1:-1,{start:true}));return;}
  if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();moveChordRow(event.key==='ArrowDown'?1:-1);return;}
  if(['Backspace','Delete'].includes(event.key)){event.preventDefault();$('deleteBarBtn').click();return;}
  if(event.key==='Enter'){event.preventDefault();endMeasure(false,true);return;}
  if(event.key.toLowerCase()==='c'){event.preventDefault();setEditorMode('chord');return;}
  if(event.key.toLowerCase()==='v'){event.preventDefault();setEditorMode('lyric');}
}
for(const button of document.querySelectorAll('[data-editor-mode]'))button.onclick=()=>requestEntryExit(()=>setEditorMode(button.dataset.editorMode));
$('tab-harmony').addEventListener('click',()=>{if(!changingMode)setEditorMode(editorMode==='measure'?'measure':'chord',{focus:false});});
$('scoreSettingsBtn').onclick=()=>{$('tab-details').click();updateModeUI();};
$('tab-melody').addEventListener('click',()=>{if(!changingMode)setEditorMode(editorMode==='lyric'?'lyric':'melody',{focus:false});});
$('chordStep').onchange=()=>chooseChordStep($('chordStep').value);
$('customChordStep').onchange=()=>{try{parseBeatFraction($('customChordStep').value);const candidate={kind:'custom',fraction:$('customChordStep').value};stepTicks(doc,timeCursor,candidate);chordStepState=candidate;saveChordNavigation();updateModeUI();focusScore();say('自訂移動間隔已更新。');}catch(error){say(error.message,true);}};
$('customChordStep').onkeydown=event=>{if(event.key==='Enter'&&!event.isComposing&&event.keyCode!==229&&!imeActive){event.preventDefault();event.stopPropagation();$('customChordStep').dispatchEvent(new Event('change',{bubbles:true}));}};
$('chordAutoAdvance').onchange=()=>focusScore();
const toolObserver=new ResizeObserver(entries=>{$('stage').style.setProperty('--tools-height',`${entries[0].contentRect.height+12}px`);});toolObserver.observe(document.querySelector('.editing-tools'));

window.addEventListener('compositionstart',()=>{imeActive=true;});
window.addEventListener('compositionend',()=>{imeActive=false;});
window.addEventListener('keydown',handleScoreKey);
window.addEventListener('beforeunload',event=>{if(dirty||entry?.count){event.preventDefault();event.returnValue='';}});
try{
  const saved=localStorage.getItem(DRAFT);
  if(saved){const parsed=JSON.parse(saved),restored=validateScore(parsed.score);if(confirm('找到此瀏覽器上次的簡譜草稿，要繼續編輯嗎？')){if(parsed.score.version<VERSION){const backupKey=DRAFT+(parsed.score.version===1?'-legacy-backup':`-v${parsed.score.version}-backup`);if(!localStorage.getItem(backupKey))try{localStorage.setItem(backupKey,saved);}catch{}}doc=restored;selectedBar=doc.measures[0].id;selectedId=doc.measures[0].notes[0]?.id||null;resetRange();say('已恢復上次草稿。');}}
}catch{$('saveStatus').textContent='無法讀取草稿，可手動開啟專案';}
loadChordNavigation();preserveSelection();render();fit();
setupWorkspace(()=>{if(autoFit)fit();});
