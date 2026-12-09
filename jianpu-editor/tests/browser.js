// Run only in a disposable browser profile: this test uses this origin's draft storage.
import * as m from '../js/model.js';
import {layoutScore,slotsFor,renderScore} from '../js/render.js';
import {pageToPng} from '../js/export.js';
import {chordFixture} from './chord-fixture.js';
const logs=[];
// Optional local QA collector; disabled during ordinary browser test runs.
const report=new URLSearchParams(location.search).has('report');
const sendReport=()=>report&&Boolean(document.getElementById('results').dataset.result)&&fetch('/__qa_results',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({logs,done:Boolean(document.getElementById('results').dataset.result)})}).catch(()=>{});
const stable=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const assert=(condition,message)=>{if(!condition)throw new Error(message);};
const test=async(name,fn)=>{try{await fn();logs.push('PASS '+name);}catch(e){logs.push('FAIL '+name+': '+e.message);}document.getElementById('results').textContent=logs.join('\n');sendReport();};
const rejects=fn=>{let failed=false;try{fn();}catch{failed=true;}assert(failed,'應拒絕無效資料');};
await test('JSON 完整往返、示範曲各小節滿拍',()=>{const d=m.demoScore();assert(stable(d)===stable(m.validateScore(JSON.parse(JSON.stringify(d)))),'往返不相同');assert(d.measures.every(b=>m.total(b)===m.capacity(d)),'拍數錯誤');});
await test('錯誤格式、未來版本、重複 ID、懸空弧線被拒絕',()=>{
  rejects(()=>m.validateScore({format:'melo-guitar-v2-2'}));for(const edit of [d=>d.version=999,d=>d.measures[0].notes[1].id=d.measures[0].notes[0].id,d=>d.spans[0].end='missing']){const d=m.demoScore();edit(d);rejects(()=>m.validateScore(d));}
});
await test('延音線同音規則、插入後清理、刪除後清理',()=>{const d=m.newScore();const a=m.newNote(1),b=m.newNote(1);d.measures[0].notes=[a,b];m.addSpan(d,'tie',a.id,b.id);assert(d.spans.length===1,'同音未連接');d.measures[0].notes.splice(1,0,m.newNote(2));m.reconcileTies(d);assert(!d.spans.length,'插入後延音線未清理');m.addSpan(d,'slur',a.id,b.id);d.measures[0].notes.pop();m.removeDangling(d);assert(!d.spans.length,'刪除後弧線未清理');});
await test('音符改成休止符時移除端點弧線',()=>{const d=m.demoScore();d.measures[0].notes[1].degree=0;m.removeDangling(d);assert(d.spans.length===0,'休止符端點弧線未清理');m.validateScore(d);});
await test('節奏精度、長音延長格、中文標點歌詞',()=>{assert(m.ticks(m.newNote(1,{value:8,dotted:true}))===m.PPQ*.75,'附點錯誤');assert(slotsFor({notes:[m.newNote(1,{value:2})]}).length===2,'延長格錯誤');assert(JSON.stringify(m.lyricTokens('微光，hello _'))===JSON.stringify(['微','光，','hello','_']),'歌詞切分錯誤');});
await test('跨頁與手動換頁、密集譜行可排版',()=>{const d=m.demoScore();d.measures[0].breakAfter='page';assert(layoutScore(d).length>=2,'未換頁');d.measures=Array.from({length:40},()=>{const b=m.newMeasure();b.notes=Array.from({length:16},()=>m.newNote(3,{value:16,octave:-2,lyrics:['測','試']}));return b;});d.harmonies=[];d.spans=[];const result=renderScore(d,{print:true});assert(result.pages.length>1,'密集譜未分頁');assert(result.pages.every(p=>!p.outerHTML.includes('NaN')),'座標無效');});
const legacy=await (await fetch('fixtures/legacy-v1.melojianpu')).json();
const frame=document.getElementById('app');
await new Promise(resolve=>{frame.onload=resolve;frame.src='../';});
const w=frame.contentWindow,doc=w.document,$=id=>doc.getElementById(id);
w.confirm=()=>true;
// Existing download-capture tests exercise the unsupported-browser fallback.
w.showOpenFilePicker=undefined;w.showSaveFilePicker=undefined;
let savedBlob;
const createUrl=w.URL.createObjectURL.bind(w.URL);
w.URL.createObjectURL=blob=>{if(['application/json','image/png'].includes(blob.type))savedBlob=blob;return createUrl(blob);};w.HTMLAnchorElement.prototype.click=function(){};
const capture=async()=>{$('saveBtn').click();assert(savedBlob,'無下載內容');return JSON.parse(await savedBlob.text());};
const change=(id,value)=>{const el=$(id);if(el.type==='checkbox')el.checked=value;else el.value=value;el.dispatchEvent(new w.Event('change',{bubbles:true}));};
const clickNote=index=>doc.querySelectorAll('[data-note-id]')[index].dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
await test('實際頁面已渲染且無拍數警告',()=>{assert(doc.querySelector('.score-svg'),'未渲染 SVG');assert($('validationSummary').textContent==='所有小節拍數正確','初始拍數警告');});
const keyNote=key=>doc.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
await test('預設點音改音停留，保留時值歌詞與八度，支援復原',async()=>{
 assert($('inputMode').value==='replace','非預設改音模式');clickNote(0);change('octave',1);const before=await capture(),a=before.measures[0].notes[0];keyNote('5');let after=await capture(),b=after.measures[0].notes[0];assert(b.degree===5&&b.octave===1&&b.id===a.id&&b.value===a.value&&stable(b.lyrics)===stable(a.lyrics),'改音破壞原資料');assert(doc.querySelector('.selected').dataset.noteId===a.id,'改音未停留');$('undoBtn').click();assert(stable(before)===stable(await capture()),'改音復原失敗');
});
await test('A／S／D 八度、面板兩八度與休止符無八度',async()=>{
 clickNote(0);keyNote('d');keyNote('6');assert((await capture()).measures[0].notes[0].octave===1,'高八度未保留');keyNote('a');keyNote('7');assert((await capture()).measures[0].notes[0].octave===-1,'低八度未保留');change('octave',-2);keyNote('0');keyNote('d');const n=(await capture()).measures[0].notes[0];assert(n.degree===0&&n.octave===0&&n.accidental==='','休止符帶八度');const nextId=(await capture()).measures[0].notes[1].id;keyNote('ArrowRight');assert(doc.querySelector('.selected').dataset.noteId===nextId,'方向鍵未選取下一音');
});
await test('文字欄位數字不改音，點譜後可直接鍵盤改音',async()=>{
 clickNote(1);const before=await capture();$('modeLyric').click();$('lyric1').focus();keyNote('3');assert(stable(before)===stable(await capture()),'文字欄位觸發改音');$('modeMelody').click();clickNote(1);keyNote('4');assert((await capture()).measures[0].notes[1].degree===4,'點譜後仍被文字欄位攔截');$('demoBtn').click();
});
await test('新建、鍵盤輸入、自動新增小節、復原／重做',async()=>{
  $('newBtn').click();change('inputMode','insert');change('duration','4');for(const key of ['1','2','3','4','5'])doc.body.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true}));
  let d=await capture();assert(d.measures.length===2&&d.measures[0].notes.length===4,'輸入或小節分割錯誤');$('undoBtn').click();d=await capture();assert(d.measures.length===1,'復原失敗');$('redoBtn').click();d=await capture();assert(d.measures.length===2,'重做失敗');
});
await test('中文、八度、附點、歌詞、和弦儲存',async()=>{
  clickNote(0);change('octave',-2);change('accidental','#');change('dotted',true);change('lyric1','微光');change('lyric2','再唱');change('title','測試簡譜');
  $('chordText').value='G/B';$('chordBeat').value='2';$('chordPart').value=String(m.PPQ/2);$('applyChordBtn').click();const d=await capture();assert(d.meta.title==='測試簡譜'&&d.measures[0].notes[0].lyrics[0]==='微光','文字未保存');assert(d.measures[0].notes[0].octave===-2&&d.measures[0].notes[0].dotted,'音符未保存');assert(d.harmonies[0].onset===m.PPQ*1.5&&d.harmonies[0].text==='G/B','和弦拍位錯誤');
});
await test('鍵盤中文組字事件不會新增音符',async()=>{const before=await capture();doc.body.dispatchEvent(new w.KeyboardEvent('keydown',{key:'1',isComposing:true,bubbles:true}));const after=await capture();assert(JSON.stringify(before)===JSON.stringify(after),'組字誤觸');});
await test('圓滑線跨小節與修改後保存',async()=>{clickNote(0);$('slurBtn').click();clickNote(4);const d=await capture();assert(d.spans.length===1,'弧線未建立');});
await test('批次歌詞數量不足時不改資料',async()=>{clickNote(4);$('pasteLyrics').value='這段歌詞太長';const before=await capture();$('applyLyricsBtn').click();assert($('status').classList.contains('error'),'未提示');const after=await capture();assert(JSON.stringify(before)===JSON.stringify(after),'超量歌詞改動資料');});
await test('小節複製保留和弦且識別碼唯一',async()=>{clickNote(0);$('copyBarBtn').click();const d=await capture();m.validateScore(d);assert(d.harmonies.length===2,'複製和弦失敗');});
await test('列印頁移除選取框與編輯小節數字',()=>{w.dispatchEvent(new w.Event('beforeprint'));assert($('printPages').querySelector('svg'),'未建立列印頁');assert(!$('printPages').querySelector('.selected,.editor-only,.bar-target'),'列印殘留編輯介面');});
await test('檔案開啟還原、錯誤檔案保留現況',async()=>{
  const fixture=m.demoScore();fixture.meta.title='匯入測試';
  const open=async content=>{const transfer=new w.DataTransfer();transfer.items.add(new w.File([content],'test.melojianpu',{type:'application/json'}));$('fileInput').files=transfer.files;await $('fileInput').onchange();};
  await open(JSON.stringify(fixture));assert($('title').value==='匯入測試','未還原');await open('{bad');assert($('title').value==='匯入測試','錯誤檔案破壞內容');
});
await test('多頁輸出及最大字級無 NaN',async()=>{change('noteSize',36);change('lyricSize',24);change('breakAfter','page');w.dispatchEvent(new w.Event('beforeprint'));assert($('printPages').children.length>=2,'未產生多頁');assert(!$('printPages').innerHTML.includes('NaN'),'列印座標無效');});
await test('本機草稿寫入',async()=>{await new Promise(r=>setTimeout(r,650));const saved=JSON.parse(w.localStorage.getItem('melo-jianpu-draft-v1'));assert(saved.score.meta.title==='匯入測試','草稿未寫入');});

