// Run in a disposable browser profile; this suite writes sample drafts.
import * as m from '../js/model.js';
import {renderScore,layoutScore,beamLevels,lowDotY} from '../js/render.js';
import {TripletEntry} from '../js/entry.js';
import {pageToPng} from '../js/export.js';
const logs=[],errors=[],out=document.getElementById('results');
const stable=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
const assert=(ok,message)=>{if(!ok)throw new Error(message);};
const test=async(name,fn)=>{try{await fn();logs.push('PASS '+name);}catch(e){logs.push('FAIL '+name+': '+e.message);}out.textContent=logs.join('\n');};
const rejects=fn=>{let rejected=false;try{fn();}catch{rejected=true;}assert(rejected,'應拒絕無效操作');};
const settle=(ms=70)=>new Promise(r=>setTimeout(r,ms));
await test('模型：全部拍號的整數容量、大拍分組、三十二分與附點',()=>{
 for(const [beats,unit,cap,big] of [[2,4,96,2],[3,4,144,3],[4,4,192,4],[6,8,144,2],[9,8,216,3],[12,8,288,4]]){const d=m.newScore();d.meta.beats=beats;d.meta.beatUnit=unit;m.validateScore(d);assert(m.capacity(d)===cap&&m.beatCount(d)===big,'容量或大拍數錯誤');}
 assert(m.ticks(m.newNote(1,{value:32}))===6&&m.ticks(m.newNote(1,{value:32,dotted:true}))===9,'三十二分精度錯誤');
 const d=m.newScore();for(let i=0;i<4;i++)m.insertRhythm(d,d.measures[0].id,d.measures[0].notes.at(-1)?.id,'triplet8');assert(m.total(d.measures[0])===192,'三連音不是整數四拍');
});
await test('模型：v1／v2 升級不更動來源，保留 IDs、和弦庫與群組',async()=>{
 const v1=await(await fetch('fixtures/legacy-v1.melojianpu')).json(),snapshot=stable(v1),up=m.validateScore(v1);assert(up.version===m.VERSION&&up.harmonies[0].onset===72&&stable(v1)===snapshot,'v1 遷移錯誤');
 const v2=m.rhythmDemo(false);v2.version=2;v2.chordLibrary=['F#m7'];v2.measures.forEach(b=>{delete b.meter;delete b.pickupTicks;});v2.tuplets.forEach(g=>{delete g.actual;delete g.normal;});const before=stable(v2),v3=m.validateScore(v2);assert(stable(v2)===before&&v3.chordLibrary[0]==='F#m7'&&v3.measures[0].notes[0].id===v2.measures[0].notes[0].id,'v2 遷移遺失內容');assert(v3.tuplets.every(g=>g.actual===3&&g.normal===2),'比例資訊遺失');assert(stable(v3)===stable(m.validateScore(v3)),'v3 非完整往返');
});
const frame=document.getElementById('app');await new Promise(r=>{frame.onload=r;frame.src='../';});
const w=frame.contentWindow,doc=w.document,$=id=>doc.getElementById(id);
w.confirm=()=>true;
// Existing download-capture tests exercise the unsupported-browser fallback.
w.showOpenFilePicker=undefined;w.showSaveFilePicker=undefined;w.addEventListener('error',e=>errors.push(e.message));w.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
let blob=null,printCalls=0;const createUrl=w.URL.createObjectURL.bind(w.URL);w.URL.createObjectURL=b=>{if(b.type==='application/json')blob=b;return createUrl(b);};w.HTMLAnchorElement.prototype.click=function(){};
w.print=()=>{printCalls++;w.dispatchEvent(new w.Event('beforeprint'));};
const key=(value,options={},target=$('pages'))=>{const event=new w.KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true,...options});target.dispatchEvent(event);target.dispatchEvent(new w.KeyboardEvent('keyup',{key:value,bubbles:true,...options}));return event;};
const sequence=keys=>keys.forEach(k=>key(k));
const change=(id,value)=>{const el=$(id);if(el.type==='checkbox')el.checked=value;else el.value=value;el.dispatchEvent(new w.Event('change',{bubbles:true}));};
const capture=async()=>{blob=null;$('saveBtn').click();assert(blob,'未產生專案下載');return JSON.parse(await blob.text());};
const fresh=()=>{if(!$('exitEntryBtn').hidden){key('Escape');if($('pendingDialog').open)$('discardPendingBtn').click();}$('newBtn').click();$('tab-melody').click();change('inputMode','insert');change('duration',4);change('octave',0);change('accidental','');change('dotted',false);change('autoBars',true);$('pages').focus();};
const notes=()=>[...$('pages').querySelectorAll('[data-note-id]')];
const clickNote=index=>notes()[index].dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
const groups=()=>[...$('pages').querySelectorAll('[data-tuplet-id]')];
await test('A：Shift+U 快速輸入十二音，四組剛好填滿 4/4 並自動進下小節',async()=>{
 fresh();key('U',{shiftKey:true});sequence(['1','2','3','4','5','6','7','1','2','3','4','5']);assert(groups().length===4&&$('entryStatus').textContent.includes('持續'),'未持續建立四組');key('1');assert($('entryStatus').textContent.includes('1/3'),'未顯示進度');key('2');key('3');let d=await capture();assert(d.measures.length===2&&d.measures[0].notes.length===12&&m.total(d.measures[0])===192&&m.total(d.measures[1])===48,'拍數或自動小節錯誤');assert(d.tuplets.length===5,'群組數錯誤');
});
await test('B：兩個四分、一組八分三連音、兩個八分剛好四拍',async()=>{
 fresh();sequence(['e','1','2','u','3','4','5','r','6','7']);const d=await capture();assert(d.measures.length===1&&d.tuplets.length===1&&m.total(d.measures[0])===192,'混合節奏拍數錯誤');assert(d.measures[0].notes.map(n=>m.ticks(n)).join(',')==='48,48,16,16,16,24,24','各音時值錯誤');
});
await test('C：U 1 − 2、U 1 2 − 正確渲染長短、短長',async()=>{
 for(const [keys,values] of [[['u','1','-','2'],[4,8]],[['u','1','2','-'],[8,4]]]){fresh();sequence(keys);const d=await capture(),b=d.measures[0];assert(b.notes.length===2&&b.notes.map(n=>n.value).join()===values.join()&&m.total(b)===48,'長短時值錯誤');assert(groups().length===1,'缺三連音標記');const svg=renderScore(d,{print:true}).pages[0];assert(svg.querySelectorAll('.rhythm-beam').length===1,'長音錯誤繪製八分線');}
 fresh();sequence(['u','1','-','-']);const d=await capture();assert(m.total(d.measures[0])===48&&d.measures[0].notes.length===1,'三單位長音錯誤');m.validateScore(d);const marker=groups()[0],white=marker.querySelector('rect'),lines=marker.querySelectorAll('line');assert(Number(lines[0].getAttribute('x1'))<Number(white.getAttribute('x'))&&Number(lines[3].getAttribute('x1'))>Number(white.getAttribute('x'))+Number(white.getAttribute('width')),'單音滿三單位的括號被數字底色遮住');
});
await test('D：三連音包含休止符、八度、升降／還原記號',async()=>{
 fresh();sequence(['u','d','f','1','a','g','0','h','3']);const d=await capture(),n=d.measures[0].notes;assert(n[0].octave===1&&n[0].accidental==='#','高升音遺失');assert(n[1].degree===0&&n[1].octave===0&&n[1].accidental==='','休止符帶音高記號');assert(n[2].octave===-1&&n[2].accidental==='n'&&m.total(d.measures[0])===48,'低還原音錯誤');
});
await test('混合三連音含延音線與圓滑線，錯誤同音連線不吞單位',async()=>{
 fresh();sequence(['u','1','z','2']);assert($('status').classList.contains('error')&&$('entryStatus').textContent.includes('1/3'),'錯音延音線未擋');sequence(['1','3']);let d=await capture();assert(d.spans.some(s=>s.type==='tie'),'群組延音線遺失');fresh();sequence(['u','1','x','3','5']);d=await capture();assert(d.spans.some(s=>s.type==='slur'),'圓滑線遺失');
});
await test('E：群組選取、複製、貼上、Cmd+D、刪除、復原重做',async()=>{
 fresh();sequence(['u','1','2','3']);groups()[0].dispatchEvent(new w.MouseEvent('click',{bubbles:true}));key('c',{ctrlKey:true});key('v',{ctrlKey:true});let d=await capture();assert(d.tuplets.length===2&&new Set(d.tuplets.map(g=>g.id)).size===2,'貼上群組 ID 錯誤');key('d',{metaKey:true});d=await capture();assert(d.tuplets.length===3,'Cmd+D 未複製插入');key('Backspace');assert((await capture()).tuplets.length===2,'整組刪除失敗');key('z',{ctrlKey:true});assert((await capture()).tuplets.length===3,'復原失敗');key('z',{ctrlKey:true,shiftKey:true});assert((await capture()).tuplets.length===2,'重做失敗');
});
for(const [label,count,cap,big] of [['6/8',6,144,2],['9/8',9,216,3],['12/8',12,288,4]])await test(`${label==='6/8'?'F':label==='12/8'?'G':'複合拍'}：${label} 普通八分音符自然三分，不標 3`,async()=>{
 fresh();change('beats',label);key('r');for(let i=0;i<count;i++)key(String(i%7+1));const d=await capture();assert(d.measures.length===1&&m.total(d.measures[0])===cap&&!d.tuplets.length,'複合拍拍數錯誤');assert(!groups().length&&$('pages').querySelectorAll('.rhythm-beam[data-level="1"]').length===big,'自然分組錯誤');
});
await test('H：4/4 → 6/8 → 4/4，中途拍號、和弦位置與節奏分組',async()=>{
 fresh();sequence(['e','1','2','3','4','b']);change('measureMeter','6/8');sequence(['r','1','2','3','4','5','6','b']);change('measureMeter','4/4');sequence(['e','1','2','3','4']);const d=await capture();assert(d.measures.map(b=>m.capacity(d,b)).join()==='192,144,192','有效拍號計算錯誤');assert(d.measures.every(b=>m.total(b)===m.expectedTicks(d,b)),'中途換拍號未滿拍');assert($('pages').querySelectorAll('.meter-change').length===2,'譜面缺中途拍號');assert(d.measures[1].meter.beats===6&&d.measures[2].meter.beats===4,'未儲存變拍號');
 const fragment=m.copyMeasures(d,1,2);m.pasteFragment(d,fragment,d.measures[0].id);assert(m.meterLabel(d,d.measures[3])==='6/8','貼上改變原後續拍號');m.validateScore(d);
});
await test('弱起：容量精確、自動換小節、正常小節不繼承弱起',async()=>{
 fresh();change('pickupBeats',1);sequence(['e','1','2']);const d=await capture();assert(d.measures.length===2&&m.expectedTicks(d,d.measures[0])===48&&m.total(d.measures[0])===48&&d.measures[1].pickupTicks===null,'弱起或繼承錯誤');assert($('pages').querySelector('.meter-change').textContent.includes('弱起'),'缺弱起提示');
});
await test('I：儲存重新載入、PDF 列印座標、PNG 保留群組與中途拍號',async()=>{
 fresh();sequence(['u','1','2','3','b']);change('measureMeter','6/8');sequence(['r','1','2','3','4','5','6']);const saved=await capture();const transfer=new w.DataTransfer();transfer.items.add(new w.File([JSON.stringify(saved)],'v3.melojianpu'));$('fileInput').files=transfer.files;await $('fileInput').onchange();assert(stable(saved)===stable(await capture()),'重新載入不相同');
 $('printBtn').click();await settle();assert(printCalls>0&&$('printPages').querySelector('[data-tuplet-id]')&&$('printPages').querySelector('.meter-change'),'列印遺失記號');
 const clean=renderScore(saved,{print:true}),screen=renderScore(saved);const paths=result=>result.pages.map(p=>[...p.querySelectorAll('[data-tuplet-id],.rhythm-beam,.meter-change,[data-span-id]')].map(n=>n.outerHTML));assert(stable(paths(clean))===stable(paths(screen)),'畫面與列印音樂符號座標不同');const image=await pageToPng(clean.pages[0],2);assert(image.size>10000,'PNG 空白');
});
await test('J：未完成組退出、切時值、儲存與 Backspace／復原不丟輸入',async()=>{
 fresh();sequence(['t','u','1']);assert($('entryStatus').textContent.includes('1/3')&&notes().length===0,'半組寫入樂譜');key('Escape');assert($('pendingDialog').open,'Esc 未詢問');$('keepPendingBtn').click();assert($('entryStatus').textContent.includes('1/3'),'繼續補完丟進度');key('2');key('Backspace');assert($('entryStatus').textContent.includes('1/3'),'刪除未退回');key('z',{ctrlKey:true});assert($('entryStatus').textContent.includes('0/3'),'復原未退回單位');
 key('1');key('e');assert($('pendingDialog').open,'切時值未詢問');$('discardPendingBtn').click();assert($('entryStatus').textContent.includes('4 分音符')&&notes().length===0,'取消後時值或內容錯誤');
 sequence(['u','1']);blob=null;key('s',{ctrlKey:true});assert($('pendingDialog').open&&!blob,'半組直接存檔');$('discardPendingBtn').click();assert(blob&&JSON.parse(await blob.text()).tuplets.length===0,'取消存檔錯誤');
});
await test('單次完成與持續退出恢復原模式、時值及附點',async()=>{
 fresh();sequence(['t','.','u','1','2','3']);assert($('inputMode').value==='insert'&&$('entryStatus').textContent.includes('16 分音符')&&$('entryStatus').textContent.includes('附點'),'單次未還原');key('4');let d=await capture();assert(d.measures[0].notes.at(-1).value===16&&d.measures[0].notes.at(-1).dotted,'還原後時值錯誤');
 fresh();key('U',{shiftKey:true});sequence(['1','2','3']);key('Escape');assert($('entryStatus').textContent.includes('4 分音符')&&$('continuousTripletBtn').getAttribute('aria-pressed')==='false','持續未退出還原');
});
await test('自動小節關閉、未寫入滿組重試與既存和弦骨架',async()=>{
 fresh();sequence(['e','1','2','3','4']);change('autoBars',false);sequence(['u','1','2','3']);assert($('entryStatus').textContent.includes('3/3')&&notes().length===4&&!$('retryEntryBtn').hidden,'容量不足吞組');change('autoBars',true);$('retryEntryBtn').click();const d=await capture();assert(d.measures.length===2&&d.tuplets.length===1&&m.total(d.measures[1])===48,'重試失敗');
 fresh();$('addBarBtn').click();$('tab-harmony').click();$('chordText').value='F';$('chordBeat').value=1;$('applyChordBtn').click();const element=$('pages').querySelector('[data-bar-id]');element.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));$('modeMelody').click();sequence(['e','1','2','3','4','5']);const song=await capture();assert(song.measures.length===2&&song.measures[1].notes.length===1&&song.harmonies.length===1,'未沿既存和弦小節輸入');
});
await test('快捷鍵：Q–Y、附點、普通減號與跨小節延音線',async()=>{
 fresh();for(const [k,v] of Object.entries({q:1,w:2,e:4,r:8,t:16,y:32})){key(k);assert(Number($('duration').value)===v,'時值快捷鍵錯誤 '+k);}
 sequence(['y','.','1']);let d=await capture();assert(m.ticks(d.measures[0].notes[0])===9&&beamLevels(d.measures[0].notes[0])===3,'附點三十二分錯誤');assert($('pages').querySelectorAll('.rhythm-beam').length===3,'缺第三層節奏線');
 fresh();sequence(['e','1','-']);d=await capture();assert(d.measures[0].notes[0].value===2&&m.total(d.measures[0])===96,'普通減號未延四分拍');
 fresh();sequence(['q','1','-']);d=await capture();assert(d.measures.length===2&&d.spans.some(s=>s.type==='tie')&&m.total(d.measures[0])===192&&m.total(d.measures[1])===48,'跨小節延長錯誤');
});
await test('快捷鍵：四方向與 Shift 多選、B／Shift+B、Enter 譜行',async()=>{
 fresh();sequence(['e','1','2','3','4','b','1','2','3','4']);key('B',{shiftKey:true});let d=await capture();assert(d.measures[1].barline==='double','雙小節線錯誤');key('Enter');d=await capture();assert(d.measures[2].breakAfter==='line'&&d.measures.length===4,'新增譜行錯誤');
 $('demoBtn').click();$('tab-melody').click();clickNote(0);const first=notes()[0].dataset.noteId;key('ArrowDown',{shiftKey:true});assert($('rangeLabel').textContent!=='未選取片段','上下多選失敗');key('ArrowUp');assert($('pages').querySelector('.selected').dataset.noteId===first,'上下游標未返回');key('ArrowRight',{shiftKey:true});assert($('rangeLabel').textContent==='已選 2 音','左右多選失敗');
});
await test('快捷鍵：C 和弦、V 連續歌詞、Esc 與中文文字安全',async()=>{
 fresh();sequence(['e','1','2']);clickNote(0);key('c');assert($('modeChord').getAttribute('aria-pressed')==='true'&&doc.activeElement===$('pages')&&!$('panel-harmony').hidden,'C 未進和弦模式');$('chordText').value='G7';key('Enter',{},$('chordText'));let d=await capture();assert(d.harmonies[0].text==='G7','Enter 未加和弦');key('Enter');assert($('chordText').value==='G7'&&$('applyChordBtn').textContent==='套用','未辨識游標現有和弦');key('Escape',{},$('chordText'));key('v');assert(doc.activeElement===$('lyric1')&&!$('panel-melody').hidden,'V 未進歌詞');$('lyric1').value='你';key('Enter',{},$('lyric1'));$('lyric1').value='好';key('Escape',{},$('lyric1'));d=await capture();assert(d.measures[0].notes.map(n=>n.lyrics[0]).join('')==='你好','歌詞前進或 Esc 未提交');
 change('continuousLyrics',false);const before=stable(d);for(const id of ['title','lyric1','chordText','preparedChords']){const field=$(id);for(const k of ['1','u','q','z','b','Enter']){const e=key(k,{},field);assert(!e.defaultPrevented,'攔截文字按鍵 '+id+'/'+k);}}assert(stable(await capture())===before,'文字快捷鍵改譜');
 const modeBefore=$('entryStatus').textContent;key('1',{isComposing:true});key('u',{keyCode:229});w.dispatchEvent(new w.CompositionEvent('compositionstart'));sequence(['1','u','q']);w.dispatchEvent(new w.CompositionEvent('compositionend'));assert($('entryStatus').textContent===modeBefore,'組字期間啟動特殊模式');assert(stable(await capture())===before,'中文組字觸發打譜');
});
await test('快捷鍵：保留瀏覽器組合、文字原生復原、連按不漏重複及長按保護',async()=>{
 fresh();for(const [k,opts] of [['f',{ctrlKey:true}],['l',{metaKey:true}],['d',{metaKey:true}],['z',{ctrlKey:true}]]){const target=k==='z'?$('lyric1'):$('pages');assert(!key(k,opts,target).defaultPrevented,'攔截無選取或文字瀏覽器快捷鍵');}
 key('r');for(let i=0;i<32;i++)key(String(i%7+1));const d=await capture();assert(m.allNotes(d).length===32&&d.measures.length===4,'快速連打漏音或重複');const before=stable(d);key('1',{repeat:true});assert(stable(await capture())===before,'長按重複新增');
});
await test('未完成三連音的滑鼠切換、譜面選取與列印保護',async()=>{
 fresh();sequence(['e','1','u','2']);$('tab-harmony').click();assert($('pendingDialog').open,'滑鼠頁籤未保護');$('keepPendingBtn').click();notes()[0].dispatchEvent(new w.MouseEvent('click',{bubbles:true}));assert($('pendingDialog').open,'點譜未保護');$('keepPendingBtn').click();
 const count=printCalls;$('printBtn').click();assert($('pendingDialog').open&&printCalls===count,'半組列印未保護');$('keepPendingBtn').click();w.dispatchEvent(new w.Event('beforeprint'));assert($('printPages').textContent.includes('尚未完成'),'瀏覽器選單列印未顯示未完成提示');key('Escape');$('discardPendingBtn').click();assert((await capture()).measures[0].notes.length===1,'取消本組刪掉原音符');
});
await test('排版：密集三十二分、高低兩八度、群組完整、弧線／和弦／歌詞分離',()=>{
 const d=m.rhythmDemo(false);d.settings.noteSize=36;d.settings.lyricSize=24;d.measures.forEach(b=>b.notes.forEach((n,i)=>{n.octave=i%2?2:-2;n.accidental=i%3?'#':'b';n.lyrics=['微','光'];}));
 m.addSpan(d,'slur',d.measures[0].notes[0].id,d.measures[1].notes.at(-1).id);const pages=layoutScore(d);
 for(const p of pages)for(const [i,row] of p.rows.entries()){assert(row.y+row.top>=64&&row.y+row.bottom<=1079,'譜行越界');if(i)assert(row.y+row.top>p.rows[i-1].y+p.rows[i-1].bottom,'行重疊');for(const arc of row.arcSegments)assert(row.chordOffset+7<arc.offset-arc.h,'和弦弧線重疊');for(const spec of row.specs)for(const n of spec.bar.notes)if(n.octave<0)assert(row.lyricY[0]-24*.8>(lowDotY(n)+6+2)*36/28,'歌詞碰低點');}
 const result=renderScore(d,{print:true});assert(result.pages.every(p=>!p.outerHTML.includes('NaN')),'非數值座標');assert(result.pages.reduce((sum,p)=>sum+p.querySelectorAll('[data-tuplet-id]').length,0)===d.tuplets.length,'群組跨行拆散或遺失');
});
await test('K：調號只標示不移調；既有和弦庫、小節剪貼與乾淨輸出資料保留',async()=>{
 fresh();sequence(['e','1','2']);$('tab-details').click();change('key','D');$('tab-harmony').click();$('preparedChords').value='C Am F G';$('saveChordLibraryBtn').click();$('chordText').value='Am';$('applyChordBtn').click();let d=await capture();assert(d.meta.key==='D'&&d.measures[0].notes[0].degree===1&&d.harmonies[0].text==='Am'&&d.chordLibrary.length===4,'既有功能被更動');$('copyBarFrom').value=1;$('copyBarTo').value=1;$('copyMeasuresBtn').click();$('pasteMeasuresBtn').click();d=await capture();assert(d.measures.length===2&&d.harmonies.length===2,'小節剪貼回歸失敗');assert(!renderScore(d,{print:true}).pages[0].querySelector('.selected,.editor-only'),'匯出含選取框');
});
await test('變拍號失敗不遺失和弦，完整貼上不額外強制逐小節換行',async()=>{
 fresh();$('tab-harmony').click();$('chordText').value='G';$('chordBeat').value=4;$('chordPart').value=0;$('applyChordBtn').click();const before=await capture();change('measureMeter','6/8');assert($('status').classList.contains('error')&&stable(before)===stable(await capture()),'變拍號失敗仍更動資料');
 const d=m.demoScore(),fragment=m.copyMeasures(d,0,3);m.pasteFragment(d,fragment,d.measures.at(-1).id);const rows=layoutScore(d).flatMap(p=>p.rows);assert(rows.some(r=>r.specs.length>1&&r.specs.some(s=>s.bar.id===d.measures[8].id)),'貼上每小節都強制換行');
});
await test('比例擴充與資料防護：四分／十六分三連音、未來版本與損壞拍號',()=>{
 for(const unit of [4,16]){const d=m.newScore(),notes=[1,2,3].map(degree=>m.newNote(degree,{value:unit}));d.measures[0].notes=notes;m.makeTuplet(d,notes[0].id,notes[2].id,unit);m.validateScore(d);assert(m.total(d.measures[0])===m.PPQ*8/unit,'擴充比例時值錯誤');}
 const initial=m.newScore();initial.measures[0].meter={beats:6,beatUnit:8};const initialPage=renderScore(initial,{print:true}).pages[0];assert([...initialPage.querySelectorAll('text')].some(t=>t.textContent.includes('1 = C')&&t.textContent.includes('6/8')),'首頁未使用首小節有效拍號');
 for(const edit of [d=>d.version=m.VERSION+1,d=>d.measures[0].meter={beats:5,beatUnit:8},d=>d.measures[0].pickupTicks=.5,d=>d.tuplets[0].actual=5]){const d=m.rhythmDemo(false);edit(d);rejects(()=>m.validateScore(d));}
});
await test('保留 Ctrl+Shift／Alt 瀏覽器組合，不誤攔截書籤與開發工具',()=>{
 fresh();sequence(['e','1']);for(const [k,options] of [['d',{ctrlKey:true,shiftKey:true}],['c',{ctrlKey:true,shiftKey:true}],['s',{metaKey:true,shiftKey:true}],['s',{ctrlKey:true,altKey:true}]])assert(!key(k,options).defaultPrevented,'攔截未配置組合 '+k);
});
await test('瀏覽器無未處理錯誤',()=>assert(!errors.length,errors.join('; ')));
const failed=logs.filter(s=>s.startsWith('FAIL')).length;out.dataset.result=failed?'fail':'pass';out.textContent=`${logs.length-failed}/${logs.length} 通過\n`+logs.join('\n');document.title=failed?'FAIL':'PASS';
if(new URLSearchParams(location.search).has('report'))await fetch('/__qa_results',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({logs,done:true})});
