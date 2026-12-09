// Melo numbered notation: musical time and stable identities are independent of layout.
export const FORMAT = 'melo-jianpu';
export const VERSION = 4;
export const PPQ = 48;
export const MAJOR_KEYS = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
export const MINOR_KEYS = ['Cm','C#m','Dm','Ebm','Em','Fm','F#m','Gm','G#m','Am','Bbm','Bm'];
export const keySignatureLabel = key => key.endsWith('m') ? `6 = ${key.slice(0,-1)}（${key.slice(0,-1)} 小調）` : `1 = ${key}`;
const values = [1, 2, 4, 8, 16, 32];
export const clone = value => JSON.parse(JSON.stringify(value));
export const uid = () => globalThis.crypto?.randomUUID?.() || `m${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
export const writtenTicks = n => PPQ * 4 / n.value * (n.dotted ? 1.5 : 1);
export const ticks = n => n.tupletId ? writtenTicks(n) / 3 * 2 : writtenTicks(n);
export const hasPitch = n => Number.isInteger(n?.degree)&&n.degree>0;
export const validMeter = m => Boolean(m&&((m.beatUnit===4&&[2,3,4].includes(m.beats))||(m.beatUnit===8&&[6,9,12].includes(m.beats))));
export function meterAt(doc,bar) {
  if(!bar)return {beats:doc.meta.beats,beatUnit:doc.meta.beatUnit};
  const index=typeof bar==='string'?doc.measures.findIndex(b=>b.id===bar):doc.measures.indexOf(bar);
  let meter=doc.meta;
  for(let i=0;i<=index;i++)if(doc.measures[i].meter)meter=doc.measures[i].meter;
  return {beats:meter.beats,beatUnit:meter.beatUnit};
}
export const beatTicks = (doc,bar) => meterAt(doc,bar).beatUnit===8 ? PPQ*3/2 : PPQ;
export const beatCount = (doc,bar) => {const m=meterAt(doc,bar);return m.beatUnit===8?m.beats/3:m.beats;};
export const meterLabel = (doc,bar) => {const m=meterAt(doc,bar);return `${m.beats}/${m.beatUnit}`;};
export const capacity = (doc,bar) => {const m=meterAt(doc,bar);return m.beats*4/m.beatUnit*PPQ;};
export const expectedTicks = (doc,bar) => bar.pickupTicks??capacity(doc,bar);
export const total = bar => bar.notes.reduce((s,n)=>s+ticks(n),0);
export const newMeasure = () => ({id:uid(),notes:[],leftBarline:'normal',barline:'normal',breakAfter:'',section:'',meter:null,pickupTicks:null});
export function newNote(degree = 1, options = {}) {
  const note={ id: uid(), degree, octave: 0, accidental: '', value: 4, dotted: false,
    tupletId: null, lyrics: ['', ''], extends: [false, false], breakBeam: false, ...options };
  if(note.degree==='x'){note.octave=0;note.accidental='';}
  return note;
}
export function newScore() {
  return { format: FORMAT, version: VERSION,
    meta: { title: '未命名簡譜', subtitle: '', composer: '', lyricist: '', key: 'C', beats: 4, beatUnit: 4, tempo: 80 },
    settings: { barsPerLine: 4, noteSize: 28, lineGap: 0, lyricSize: 18 },
    measures: [newMeasure()], harmonies: [], spans: [], tuplets: [], endings: [], chordLibrary: [] };
}
export function demoScore() {
  const doc = newScore();
  doc.meta = { ...doc.meta, title: '微光練習曲', subtitle: 'MELO. 原創示範・旋律與文字皆為編輯器測試素材', composer: 'MELO.', lyricist: 'MELO.' };
  const phrases = [
    [[1,4],[2,8],[3,8],[5,4],[3,4]], [[2,4],[1,4],[6,4,-1],[5,4,-1]],
    [[1,8],[2,8],[3,4],[5,4],[6,4]], [[5,2],[3,4],[0,4]],
    [[6,4],[5,8],[3,8],[2,4],[3,4]], [[5,4],[6,4],[1,2,1]],
    [[3,16],[2,16],[1,8],[2,4],[5,4],[3,4]], [[1,1]]
  ];
  const words = ['迎著微光走','風輕輕吹','把心唱成歌','慢聽','每個小節裡','都有光','讓心跟著旋律','飛'];
  doc.measures = phrases.map((p, i) => {
    const bar = newMeasure();
    bar.notes = p.map(([degree,value,octave], j) => newNote(degree,{value,octave:octave || 0,lyrics:[degree ? (Array.from(words[i])[j] || '') : '', '']}));
    if (i === 0) bar.section = 'A';
    if (i === 4) bar.section = 'B';
    if (i === 3) bar.breakAfter = 'line';
    if (i === 7) bar.barline = 'final';
    return bar;
  });
  ['C','Am','F','G','Am','F','G7','C'].forEach((text,i) => doc.harmonies.push({id:uid(),measureId:doc.measures[i].id,onset:0,text}));
  doc.spans.push({ id:uid(), type:'slur', start:doc.measures[0].notes[1].id, end:doc.measures[0].notes[2].id });
  return doc;
}
export const allNotes = doc => doc.measures.flatMap(m => m.notes.map(n => ({ note:n, measure:m })));
export const locate = (doc,id) => allNotes(doc).find(x => x.note.id === id);
export function removeDangling(doc) {
  const notes = new Set(allNotes(doc).filter(x=>x.note.degree!==0).map(x=>x.note.id));
  const measures = new Set(doc.measures.map(x=>x.id));
  const allIds = new Set(allNotes(doc).map(x=>x.note.id));
  doc.tuplets = doc.tuplets.filter(g=>g.noteIds.some(id=>allIds.has(id)));
  doc.spans = doc.spans.filter(s=>notes.has(s.start)&&notes.has(s.end));
  doc.harmonies = doc.harmonies.filter(h=>measures.has(h.measureId));
  // Deleting an ending's endpoint removes its bracket, never any music.
  if(doc.endings)doc.endings=doc.endings.filter(e=>measures.has(e.startMeasureId)&&measures.has(e.endMeasureId));
}
export function addSpan(doc,type,start,end) {
  const notes=allNotes(doc), a=notes.findIndex(x=>x.note.id===start), b=notes.findIndex(x=>x.note.id===end);
  if(a<0||b<=a) throw new Error('請選擇後方的音符作為終點。');
  const first=notes[a].note,last=notes[b].note;
  if(!first.degree||!last.degree) throw new Error('弧線兩端需為有音高的音符。');
  if(type==='tie' && (!hasPitch(first)||!hasPitch(last)||b!==a+1 || first.degree!==last.degree || first.octave!==last.octave || first.accidental!==last.accidental))
    throw new Error('延音線需連接相鄰、音高與升降記號相同的兩個音。');
  if(doc.spans.some(s=>s.type===type&&s.start===start&&s.end===end)) return;
  if(doc.spans.length>=1000)throw new Error('弧線數量已達 1000 個上限。');
  doc.spans.push({id:uid(),type,start,end});
}
export function reconcileTies(doc) {
  const notes=allNotes(doc).map(x=>x.note);
  doc.spans=doc.spans.filter(s=>{
    if(s.type!=='tie') return true;
    const i=notes.findIndex(n=>n.id===s.start),a=notes[i],b=notes[i+1];
    return hasPitch(a)&&hasPitch(b)&&b.id===s.end&&a.degree===b.degree&&a.octave===b.octave&&a.accidental===b.accidental;
  });
}
const short = (x,max=200) => typeof x==='string'&&x.length<=max;
const integer = (x,a,b) => Number.isInteger(x)&&x>=a&&x<=b;
export function validateScore(data) {
  const fail = message => { throw new Error(message); };
  if(!data||data.format!==FORMAT) fail('這不是迷錄簡譜專案，請開啟 .melojianpu 檔案。');
  if(data.version===1) {
    data=clone(data);
    if(!Array.isArray(data.harmonies)||data.harmonies.some(h=>!Number.isInteger(h.onset)||h.onset%2!==0))fail('舊版和弦拍位無效。');
    if(!data.meta||!Array.isArray(data.measures))fail('舊版專案資料無效。');
    data.version=VERSION; data.meta.beatUnit=4; data.tuplets=[];
    for(const bar of data.measures){if(!Array.isArray(bar.notes))fail('舊版音符資料無效。');for(const note of bar.notes)note.tupletId=null;}
    for(const h of data.harmonies)h.onset*=3;
  }
  if(data.version===2){data=clone(data);data.version=VERSION;}
  if(data.version===3){data=clone(data);data.version=VERSION;}
  if(data.version!==VERSION) fail('此專案版本尚未支援，原有內容未被更動。');
  const {meta:m,settings:s,measures,harmonies,spans,tuplets}=data;
  const endings=data.endings===undefined?[]:data.endings;
  const chordLibrary=data.chordLibrary===undefined?[]:data.chordLibrary;
  if(!Array.isArray(chordLibrary)||chordLibrary.length>128||chordLibrary.some(c=>!short(c,32)||!c.trim()||c!==c.trim()))fail('預備和弦清單無效，請使用最多 128 個、各不超過 32 字的名稱。');
  if(!m||!['title','subtitle','composer','lyricist'].every(k=>short(m[k]))||!(MAJOR_KEYS.includes(m.key)||MINOR_KEYS.includes(m.key))||!validMeter(m)||!integer(m.tempo,30,240)) fail('曲目資訊無效。');
  if(!s||!integer(s.barsPerLine,1,6)||!integer(s.noteSize,14,36)||!integer(s.lineGap,-4,48)||!integer(s.lyricSize,14,24)) fail('版面設定無效。');
  if(!Array.isArray(measures)||!measures.length||measures.length>200) fail('專案需有 1～200 小節。');
  const ids=new Set();
  const checkId=id=>{if(!short(id,100)||!id||ids.has(id)) fail('專案元素識別碼無效或重複。');ids.add(id);};
  for(const bar of measures){
    checkId(bar.id);
    if(bar.leftBarline!==undefined&&!['normal','double','final','repeat-start','repeat-end'].includes(bar.leftBarline))fail('左側小節線無效。');
    if(!Array.isArray(bar.notes)||bar.notes.length>64||!['normal','double','final','repeat-start','repeat-end'].includes(bar.barline)||!['','line','page'].includes(bar.breakAfter)||!short(bar.section,40)) fail('小節資料無效。');
    if(bar.meter!=null&&!validMeter(bar.meter))fail('小節拍號無效。');
    if(bar.pickupTicks!=null&&(!integer(bar.pickupTicks,1,capacity(data,bar))||bar.pickupTicks>=capacity(data,bar)))fail('弱起時值需小於完整小節，並使用整數 tick。');
    for(const n of bar.notes){
      checkId(n.id);
      if(!(n.tupletId===null||(short(n.tupletId,100)&&n.tupletId.length>0))||!(integer(n.degree,0,7)||n.degree==='x')||!integer(n.octave,-3,3)||!['','#','b','n'].includes(n.accidental)||!values.includes(n.value)||typeof n.dotted!=='boolean'||typeof n.breakBeam!=='boolean'||!Array.isArray(n.lyrics)||n.lyrics.length!==2||!n.lyrics.every(x=>short(x,40))||!Array.isArray(n.extends)||n.extends.length!==2||!n.extends.every(x=>typeof x==='boolean')) fail('音符資料無效。');
      if(n.degree==='x'&&(n.octave!==0||n.accidental!==''))fail('打音不能帶八度或升降記號。');
    }
  }
  if(!Array.isArray(harmonies)||harmonies.length>1000||!Array.isArray(spans)||spans.length>1000||!Array.isArray(tuplets)||tuplets.length>1000) fail('和弦或弧線資料過多。');
  const bars=new Set(measures.map(b=>b.id)), notes=allNotes(data).map(x=>x.note), noteIds=new Set(notes.map(n=>n.id));
  for(const h of harmonies){ checkId(h.id);if(!bars.has(h.measureId)||!Number.isInteger(h.onset)||h.onset<0||h.onset>=expectedTicks(data,measures.find(b=>b.id===h.measureId))||!short(h.text,32)||!h.text.trim()) fail('和弦拍位或文字無效。'); }
  for(const span of spans){
    checkId(span.id);
    const a=notes.findIndex(n=>n.id===span.start), b=notes.findIndex(n=>n.id===span.end);
    if(!['slur','tie'].includes(span.type)||!noteIds.has(span.start)||!noteIds.has(span.end)||b<=a||!notes[a].degree||!notes[b].degree) fail('弧線端點無效。');
    if(span.type==='tie'&&(!hasPitch(notes[a])||!hasPitch(notes[b])||b!==a+1||notes[a].degree!==notes[b].degree||notes[a].octave!==notes[b].octave||notes[a].accidental!==notes[b].accidental)) fail('延音線的兩端音高必須相同且相鄰。');
  }
  if(!Array.isArray(endings)||endings.length>200)fail('反覆結尾資料無效。');
  const endingBars=new Set();
  for(const ending of endings){
    checkId(ending.id);
    const start=measures.findIndex(b=>b.id===ending.startMeasureId),end=measures.findIndex(b=>b.id===ending.endMeasureId);
    if(![1,2].includes(ending.number)||start<0||end<start)fail('反覆結尾的編號或小節範圍無效。');
    for(let i=start;i<=end;i++){if(endingBars.has(i))fail('一房／二房範圍不可重疊。');endingBars.add(i);}
  }
  const grouped=new Set();
  for(const group of tuplets){
    checkId(group.id);
    if((group.actual??3)!==3||(group.normal??2)!==2||![4,8,16].includes(group.unit)||!Array.isArray(group.noteIds)||![1,2,3].includes(group.noteIds.length))fail('三連音群組格式無效。');
    const bar=measures.find(b=>b.notes.some(n=>n.id===group.noteIds[0]));
    if(!bar)fail('三連音端點不存在。');
    const start=bar.notes.findIndex(n=>n.id===group.noteIds[0]);
    const members=bar.notes.slice(start,start+group.noteIds.length);
    if(members.length!==group.noteIds.length||members.some((n,i)=>n.id!==group.noteIds[i]||n.tupletId!==group.id||grouped.has(n.id)))fail('三連音需為同一小節內完整且連續的音符。');
    const unitTicks=PPQ*4/group.unit;
    if(members.reduce((sum,n)=>sum+writtenTicks(n),0)!==unitTicks*3||members.some(n=>![group.unit,group.unit/2].includes(n.value)||n.dotted!==(members.length===1))||(members.length===3&&members.some(n=>n.value!==group.unit)))fail('三連音時值無效；請使用三等分或長短／短長組合。');
    members.forEach(n=>grouped.add(n.id));
  }
  if(notes.some(n=>Boolean(n.tupletId)!==grouped.has(n.id)))fail('音符缺少完整的三連音群組。');
  // Reconstruct only public schema fields; never merge imported objects into application objects.
  return {format:FORMAT,version:VERSION,chordLibrary:[...new Set(chordLibrary)],meta:Object.fromEntries(['title','subtitle','composer','lyricist','key','beats','beatUnit','tempo'].map(k=>[k,m[k]])),settings:Object.fromEntries(['barsPerLine','noteSize','lineGap','lyricSize'].map(k=>[k,s[k]])),
    measures:measures.map(b=>({id:b.id,leftBarline:b.leftBarline??'normal',barline:b.barline,breakAfter:b.breakAfter,section:b.section,meter:b.meter?{beats:b.meter.beats,beatUnit:b.meter.beatUnit}:null,pickupTicks:b.pickupTicks??null,notes:b.notes.map(n=>Object.fromEntries(['id','degree','octave','accidental','value','dotted','tupletId','lyrics','extends','breakBeam'].map(k=>[k,clone(n[k])])))})),
    harmonies:harmonies.map(h=>({id:h.id,measureId:h.measureId,onset:h.onset,text:h.text})),spans:spans.map(s=>({id:s.id,type:s.type,start:s.start,end:s.end})),tuplets:tuplets.map(g=>({id:g.id,unit:g.unit,actual:3,normal:2,noteIds:[...g.noteIds]})),endings:endings.map(e=>({id:e.id,number:e.number,startMeasureId:e.startMeasureId,endMeasureId:e.endMeasureId}))};
}
export function setEnding(doc,number,from,to,id=null){
  if(![1,2].includes(number)||!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<from||to>=doc.measures.length)throw new Error('請選擇一房／二房及有效的起訖小節。');
  if(id&&!(doc.endings||[]).some(e=>e.id===id))throw new Error('找不到要修改的反覆結尾。');
  const remaining=(doc.endings||[]).filter(e=>e.id!==id);
  if(remaining.length>=200)throw new Error('反覆結尾數量已達上限。');
  if(remaining.some(e=>from<=doc.measures.findIndex(b=>b.id===e.endMeasureId)&&to>=doc.measures.findIndex(b=>b.id===e.startMeasureId)))throw new Error('一房／二房範圍不可重疊，請先修改或移除既有房子。');
  const ending={id:id||uid(),number,startMeasureId:doc.measures[from].id,endMeasureId:doc.measures[to].id};
  doc.endings=[...remaining,ending];return ending;
}
export function lyricTokens(text) {
  const out=[];
  const chunks=text.trim().match(/[A-Za-z0-9]+(?:['’][A-Za-z]+)?|[^\s]/gu)||[];
  for(const chunk of chunks){
    if(/^[，。！？、；：,.!?;:」』）》]$/u.test(chunk)&&out.length) out[out.length-1]+=chunk;
    else out.push(chunk);
  }
  return out;
}

/** A selection is an inclusive range of stable note IDs, in score order. */
export function noteRange(doc, anchor, focus) {
  const entries = allNotes(doc), a = entries.findIndex(x => x.note.id === anchor), b = entries.findIndex(x => x.note.id === focus);
  if (a < 0 || b < 0) return [];
  return entries.slice(Math.min(a, b), Math.max(a, b) + 1);
}
function copyEndings(doc,bars){
  const intersects=e=>{const start=doc.measures.findIndex(b=>b.id===e.startMeasureId),end=doc.measures.findIndex(b=>b.id===e.endMeasureId);return doc.measures.slice(start,end+1).some(b=>bars.has(b.id));};
  const complete=e=>{const start=doc.measures.findIndex(b=>b.id===e.startMeasureId),end=doc.measures.findIndex(b=>b.id===e.endMeasureId);return doc.measures.slice(start,end+1).every(b=>bars.has(b.id));};
  return {endings:(doc.endings||[]).filter(complete).map(clone),omittedEndings:(doc.endings||[]).filter(e=>intersects(e)&&!complete(e)).length};
}

/** Internal clipboard: preserve measure boundaries; only copy fully contained spans. */
export function copyFragment(doc, anchor, focus) {
  const entries = noteRange(doc, anchor, focus);
  if (!entries.length) throw new Error('請先選取要複製的音符。');
  const ids = new Set(entries.map(x => x.note.id)), measures = [], harmonies = [];
  assertCompleteTuplets(doc,ids);
  const from = doc.measures.indexOf(entries[0].measure), to = doc.measures.indexOf(entries.at(-1).measure);
  for (const bar of doc.measures.slice(from, to + 1)) {
    const first = bar.notes.findIndex(n => ids.has(n.id));
    if (first < 0) {
      measures.push(clone(bar)); harmonies.push(...doc.harmonies.filter(h => h.measureId === bar.id).map(clone)); continue;
    }
    const last = bar.notes.findLastIndex(n => ids.has(n.id));
    const onset = bar.notes.slice(0, first).reduce((sum, n) => sum + ticks(n), 0);
    const end = onset + bar.notes.slice(first, last + 1).reduce((sum, n) => sum + ticks(n), 0);
    measures.push({ ...clone(bar), notes: clone(bar.notes.slice(first, last + 1)), section: first === 0 ? bar.section : '',leftBarline:first===0?(bar.leftBarline??'normal'):'normal',
      barline: last === bar.notes.length - 1 ? bar.barline : 'normal', breakAfter: last === bar.notes.length - 1 ? bar.breakAfter : '' });
    harmonies.push(...doc.harmonies.filter(h => h.measureId === bar.id && h.onset >= onset && h.onset < end).map(h => ({ ...clone(h), onset: h.onset - onset })));
  }
  const spans = doc.spans.filter(s => ids.has(s.start) && ids.has(s.end)).map(clone);
  const omittedSpans = doc.spans.filter(s => ids.has(s.start) !== ids.has(s.end)).length;
  const completeBars=new Set(doc.measures.slice(from,to+1).filter(b=>b.notes.every(n=>ids.has(n.id))).map(b=>b.id));
  const endingCopy=copyEndings(doc,completeBars);
  endingCopy.omittedEndings=(doc.endings||[]).filter(e=>{const a=doc.measures.findIndex(b=>b.id===e.startMeasureId),b=doc.measures.findIndex(b=>b.id===e.endMeasureId);return a<=to&&b>=from&&!endingCopy.endings.some(c=>c.id===e.id);}).length;
  return { beats: meterAt(doc,entries[0].measure).beats, beatUnit: meterAt(doc,entries[0].measure).beatUnit, measures:measures.map(b=>({...b,meter:clone(meterAt(doc,b.id))})), harmonies, spans, tuplets:doc.tuplets.filter(g=>g.noteIds.every(id=>ids.has(id))).map(clone), noteCount: entries.length, omittedSpans,...endingCopy };
}

/** Whole-measure clipboard also supports chord-only and empty measures. */
export function copyMeasures(doc, from, to) {
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<from||to>=doc.measures.length)throw new Error('請輸入有效的小節起訖範圍。');
  const measures=clone(doc.measures.slice(from,to+1)),bars=new Set(measures.map(b=>b.id)),ids=new Set(measures.flatMap(b=>b.notes.map(n=>n.id)));
  assertCompleteTuplets(doc,ids);
  return {beats:meterAt(doc,doc.measures[from]).beats,beatUnit:meterAt(doc,doc.measures[from]).beatUnit,measures:measures.map(b=>({...b,meter:clone(meterAt(doc,b.id))})),harmonies:doc.harmonies.filter(h=>bars.has(h.measureId)).map(clone),spans:doc.spans.filter(s=>ids.has(s.start)&&ids.has(s.end)).map(clone),tuplets:doc.tuplets.filter(g=>g.noteIds.every(id=>ids.has(id))).map(clone),omittedSpans:doc.spans.filter(s=>ids.has(s.start)!==ids.has(s.end)).length,...copyEndings(doc,bars)};
}

/** Replace harmonies only; all target notes and measure properties stay intact. */
export function pasteMeasureChords(doc, fragment, start) {
  if(!fragment?.measures?.length)throw new Error('請先複製小節範圍。');
  if(!Number.isInteger(start)||start<0||start+fragment.measures.length>doc.measures.length)throw new Error('目標小節不足，請先新增小節或調整貼上起點。');
  const targets=doc.measures.slice(start,start+fragment.measures.length),map=new Map(fragment.measures.map((b,i)=>[b.id,targets[i].id])),ids=new Set(targets.map(b=>b.id));
  fragment.measures.forEach((b,i)=>{
    const source=b.meter||{beats:fragment.beats,beatUnit:fragment.beatUnit};
    if(meterLabel({meta:source})!==meterLabel(doc,targets[i]))throw new Error('複製內容與目標小節拍號不同，無法僅貼和弦。');
  });
  if(fragment.harmonies.some(h=>h.onset>=expectedTicks(doc,targets[fragment.measures.findIndex(b=>b.id===h.measureId)])))throw new Error('和弦超過目標弱起小節範圍。');
  const retained=doc.harmonies.filter(h=>!ids.has(h.measureId));
  if(retained.length+fragment.harmonies.length>1000)throw new Error('貼上後和弦超過 1000 個上限。');
  doc.harmonies=[...retained,...fragment.harmonies.map(h=>({...clone(h),id:uid(),measureId:map.get(h.measureId)}))];
}

/** Paste as new measures after the chosen measure, without replacing existing music. */
export function pasteFragment(doc, fragment, afterMeasureId) {
  if (!fragment?.measures?.length) throw new Error('請先複製片段。');
  if (doc.measures.length + fragment.measures.length > 200 || doc.harmonies.length + fragment.harmonies.length > 1000 || doc.spans.length + fragment.spans.length > 1000 || doc.tuplets.length + fragment.tuplets.length > 1000)
    throw new Error('貼上後會超過專案容量上限，內容未被更動。');
  const index = doc.measures.findIndex(b => b.id === afterMeasureId);
  if (index < 0) throw new Error('找不到貼上位置。');
  const following=doc.measures[index+1],followingMeter=following?clone(meterAt(doc,following)):null;
  const map = new Map();
  fragment.tuplets.forEach(g=>map.set(g.id,uid()));
  const measures = fragment.measures.map(original => {
    const bar = clone(original);bar.meter=clone(original.meter||{beats:fragment.beats,beatUnit:fragment.beatUnit}); map.set(bar.id, uid()); bar.id = map.get(bar.id);
    bar.notes.forEach(n => { const old = n.id; n.id = uid(); map.set(old, n.id); if(n.tupletId)n.tupletId=map.get(n.tupletId); });
    return bar;
  });
  const harmonies = fragment.harmonies.map(h => ({ ...clone(h), id: uid(), measureId: map.get(h.measureId) }));
  const spans = fragment.spans.map(s => ({ ...clone(s), id: uid(), start: map.get(s.start), end: map.get(s.end) }));
  const endings=(fragment.endings||[]).map(e=>({id:uid(),number:e.number,startMeasureId:map.get(e.startMeasureId),endMeasureId:map.get(e.endMeasureId)}));
  const ordered=[...doc.measures.slice(0,index+1),...measures,...doc.measures.slice(index+1)],occupied=new Set();
  if((doc.endings||[]).length+endings.length>200)throw new Error('貼上後反覆結尾超過上限。');
  for(const e of [...(doc.endings||[]),...endings]){
    const from=ordered.findIndex(b=>b.id===e.startMeasureId),to=ordered.findIndex(b=>b.id===e.endMeasureId);
    if(from<0||to<from)throw new Error('貼上片段的反覆結尾範圍無效。');
    for(let i=from;i<=to;i++){if(occupied.has(i))throw new Error('貼上會造成反覆結尾重疊，請選擇房子範圍外的位置。');occupied.add(i);}
  }
  if(following&&!following.meter)following.meter=followingMeter;
  doc.measures.splice(index + 1, 0, ...measures); doc.harmonies.push(...harmonies); doc.spans.push(...spans);
  doc.tuplets.push(...fragment.tuplets.map(g=>({id:map.get(g.id),unit:g.unit,actual:3,normal:2,noteIds:g.noteIds.map(id=>map.get(id))})));
  doc.endings=[...(doc.endings||[]),...endings];
  return { first: measures[0].notes[0]?.id||null, last: measures.at(-1).notes.at(-1)?.id||null, measureId: measures.at(-1).id };
}

export function assertCompleteTuplets(doc, ids) {
  for(const group of doc.tuplets){
    const count=group.noteIds.filter(id=>ids.has(id)).length;
    if(count&&count!==group.noteIds.length)throw new Error('請選取完整三連音群組；不能只複製或刪除其中一部分。');
  }
}
export function guardTupletInsertion(bar,index) {
  if(index>0&&index<bar.notes.length&&bar.notes[index-1].tupletId&&bar.notes[index-1].tupletId===bar.notes[index].tupletId)
    throw new Error('不能插入三連音群組中間；請選群組最後一音，或先解除三連音。');
}
export function makeTuplet(doc,anchor,focus,unit=8) {
  const entries=noteRange(doc,anchor,focus);
  if(![1,2,3].includes(entries.length)||!entries.every(x=>x.measure.id===entries[0].measure.id))throw new Error('請選同一小節內的三個等值音，或長短／短長兩音。');
  const members=entries.map(x=>x.note);
  if(![4,8,16].includes(unit)||members.some(n=>n.tupletId||n.dotted!==(members.length===1))||members.reduce((sum,n)=>sum+writtenTicks(n),0)!==3*PPQ*4/unit||members.some(n=>![unit,unit/2].includes(n.value))||(members.length===3&&members.some(n=>n.value!==unit)))
    throw new Error('所選時值不符合三連音。八分三連音需三個八分音符，或四分＋八分；四分三連音同理。');
  if(doc.tuplets.length>=1000)throw new Error('三連音群組已達容量上限。');
  const group={id:uid(),unit,actual:3,normal:2,noteIds:members.map(n=>n.id)};
  members.forEach(n=>n.tupletId=group.id);doc.tuplets.push(group);return group;
}
export function dissolveTuplet(doc,noteId) {
  const id=locate(doc,noteId)?.note.tupletId;
  if(!id)throw new Error('目前音符不屬於三連音群組。');
  allNotes(doc).forEach(({note})=>{if(note.tupletId===id)note.tupletId=null;});doc.tuplets=doc.tuplets.filter(g=>g.id!==id);
}
export function deleteSelection(doc,anchor,focus) {
  const entries=noteRange(doc,anchor,focus),ids=new Set(entries.map(x=>x.note.id));
  assertCompleteTuplets(doc,ids);
  for(const bar of doc.measures)bar.notes=bar.notes.filter(n=>!ids.has(n.id));
  removeDangling(doc);reconcileTies(doc);
}
export const RHYTHMS={
  triplet8:{name:'八分三連音 · 一拍三等分',values:[8,8,8],unit:8},
  triplet4:{name:'四分三連音 · 兩拍三等分',values:[4,4,4],unit:4},
  swingLong:{name:'三連音長短 · 2:1',values:[4,8],unit:8},
  swingShort:{name:'三連音短長 · 1:2',values:[8,4],unit:8},
  dotted:{name:'附點八分＋十六分',values:[8,16],dots:[true,false]},
  syncopated:{name:'切分 · 八分＋四分＋八分',values:[8,4,8]},
  eighthPair:{name:'一般八分音符兩個',values:[8,8]},
  compoundThree:{name:'複合拍一大拍 · 三個八分',values:[8,8,8],compound:true},
  compoundLong:{name:'複合拍一大拍 · 四分＋八分',values:[4,8],compound:true},
  compoundShort:{name:'複合拍一大拍 · 八分＋四分',values:[8,4],compound:true}
};
export function insertRhythm(doc,barId,afterId,key,degree=1,options={}) {
  const pattern=RHYTHMS[key];if(!pattern)throw new Error('找不到節奏型。');
  let bar=doc.measures.find(b=>b.id===barId);if(!bar)throw new Error('請先選取小節。');
  if(pattern.compound&&meterAt(doc,bar).beatUnit!==8)throw new Error('這個節奏型適用 6/8、9/8、12/8，請先切換拍號。');
  const notes=pattern.values.map((value,i)=>newNote(degree,{octave:options.octave||0,accidental:degree?options.accidental||'':'',value,dotted:Boolean(pattern.dots?.[i])}));
  if(pattern.unit&&doc.tuplets.length>=1000)throw new Error('三連音群組已達上限。');
  return insertTimedNotes(doc,bar.id,afterId,notes,{unit:pattern.unit||null,autoBar:options.autoBar!==false,mode:options.mode||'insert',onset:options.onset??null});
}

export function rhythmDemo(compound=false) {
  const doc=newScore();doc.meta={...doc.meta,title:compound?'三拍一組的微風':'Slow Rock 三連音練習',subtitle:'MELO. 自製節奏示範，非參考歌曲',tempo:72,beats:compound?12:4,beatUnit:compound?8:4};doc.measures=[];
  const patterns=compound?['compoundThree','compoundLong','compoundShort','compoundThree']:['triplet8','dotted','swingLong','eighthPair'];
  for(let i=0;i<8;i++){
    const bar=newMeasure();if(i===0)bar.section=compound?'12/8 · 每大拍三分':'4/4 · 一般節奏與三連音混合';doc.measures.push(bar);
    let after=null;
    const list=!compound&&i%2?['triplet4','swingShort','dotted']:patterns;
    for(const key of list){const r=insertRhythm(doc,bar.id,after,key);after=r.last;}
    bar.notes.forEach((n,j)=>{n.degree=[1,2,3,5,6,5,3,2][(i+j)%8];n.lyrics[0]=Array.from('讓微風帶著旋律慢慢往前走')[j%13]||'唱';});
    doc.harmonies.push({id:uid(),measureId:bar.id,onset:0,text:['C','Am','F','G'][i%4]});
  }
  doc.measures.at(-1).barline='final';return doc;
}

/** Prepared names are optional v2 metadata; used chords are always derived from the score. */
export function chordNames(doc) {
  return [...new Set([...(doc.chordLibrary||[]),...doc.harmonies.map(h=>h.text.trim())])];
}
export function parseChordLibrary(value) {
  const names=[...new Set(value.split(/[\s,，、;；|｜]+/u).filter(Boolean))];
  if(names.length>128||names.some(c=>c.length>32))throw new Error('預備清單最多 128 個和弦，每個名稱最多 32 字。');
  return names;
}

/** Atomic insertion: a complete tuplet never straddles a measure. */
export function insertTimedNotes(doc,barId,afterId,notes,{autoBar=true,unit=null,mode='insert',onset=null}={}) {
  let bar=doc.measures.find(b=>b.id===barId);if(!bar)throw new Error('找不到輸入小節。');
  const lengths=notes.map(n=>writtenTicks(n)/(unit?3:1)*(unit?2:1)),added=lengths.reduce((a,b)=>a+b,0);
  let index=afterId?bar.notes.findIndex(n=>n.id===afterId)+1:bar.notes.length;
  if(onset!==null){let time=0;index=bar.notes.findIndex(n=>{const match=time===onset;time+=ticks(n);return match;});if(index<0){if(time===onset)index=bar.notes.length;else throw new Error('游標位於音符中間，請選取音符邊界再輸入。');}}
  if(index<0)throw new Error('找不到輸入位置。');
  guardTupletInsertion(bar,index);
  if((mode!=='overwrite'&&total(bar)+added>expectedTicks(doc,bar))||(mode==='overwrite'&&onset===expectedTicks(doc,bar))){
    if(index!==bar.notes.length||total(bar)!==expectedTicks(doc,bar))throw new Error('目前小節空間不足；不會新增中間小節，請改用覆寫或先調整節奏。');
    const next=doc.measures[doc.measures.indexOf(bar)+1];
    if(next){bar=next;index=0;onset=0;}
    else{if(!autoBar)throw new Error('已到曲尾，請開啟自動新增小節或手動新增。');bar=insertEmptyMeasure(doc,bar.id);index=0;onset=0;}
  }
  const start=bar.notes.slice(0,index).reduce((sum,n)=>sum+ticks(n),0);
  if(start+added>expectedTicks(doc,bar))throw new Error('輸入時值超過本小節剩餘容量。');
  let members=notes;
  if(mode==='overwrite'&&index<bar.notes.length){
    const existing=bar.notes.slice(index,index+notes.length);
    if(existing.length!==notes.length||existing.some((n,i)=>ticks(n)!==lengths[i]))throw new Error('覆寫的時間邊界與既有旋律不一致；原有音符與歌詞保留，請先調整節奏。');
    const ids=new Set(existing.map(n=>n.id));assertCompleteTuplets(doc,ids);
    doc.tuplets=doc.tuplets.filter(g=>!g.noteIds.some(id=>ids.has(id)));
    existing.forEach((n,i)=>{Object.assign(n,{degree:notes[i].degree,octave:notes[i].octave,accidental:notes[i].accidental,value:notes[i].value,dotted:notes[i].dotted,tupletId:null});});members=existing;
  }else{
    if(total(bar)+added>expectedTicks(doc,bar))throw new Error('下一小節已有旋律且空間不足；請改覆寫，既有內容未更動。');
    if(bar.notes.length+notes.length>64)throw new Error('本小節音符已達上限。');bar.notes.splice(index,0,...notes);
  }
  if(unit)makeTuplet(doc,members[0].id,members.at(-1).id,unit);
  const end=start+added,next=doc.measures[doc.measures.indexOf(bar)+1];
  const cursor=end===expectedTicks(doc,bar)&&next?{measureId:next.id,onset:0}:{measureId:bar.id,onset:end};
  return {first:members[0].id,last:members.at(-1).id,measureId:bar.id,cursor,idMap:Object.fromEntries(notes.map((n,i)=>[n.id,members[i].id]))};
}
export function insertEmptyMeasure(doc,afterId){
  if(doc.measures.length>=200)throw new Error('小節數量已達 200 上限。');
  const index=doc.measures.findIndex(b=>b.id===afterId);if(index<0)throw new Error('找不到新增位置。');
  const bar=newMeasure();doc.measures.splice(index+1,0,bar);return bar;
}
export function putHarmony(doc,measureId,onset,value){
  const bar=doc.measures.find(b=>b.id===measureId),text=value.trim();
  if(!bar||!Number.isInteger(onset)||onset<0||onset>=expectedTicks(doc,bar))throw new Error('請選擇有效的小節拍點。');
  if(!text||text.length>32)throw new Error('和弦名稱需為 1～32 字。');
  const existing=doc.harmonies.find(h=>h.measureId===measureId&&h.onset===onset);
  if(existing){existing.text=text;return existing;}
  if(doc.harmonies.length>=1000)throw new Error('和弦數量已達 1000 上限。');
  const harmony={id:uid(),measureId,onset,text};doc.harmonies.push(harmony);return harmony;
}
export function setMeasureMeter(doc,barId,meter){
  if(meter!==null&&!validMeter(meter))throw new Error('拍號無效。');
  const bar=doc.measures.find(b=>b.id===barId);if(!bar)throw new Error('找不到小節。');
  bar.meter=meter?{beats:meter.beats,beatUnit:meter.beatUnit}:null;
  // The app wraps this operation in a transaction, preserving all content on failure.
  if(doc.harmonies.some(h=>h.onset>=expectedTicks(doc,doc.measures.find(b=>b.id===h.measureId))))throw new Error('有和弦超過新拍號或弱起範圍，請先調整和弦拍位。');
}
const durations=values.flatMap(value=>[false,true].map(dotted=>({value,dotted,length:writtenTicks({value,dotted})}))).sort((a,b)=>b.length-a.length);
function durationParts(length){
  const out=[];while(length){const part=durations.find(d=>d.length<=length);if(!part)throw new Error('此延長無法用目前符值精確表示。');out.push(part);length-=part.length;}return out;
}
/** Extend one quarter beat, splitting with ties when crossing a measure boundary. */
export function extendNote(doc,noteId,{autoBar=true}={}){
  const found=locate(doc,noteId);if(!found)throw new Error('請先選取要延長的音符。');
  const {note}=found;if(note.tupletId)throw new Error('完整三連音不可單獨延長；請在 U 模式用減號輸入長短節奏。');
  let bar=found.measure,index=bar.notes.indexOf(note),length=ticks(note)+PPQ;
  const available=expectedTicks(doc,bar)-(total(bar)-ticks(note));
  if(length>available&&(index!==bar.notes.length-1||!autoBar))throw new Error('延長會超出小節；請選小節末音並開啟自動小節。');
  const original=clone(note),chain=[];bar.notes.splice(index,1);
  while(length){
    const take=Math.min(length,expectedTicks(doc,bar)-total(bar));if(take<=0)throw new Error('此小節沒有可用的延長空間。');
    for(const part of durationParts(take)){
      const n=chain.length?newNote(original.degree,{octave:original.octave,accidental:original.accidental}):{...original};
      n.value=part.value;n.dotted=part.dotted;bar.notes.splice(index++,0,n);chain.push(n);
    }
    length-=take;if(length){
      const next=doc.measures[doc.measures.indexOf(bar)+1];
      if(next&&next.notes.length)throw new Error('下一小節已有旋律，未延長；請先騰出空間。');
      if(next)bar=next;else{if(doc.measures.length>=200)throw new Error('小節數量已達上限。');const fresh=newMeasure();doc.measures.splice(doc.measures.indexOf(bar)+1,0,fresh);bar=fresh;}index=0;
    }
  }
  if(hasPitch(original))for(let i=1;i<chain.length;i++)addSpan(doc,'tie',chain[i-1].id,chain[i].id);
  return {last:chain.at(-1).id,measureId:bar.id};
}