await test('片段複製保留小節、歌詞、和弦與完整弧線，略過跨界弧線',()=>{
  const d=m.demoScore(),a=d.measures[0].notes[1].id,b=d.measures[1].notes[1].id;
  m.addSpan(d,'slur',d.measures[0].notes[0].id,b);
  const clip=m.copyFragment(d,a,b);assert(clip.noteCount===6&&clip.measures.length===2,'範圍錯誤');
  assert(clip.spans.length===1&&clip.omittedSpans===1,'弧線裁切錯誤');
  assert(clip.harmonies.length===1&&clip.harmonies[0].measureId===d.measures[1].id,'和弦範圍錯誤');
  const before=d.measures.map(x=>x.id);m.pasteFragment(d,clip,d.measures.at(-1).id);m.validateScore(d);
  assert(before.every((id,i)=>d.measures[i].id===id)&&d.measures.length===10,'貼上覆蓋原譜');
  assert(d.measures[8].notes[0].lyrics[0]===clip.measures[0].notes[0].lyrics[0],'歌詞遺失');
  assert(d.spans.at(-1).start!==clip.spans[0].start,'弧線未重新綁定');
});
await test('片段包含中間空白小節，跨拍號完整插入保留前後拍號',()=>{
  const d=m.newScore();d.measures[0].notes=[m.newNote(1)];d.measures.push(m.newMeasure(),m.newMeasure());d.measures[2].notes=[m.newNote(3)];
  const clip=m.copyFragment(d,d.measures[0].notes[0].id,d.measures[2].notes[0].id);assert(clip.measures.length===3,'中間小節遺失');
  d.meta.beats=3;m.pasteFragment(d,clip,d.measures[0].id);assert(m.meterLabel(d,d.measures[1])==='4/4'&&m.meterLabel(d,d.measures[4])==='3/4','剪貼改變前後拍號');m.validateScore(d);
});
await test('重疊弧線分層，和弦與弧線垂直分離，頁面完整容納譜行',()=>{
  const d=m.demoScore(),notes=m.allNotes(d);m.addSpan(d,'slur',notes[0].note.id,notes[8].note.id);m.addSpan(d,'slur',notes[1].note.id,notes[6].note.id);
  const pages=layoutScore(d),rows=pages.flatMap(p=>p.rows);assert(rows.some(r=>r.arcSegments.some(s=>s.lane>0)),'弧線未分層');
  for(const row of rows){assert(row.y+row.top>=64&&row.y+row.bottom<=1079,'譜行越界');
    for(const arc of row.arcSegments)assert(row.chordOffset+7<arc.offset-arc.h,'和弦碰到弧線');
    for(const spec of row.specs)for(const slot of spec.slots){assert(slot.x-slot.left>=13.9,'左側內容超出小節');assert(slot.x+slot.right<=spec.width-13.9,'右側內容超出小節');}
  }
});
await test('覆寫保留音符 ID、時值、歌詞並前進',async()=>{
  $('demoBtn').click();clickNote(0);const before=await capture();change('inputMode','overwrite');
  doc.body.dispatchEvent(new w.KeyboardEvent('keydown',{key:'7',bubbles:true}));const after=await capture();
  const a=before.measures[0].notes[0],b=after.measures[0].notes[0];assert(b.degree===7&&b.id===a.id&&b.value===a.value&&stable(b.lyrics)===stable(a.lyrics),'覆寫破壞音符資料');
  assert(doc.querySelector('.selected').dataset.noteId===after.measures[0].notes[1].id,'覆寫未前進');
  assert(after.version===m.VERSION,'檔案格式錯誤');change('inputMode','insert');
});
await test('連續輸詞 Enter／Tab、反向移動與中文組字保護',async()=>{
  $('demoBtn').click();clickNote(0);$('modeLyric').click();$('continuousLyrics').checked=true;$('lyric1').focus();$('lyric1').value='新';
  const id=doc.querySelector('.selected').dataset.noteId;
  $('lyric1').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true,cancelable:true}));assert(doc.querySelector('.selected').dataset.noteId===id,'組字時錯誤前進');
  $('lyric1').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));assert(doc.querySelector('.selected').dataset.noteId!==id,'連續輸詞未前進');
  $('lyric1').value='詞';$('lyric1').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true}));assert(doc.querySelector('.selected').dataset.noteId===id,'未返回前音');
  const result=await capture();assert(result.measures[0].notes[0].lyrics[0]==='新'&&result.measures[0].notes[1].lyrics[0]==='詞','輸詞內容遺失');
  $('continuousLyrics').checked=false;$('lyric1').blur();$('modeMelody').click();
});
await test('連續歌詞略過休止，最後一音保留輸入',async()=>{
  const d=m.newScore();d.measures[0].notes=[m.newNote(1),m.newNote(0),m.newNote(3)];
  const transfer=new w.DataTransfer();transfer.items.add(new w.File([JSON.stringify(d)],'fixture.melojianpu'));$('fileInput').files=transfer.files;await $('fileInput').onchange();
  $('modeLyric').click();$('continuousLyrics').checked=true;$('lyric2').focus();$('lyric2').value='唱';$('lyric2').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  assert(doc.querySelector('.selected').dataset.noteId===d.measures[0].notes[2].id,'未略過休止');
  $('lyric2').value='完';$('lyric2').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));const after=await capture();assert(after.measures[0].notes[2].lyrics[1]==='完','最後一音歌詞未儲存');$('continuousLyrics').checked=false;$('lyric2').blur();$('modeMelody').click();
});
await test('Shift 選片段、貼上、復原與重做',async()=>{
  $('demoBtn').click();clickNote(1);doc.querySelectorAll('[data-note-id]')[5].dispatchEvent(new w.MouseEvent('click',{bubbles:true,shiftKey:true}));
  assert($('rangeLabel').textContent==='已選 5 音','範圍數量錯誤');$('copyFragmentBtn').click();const before=await capture();$('pasteFragmentBtn').click();const after=await capture();
  assert(after.measures.length===before.measures.length+2,'片段未貼上');m.validateScore(after);
  $('undoBtn').click();assert(stable(await capture())===stable(before),'貼上復原失敗');$('redoBtn').click();assert(stable(await capture())===stable(after),'貼上重做失敗');
});
await test('文字欄位複製快捷鍵不被片段剪貼攔截',()=>{
  const event=new w.KeyboardEvent('keydown',{key:'c',ctrlKey:true,bubbles:true,cancelable:true});$('lyric1').dispatchEvent(event);assert(!event.defaultPrevented,'攔截文字欄位複製');
});
await test('PNG 真正轉換：兩倍尺寸、白底、不含選取標示',async()=>{
  const d=m.demoScore(),page=renderScore(d,{print:true}).pages[0];assert(!page.querySelector('.selected,.range-selected,.editor-only'),'匯出殘留選取');
  const blob=await pageToPng(page,2);if(report)await fetch('/__qa_png',{method:'POST',body:blob});const image=await createImageBitmap(blob);assert(image.width===1588&&image.height===2246,'PNG 尺寸錯誤');
  const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
  const pixel=ctx.getImageData(0,0,1,1).data;assert([...pixel].every(v=>v===255),'PNG 背景不是不透明白色');
  const pixels=ctx.getImageData(0,0,image.width,image.height).data;let ink=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]<100)ink++;assert(ink>1000,'PNG 缺少譜面');image.close();
});
await test('PNG 面板選頁、三倍解析度與匯出失敗恢復按鈕',async()=>{
  clickNote(0);change('breakAfter','page');$('pngBtn').click();assert($('pngPage').options.length>=2,'未提供多頁選項');$('pngPage').value='1';$('pngScale').value='3';await $('downloadPngBtn').onclick();assert(!$('pngDialog').open,'匯出後未關閉面板');
  assert(savedBlob.type==='image/png'&&$('status').textContent.includes('第 2 頁'),'未下載選定頁面 PNG');const image=await createImageBitmap(savedBlob);assert(image.width===2382&&image.height===3369,'三倍尺寸錯誤');image.close();
  $('pngBtn').click();$('pngScale').value='bad';await $('downloadPngBtn').onclick();assert($('pngStatus').textContent.includes('匯出失敗')&&!$('downloadPngBtn').disabled&&!$('pngCloseBtn').disabled,'失敗後未恢復操作');$('pngCloseBtn').click();
});

await test('真實第 1 版檔案換算：和弦乘三、ID／歌詞／弧線保留，來源不變',()=>{
  const before=stable(legacy),up=m.validateScore(legacy);assert(up.version===m.VERSION&&up.meta.beatUnit===4,'未轉目前版本');
  assert(up.harmonies[0].onset===72,'舊和弦拍位換算錯誤');assert(stable(up.spans)===stable(legacy.spans),'弧線變更');
  assert(stable(up.measures.flatMap(b=>b.notes.map(n=>({id:n.id,lyrics:n.lyrics}))))===stable(legacy.measures.flatMap(b=>b.notes.map(n=>({id:n.id,lyrics:n.lyrics})))),'舊內容或 ID 變更');
  assert(stable(legacy)===before,'讀取修改原始資料');m.validateScore(up);
});
await test('八分三連音與四分三連音精確滿拍，沒有浮點誤差',()=>{
  for(const key of ['triplet8','triplet4']){const d=m.newScore();let after=null;const count=key==='triplet8'?4:2;
    for(let i=0;i<count;i++){const r=m.insertRhythm(d,d.measures[0].id,after,key);after=r.last;}
    assert(d.measures.length===1&&m.total(d.measures[0])===m.capacity(d),'三連音總拍數錯誤');m.validateScore(d);
  }
});
await test('三連音長短／短長 2:1 與附點、切分節奏各有正確時值',()=>{
  for(const [key,expected] of [['swingLong',[32,16]],['swingShort',[16,32]],['dotted',[36,12]],['syncopated',[24,48,24]]]){
    const d=m.newScore();m.insertRhythm(d,d.measures[0].id,null,key);assert(stable(d.measures[0].notes.map(m.ticks))===stable(expected),key+' 時值錯誤');m.validateScore(d);
  }
});
await test('12/8 容量與四大拍分組，不將自然三分拍標成三連音',()=>{
  const d=m.newScore();d.meta.beats=12;d.meta.beatUnit=8;let after=null;
  for(let i=0;i<4;i++){const r=m.insertRhythm(d,d.measures[0].id,after,'compoundThree');after=r.last;}
  assert(m.capacity(d)===288&&m.beatTicks(d)===72&&m.beatCount(d)===4&&m.total(d.measures[0])===288,'12/8 時間錯誤');
  const page=renderScore(d,{print:true}).pages[0];assert(!page.querySelector('[data-tuplet-id]'),'自然分拍誤標 3');assert(page.querySelectorAll('.rhythm-beam[data-level="1"]').length===4,'未分為四組八分音符');m.validateScore(d);
});
await test('三連音群組儲存往返，拒絕缺成員、跨小節及附點錯誤',()=>{
  const d=m.rhythmDemo(false);assert(stable(m.validateScore(JSON.parse(JSON.stringify(d))))===stable(d),'群組未往返');
  for(const corrupt of [x=>x.tuplets[0].noteIds.pop(),x=>x.measures[0].notes[0].dotted=true,x=>x.measures[0].notes.splice(1,1),x=>x.measures[0].notes[0].tupletId='missing']){const bad=m.clone(d);corrupt(bad);rejects(()=>m.validateScore(bad));}
});
await test('片段只選半組時拒絕，完整貼上重綁三連音 ID 且保留歌詞',()=>{
  const d=m.rhythmDemo(false),group=d.tuplets[0];rejects(()=>m.copyFragment(d,group.noteIds[0],group.noteIds[1]));
  const clip=m.copyFragment(d,group.noteIds[0],group.noteIds[2]),r=m.pasteFragment(d,clip,d.measures.at(-1).id);m.validateScore(d);
  const copied=d.tuplets.at(-1);assert(copied.id!==group.id&&copied.noteIds.every(id=>!group.noteIds.includes(id)),'群組 ID 未重綁');assert(m.locate(d,r.first).note.lyrics[0]===clip.measures[0].notes[0].lyrics[0],'群組歌詞遺失');
});
await test('群組中間插音／單音刪除拒絕，整組刪除與解除可行',()=>{
  const d=m.newScore();m.insertRhythm(d,d.measures[0].id,null,'triplet8');const group=m.clone(d.tuplets[0]);
  rejects(()=>m.guardTupletInsertion(d.measures[0],1));const before=stable(d);rejects(()=>m.deleteSelection(d,group.noteIds[0],group.noteIds[0]));assert(stable(d)===before,'拒絕仍改資料');
  m.deleteSelection(d,group.noteIds[0],group.noteIds[2]);assert(!d.tuplets.length&&!d.measures[0].notes.length,'整組刪除失敗');
  m.insertRhythm(d,d.measures[0].id,null,'triplet8');m.dissolveTuplet(d,d.tuplets[0].noteIds[0]);assert(!d.tuplets.length&&m.total(d.measures[0])===72,'解除後未恢復原符值');m.validateScore(d);
});
await test('兩種自製節奏示範滿拍，三連音與弧線排版不相撞',()=>{
  for(const compound of [false,true]){const d=m.rhythmDemo(compound);assert(d.measures.every(b=>m.total(b)===m.capacity(d)),'示範未滿拍');m.validateScore(d);
    if(!compound)m.addSpan(d,'slur',d.measures[0].notes[0].id,d.measures[0].notes[2].id);
    const pages=layoutScore(d);for(const row of pages.flatMap(p=>p.rows)){assert(row.y+row.top>=64&&row.y+row.bottom<=1079,'新版節奏超出版面');if(row.tupletSegments.length)for(const arc of row.arcSegments)assert(arc.offset<-55,'弧線與三連音重疊');}
  }
});
await test('介面 12/8 插入四組節奏滿小節，和弦可放第三分拍',async()=>{
  $('newBtn').click();change('beats','12/8');change('rhythmPattern','compoundThree');for(let i=0;i<4;i++)$('insertRhythmBtn').click();
  let d=await capture();assert(d.meta.beatUnit===8&&d.measures.length===1&&m.total(d.measures[0])===288,'介面 12/8 插入錯誤');assert($('tempoCaption').textContent.includes('♩.'),'速度基準錯誤');
  $('chordText').value='G7';$('chordBeat').value='2';$('chordPart').value='48';$('applyChordBtn').click();d=await capture();assert(d.harmonies[0].onset===120,'12/8 和弦拍位錯誤');
});
await test('介面群組選取、時值保護、覆寫與整小節複製',async()=>{
  $('newBtn').click();change('rhythmPattern','triplet8');$('insertRhythmBtn').click();let d=await capture();assert(d.tuplets.length===1,'未插入群組');
  assert($('duration').disabled&&$('dotted').disabled,'未保護群組時值');clickNote(0);const before=await capture();doc.body.dispatchEvent(new w.KeyboardEvent('keydown',{key:'2',bubbles:true}));assert(stable(await capture())===stable(before),'中間插音未被阻擋');
  doc.querySelector('[data-tuplet-id]').dispatchEvent(new w.MouseEvent('click',{bubbles:true}));assert($('rangeLabel').textContent==='已選 3 音','點 3 未選整組');$('copyBarBtn').click();d=await capture();assert(d.tuplets.length===2,'整小節複製漏掉群組');m.validateScore(d);
  change('inputMode','overwrite');const id=doc.querySelector('.selected').dataset.noteId;doc.body.dispatchEvent(new w.KeyboardEvent('keydown',{key:'5',bubbles:true}));d=await capture();assert(m.locate(d,id).note.degree===5&&m.locate(d,id).note.tupletId,'覆寫破壞三連音');change('inputMode','insert');
});
await test('開啟真實舊檔於介面後可下載目前版本，和弦位置與歌詞保留',async()=>{
  const transfer=new w.DataTransfer();transfer.items.add(new w.File([JSON.stringify(legacy)],'legacy.melojianpu'));$('fileInput').files=transfer.files;await $('fileInput').onchange();
  const d=await capture();assert(d.version===m.VERSION&&d.harmonies[0].onset===72&&d.measures[0].notes[0].lyrics[1]==='舊稿','舊檔介面換算失敗');
});
await test('三連音 PNG 真正編碼，沒有選取框，12/8 顯示正確拍號',async()=>{
  const d=m.rhythmDemo(false),page=renderScore(d,{print:true}).pages[0];assert(page.querySelector('[data-tuplet-id]')&&!page.querySelector('.selected,.editor-only'),'乾淨三連音譜面錯誤');
  const blob=await pageToPng(page,2);if(report)await fetch('/__qa_png',{method:'POST',body:blob});const image=await createImageBitmap(blob);assert(image.width===1588&&image.height===2246,'三連音 PNG 尺寸錯誤');image.close();
  assert(renderScore(m.rhythmDemo(true),{print:true}).pages[0].textContent.includes('12/8'),'12/8 表頭錯誤');
});
await test('舊草稿啟動還原與備份：ID 不變、拍位換算，非破壞讀取',async()=>{
  const key='melo-jianpu-draft-v1',previous=localStorage.getItem(key),backup=localStorage.getItem(key+'-legacy-backup'),extra=document.createElement('iframe');
  try{
    // Let the main test frame finish its pending draft before replacing storage.
    await new Promise(resolve=>setTimeout(resolve,650));
    localStorage.removeItem(key+'-legacy-backup');localStorage.setItem(key,JSON.stringify({savedAt:Date.now(),score:legacy}));
    const html=await (await fetch('../index.html')).text();const base=new URL('../',location.href).href;
    const ready=new Promise(resolve=>extra.onload=resolve);extra.srcdoc=html.replace('<head>',`<head><base href="${base}"><script>window.confirm=()=>true;<\/script>`);document.body.append(extra);await ready;
    assert(extra.contentDocument.getElementById('title').value===legacy.meta.title,'舊稿未還原');
    await new Promise(resolve=>setTimeout(resolve,650)); // Restoration itself keeps the original until the next edit.
    const preserved=JSON.parse(localStorage.getItem(key+'-legacy-backup'));assert(stable(preserved.score)===stable(legacy),'舊草稿備份內容錯誤');
    extra.contentDocument.getElementById('lyric1').value='續寫';extra.contentDocument.getElementById('lyric1').dispatchEvent(new extra.contentWindow.Event('change',{bubbles:true}));await new Promise(resolve=>setTimeout(resolve,650));
    const saved=JSON.parse(localStorage.getItem(key));assert(saved.score.version===m.VERSION&&saved.score.harmonies[0].onset===72&&saved.score.measures[0].notes[0].id===legacy.measures[0].notes[0].id,'還原後寫入錯誤');
  } finally {extra.remove();if(previous===null)localStorage.removeItem(key);else localStorage.setItem(key,previous);if(backup===null)localStorage.removeItem(key+'-legacy-backup');else localStorage.setItem(key+'-legacy-backup',backup);}
});

await test('介面將既有音符建立群組、解除、整組刪除與復原',async()=>{
  $('newBtn').click();change('duration','8');for(const key of ['1','2','3'])doc.body.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true}));
  clickNote(0);doc.querySelectorAll('[data-note-id]')[2].dispatchEvent(new w.MouseEvent('click',{bubbles:true,shiftKey:true}));change('tupletUnit','8');$('makeTupletBtn').click();let d=await capture();assert(d.tuplets.length===1&&m.total(d.measures[0])===48,'既有音符未轉三連音');
  $('dissolveTupletBtn').click();d=await capture();assert(!d.tuplets.length&&m.total(d.measures[0])===72,'解除群組失敗');$('undoBtn').click();
  doc.querySelector('[data-tuplet-id]').dispatchEvent(new w.MouseEvent('click',{bubbles:true}));$('deleteNoteBtn').click();d=await capture();assert(!d.tuplets.length&&!d.measures[0].notes.length,'群組刪除失敗');$('undoBtn').click();d=await capture();assert(d.tuplets.length===1&&d.measures[0].notes.length===3,'群組刪除復原失敗');
});
await test('12/8 改為較短拍號時，拒絕裁掉小節後段的和弦',async()=>{
  $('newBtn').click();change('beats','12/8');$('chordText').value='C';$('chordBeat').value='4';$('chordPart').value='48';$('applyChordBtn').click();const before=await capture();
  change('beats','4/4');assert($('status').classList.contains('error'),'未提示後段和弦');assert(stable(await capture())===stable(before),'改拍號遺失和弦');
});

await test('常見第一拍／半小節和弦保留外觀，非標準拍位按時間，資料不變',()=>{
 for(const compound of [false,true])for(const count of [1,2])for(const empty of [false,true])for(const standard of [false,true]){
  const d=m.newScore();if(compound){d.meta.beats=12;d.meta.beatUnit=8;}const bar=d.measures[0];if(!empty)bar.notes=[m.newNote(1,{value:2}),m.newNote(3),m.newNote(5)];
  const onsets=standard?(count===1?[0]:[0,m.capacity(d)/2]):count===1?[m.capacity(d)-24]:[m.capacity(d)-24,48];onsets.forEach((onset,i)=>d.harmonies.push({id:m.uid(),measureId:bar.id,onset,text:i?'早到和弦':'晚到和弦'}));
  const before=stable(d),r=renderScore(d),spec=r.layout[0].rows[0].specs[0],labels=[...r.pages[0].querySelectorAll('[data-harmony-id]')],expected=[...d.harmonies].sort((a,b)=>a.onset-b.onset);
  labels.forEach((label,i)=>{const left=Number(label.querySelector('rect').getAttribute('x'));if(standard)assert(Math.abs(left-(spec.x+8+i*spec.width/count))<.00001,'常見和弦外觀改變');else assert(left>spec.x+8,'非第一拍錯放小節開頭');assert(label.dataset.harmonyId===expected[i].id,'時間排序錯誤');});
  if(standard)assert(spec.slots.every(s=>!s.anchorOnly),'常見和弦產生額外空格');assert(stable(d)===before,'排版修改資料');m.validateScore(d);
 }
});
await test('三個以上和弦維持音符與長音中間的拍位定位',()=>{
  const d=m.newScore(),bar=d.measures[0];bar.notes=[m.newNote(1,{value:1})];
  [0,24,144].forEach((onset,i)=>d.harmonies.push({id:m.uid(),measureId:bar.id,onset,text:['C','F','G7'][i]}));
  const r=renderScore(d,{print:true}),spec=r.layout[0].rows[0].specs[0];
  for(const h of d.harmonies){const label=[...r.pages[0].querySelectorAll('[data-harmony-id]')].find(x=>x.dataset.harmonyId===h.id);const center=Number(label.querySelector('text').getAttribute('x'));assert(Math.abs(center-(spec.x+spec.slots.find(s=>s.onset===h.onset).x))<.00001,'三和弦拍位被改動');}
});
await test('長和弦留在小節內且不互疊，三連音與螢幕／列印位置一致',()=>{
  const d=chordFixture(),before=stable(d),screen=renderScore(d,{selectedId:d.measures[5].notes[0].id}),print=renderScore(d,{print:true});
  const boxes=r=>r.pages.flatMap(p=>[...p.querySelectorAll('[data-harmony-id]')].map(g=>({id:g.dataset.harmonyId,x:g.querySelector('rect').getAttribute('x'),width:g.querySelector('rect').getAttribute('width')})));
  assert(stable(boxes(screen))===stable(boxes(print)),'螢幕與列印位置不同');assert(print.pages.some(p=>p.querySelector('[data-tuplet-id]')),'三連音遺失');
  for(const spec of print.layout.flatMap(p=>p.rows.flatMap(row=>row.specs))){
   const page=print.pages.find(p=>[...p.querySelectorAll('[data-harmony-id]')].some(g=>g.dataset.harmonyId===spec.harmony[0].id));const bounds=[];
   for(const h of spec.harmony){const rect=[...page.querySelectorAll('[data-harmony-id]')].find(g=>g.dataset.harmonyId===h.id).querySelector('rect'),left=Number(rect.getAttribute('x')),right=left+Number(rect.getAttribute('width'));assert(left>=spec.x+7.9&&right<=spec.x+spec.width-7.9,'長和弦越出小節');bounds.push({left,right});}
   for(let i=1;i<bounds.length;i++)assert(bounds[i].left>=bounds[i-1].right,'長和弦互相重疊');
  }
  assert(stable(d)===before,'輸出更動專案');
});
await test('新和弦排版真正轉成白底 PNG，尺寸與譜面墨跡正確',async()=>{
  const page=renderScore(chordFixture(),{print:true}).pages[0],blob=await pageToPng(page,2);
  if(report)await fetch('/__qa_png',{method:'POST',body:blob});const image=await createImageBitmap(blob);assert(image.width===1588&&image.height===2246,'PNG 尺寸錯誤');
  const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);const pixels=ctx.getImageData(0,0,image.width,image.height).data;
  assert(pixels[0]===255&&pixels[3]===255,'PNG 白底錯誤');let ink=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]<100)ink++;assert(ink>1000,'PNG 譜面空白');image.close();
});
const settle=()=>new Promise(resolve=>setTimeout(resolve,120));
await test('三頁籤切換與鍵盤導覽不更動樂譜',async()=>{
 const before=await capture();$('tab-harmony').click();assert(!$('panel-harmony').hidden&&$('panel-melody').hidden,'和弦頁籤未切換');
 $('tab-harmony').dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));assert(!$('panel-details').hidden,'鍵盤頁籤切換失敗');
 assert(JSON.stringify(before)===JSON.stringify(await capture()),'頁籤切換更動樂譜');$('tab-melody').click();
});
await test('桌面預設各半、欄位放大、左右獨立捲動',()=>{
 const box=doc.querySelector('.workspace').getBoundingClientRect(),left=doc.querySelector('.sidebar');assert(Math.abs(left.getBoundingClientRect().width+6-box.width/2)<2,'未預設各半');
 assert(w.getComputedStyle($('lyric1')).fontSize==='16px','輸入字級未放大');assert(w.getComputedStyle(doc.querySelector('.panel-scroll')).overflowY==='auto'&&w.getComputedStyle($('stage')).overflowY==='auto','非獨立捲動');
});
await test('分隔線調整、自動縮放、手動縮放保留與重設',async()=>{
 const before=await capture(),divider=$('workspaceDivider');$('fitBtn').click();const original=Number.parseInt($('zoomLabel').textContent);
 divider.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));await settle();assert(divider.getAttribute('aria-valuenow')==='52','比例未調整');assert(Number.parseInt($('zoomLabel').textContent)<original,'未自動符合寬度');
 $('zoomInBtn').click();const manual=$('zoomLabel').textContent;divider.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}));await settle();assert($('zoomLabel').textContent===manual,'手動縮放被覆蓋');
 divider.dispatchEvent(new w.MouseEvent('dblclick',{bubbles:true}));assert(divider.getAttribute('aria-valuenow')==='50','重設失敗');assert(w.localStorage.getItem('melo-jianpu-workspace-v1')==='50','比例未記憶');assert(JSON.stringify(before)===JSON.stringify(await capture()),'分隔線更動樂譜');$('fitBtn').click();
});
await test('窄螢幕上下排列且隱藏分隔線',async()=>{
 frame.style.width='600px';await settle();assert(w.getComputedStyle(doc.querySelector('.workspace')).flexDirection==='column','未上下排列');assert(w.getComputedStyle($('workspaceDivider')).display==='none','窄螢幕仍顯示分隔線');frame.style.width='1300px';await settle();
});
await test('完整小節範圍包含空白、和弦與三連音，重貼 ID 唯一',()=>{
 const d=m.rhythmDemo(false),empty=m.newMeasure();d.measures.splice(1,0,empty);d.harmonies.push({id:m.uid(),measureId:empty.id,onset:0,text:'Dm'});
 const f=m.copyMeasures(d,0,2),snapshot=stable(f);assert(f.measures[1].notes.length===0&&f.harmonies.some(h=>h.measureId===empty.id),'空白和弦小節遺失');
 const count=d.measures.length; m.pasteFragment(d,f,d.measures.at(-1).id);m.pasteFragment(d,f,d.measures.at(-1).id);m.validateScore(d);assert(d.measures.length===count+6&&stable(f)===snapshot,'重貼失敗或剪貼內容被改');
});
await test('僅和弦貼上保留所有旋律歌詞、空和弦清除與範圍保護',()=>{
 const d=m.demoScore();d.harmonies=d.harmonies.filter(h=>h.measureId!==d.measures[1].id);const f=m.copyMeasures(d,0,1),notes=stable(d.measures),spans=stable(d.spans);
 m.pasteMeasureChords(d,f,4);assert(stable(d.measures)===notes&&stable(d.spans)===spans,'更動旋律歌詞或弧線');assert(!d.harmonies.some(h=>h.measureId===d.measures[5].id),'空來源未清空目標');m.validateScore(d);
 const before=stable(d);rejects(()=>m.pasteMeasureChords(d,f,7));assert(stable(d)===before,'範圍不足仍變更');f.measures[0].meter={beats:6,beatUnit:8};rejects(()=>m.pasteMeasureChords(d,f,0));assert(stable(d)===before,'拍號不符仍變更');rejects(()=>m.copyMeasures(d,2,1));
});
await test('小節面板完整插入、重貼、僅和弦取代取消及復原',async()=>{
 $('demoBtn').click();$('tab-harmony').click();$('copyBarFrom').value=1;$('copyBarTo').value=2;const original=await capture();$('copyMeasuresBtn').click();assert(stable(original)===stable(await capture()),'複製更動樂譜');
 $('pasteBarTarget').value=8;$('pasteMeasuresBtn').click();let d=await capture();assert(d.measures.length===10&&d.measures[8].notes.length===original.measures[0].notes.length,'未完整插入');$('pasteMeasuresBtn').click();assert((await capture()).measures.length===12,'無法重複貼上');$('undoBtn').click();$('undoBtn').click();assert(stable(await capture())===stable(original),'插入復原失敗');
 $('pasteBarTarget').value=3;w.confirm=()=>false;$('pasteChordsBtn').click();assert(stable(await capture())===stable(original),'取消仍變更');w.confirm=()=>true;$('pasteBarTarget').value=3;$('pasteChordsBtn').click();d=await capture();assert(stable(d.measures)===stable(original.measures),'僅和弦更動旋律');assert(d.harmonies.find(h=>h.measureId===d.measures[2].id).text==='C','和弦未貼到目標');$('undoBtn').click();assert(stable(await capture())===stable(original),'和弦復原失敗');$('tab-melody').click();
});
await test('無歌詞十二行可放入 A4，歌詞依內容增加行高',()=>{
 const d=m.newScore();d.measures=Array.from({length:48},()=>{const b=m.newMeasure();b.notes=[1,3,5,2].map(n=>m.newNote(n));return b;});d.measures.forEach(b=>d.harmonies.push({id:m.uid(),measureId:b.id,onset:0,text:'C'}));
 const bare=layoutScore(d);assert(bare.length===1&&bare[0].rows.length===12,'無歌詞十二行未放進 A4');assert(d.settings.lineGap===0,'非緊湊預設');const height=bare[0].rows[0].height;
 d.measures.forEach(b=>b.notes.forEach(n=>n.lyrics=['唱','']));let row=layoutScore(d)[0].rows[0];assert(row.height>height&&row.lyricY[0]<64,'單段歌詞未收近');
 d.measures.forEach(b=>b.notes.forEach(n=>n.lyrics=['','唱']));const second=layoutScore(d)[0].rows[0];assert(second.lyricY[0]===null&&second.height===row.height,'第二段單獨存在仍留空行');
 d.measures.forEach(b=>b.notes.forEach(n=>n.lyrics=['微','光']));assert(layoutScore(d)[0].rows[0].height>row.height,'雙段未增加高度');
});
await test('低八度歌詞安全距離、動態行界與加寬設定',()=>{
 const d=m.rhythmDemo(false);d.settings.noteSize=36;d.settings.lyricSize=24;d.measures.forEach(b=>b.notes.forEach(n=>{n.octave=-2;n.lyrics=['微','光'];}));
 const pages=layoutScore(d);for(const p of pages)for(const [i,row] of p.rows.entries()){
 assert(row.lyricY[0]-24*.8>52*36/28,'歌詞碰到低八度點');assert(row.lyricY[1]-24*.8>row.lyricY[0]+24*.25,'雙段歌詞重疊');assert(row.y+row.bottom<=1079,'行底越界');if(i)assert(row.y+row.top>p.rows[i-1].y+p.rows[i-1].bottom,'譜行碰撞');}
 const before=pages.flatMap(p=>p.rows);d.settings.lineGap=48;const after=layoutScore(d).flatMap(p=>p.rows);assert(after[1].y>before[1].y,'加寬設定未生效');
});
await test('和弦庫清單解析、舊版相容與無效資料檢查',()=>{
 assert(stable(m.parseChordLibrary('C Am，F、G\nC/E Dm7;G7 C'))===stable(['C','Am','F','G','C/E','Dm7','G7']),'清單解析或去重錯誤');
 const d=m.demoScore();d.chordLibrary=['Dm7','C'];assert(m.chordNames(d).filter(c=>c==='C').length===1&&m.chordNames(d).includes('Dm7'),'和弦庫未合併');assert(stable(m.validateScore(d))===stable(d),'清單往返遺失');delete d.chordLibrary;assert(m.validateScore(d).chordLibrary.length===0,'舊 v2 無法讀取');assert(m.validateScore(legacy).chordLibrary.length===0,'舊 v1 無法讀取');
 for(const bad of [null,{},[''],[' C'],['x'.repeat(33)],Array(129).fill('C')]){d.chordLibrary=bad;rejects(()=>m.validateScore(d));}rejects(()=>m.parseChordLibrary('x'.repeat(33)));
});
await test('本曲和弦庫點選立即套用，預備清單可儲存及復原',async()=>{
 $('demoBtn').click();$('tab-harmony').click();const choices=()=>[...$('chordChoices').children];assert(choices().filter(b=>b.textContent==='C').length===1,'譜上和弦未去重');assert($('chordCursorLabel').textContent.includes('C'),'沒有既有拍位提醒');const before=await capture();choices().find(b=>b.textContent==='Am').click();assert($('chordText').value==='Am','點選未填名稱');assert(choices().find(b=>b.textContent==='Am').getAttribute('aria-pressed')==='true','未標示選用和弦');const applied=await capture();assert(applied.harmonies[0].text==='Am'&&applied.harmonies[0].id===before.harmonies[0].id&&stable(applied.harmonies.slice(1))===stable(before.harmonies.slice(1)),'未按拍點立即套用或改了其他和弦');
 $('preparedChords').value='Dm7 C/E C Dm7';$('saveChordLibraryBtn').click();let d=await capture();assert(stable(d.chordLibrary)===stable(['Dm7','C/E','C']),'預備清單未保存');assert(choices().some(b=>b.textContent==='Dm7'),'預備和弦未出現');$('undoBtn').click();assert(!choices().some(b=>b.textContent==='Dm7'),'清單復原失敗');$('redoBtn').click();assert(choices().some(b=>b.textContent==='Dm7'),'清單重做失敗');
 const transfer=new w.DataTransfer();transfer.items.add(new w.File([JSON.stringify(await capture())],'library.melojianpu'));$('fileInput').files=transfer.files;await $('fileInput').onchange();assert(choices().some(b=>b.textContent==='C/E'),'重新開啟清單遺失');
});
await test('譜上和弦開啟面板，選庫更新既有和弦，保留位置與數量',async()=>{
 $('tab-melody').click();const element=doc.querySelector('#pages [data-harmony-id]'),id=element.dataset.harmonyId;const before=await capture(),old=before.harmonies.find(h=>h.id===id);element.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));assert(!$('panel-harmony').hidden,'點和弦未開啟面板');assert($('chordCursorLabel').textContent.includes('第 1 小節'),'缺少目標提示');
 [...$('chordChoices').children].find(b=>b.textContent==='Dm7').click();$('applyChordBtn').click();const after=await capture(),updated=after.harmonies.find(h=>h.id===id);assert(updated.text==='Dm7'&&updated.onset===old.onset&&updated.measureId===old.measureId&&after.harmonies.length===before.harmonies.length,'更新位置或數量錯誤');assert(stable(after.measures)===stable(before.measures),'更動旋律歌詞');
 $('preparedChords').value='';$('saveChordLibraryBtn').click();assert([...$('chordChoices').children].some(b=>b.textContent==='Dm7'),'清空預備清單移除了已用和弦');$('newBtn').click();assert(!$('chordChoices').children.length,'新曲沿用舊清單');$('tab-melody').click();
});
const failed=logs.filter(s=>s.startsWith('FAIL')).length;document.title=failed?'FAIL':'PASS';document.getElementById('results').dataset.result=failed?'fail':'pass';document.getElementById('results').textContent=`${logs.length-failed}/${logs.length} 通過\n`+logs.join('\n');

sendReport();
