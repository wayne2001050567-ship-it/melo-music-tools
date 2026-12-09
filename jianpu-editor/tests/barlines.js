import {newScore,newMeasure,newNote,validateScore,copyMeasures,copyFragment,pasteFragment,clone} from '../js/model.js';
import {renderScore} from '../js/render.js';
import {pageToPng} from '../js/export.js';
const logs=[],assert=(v,m)=>{if(!v)throw Error(m);};
function test(name,run){try{run();logs.push('PASS '+name);}catch(e){logs.push('FAIL '+name+': '+e.message);}}
function fixture(){const d=newScore();d.measures=Array.from({length:4},()=>({...newMeasure(),notes:[newNote(1),newNote(2),newNote(3),newNote(4)]}));return d;}
test('舊檔缺少左線仍可讀取，保留既有右線',()=>{const d=fixture();for(const b of d.measures)delete b.leftBarline;d.measures[0].barline='repeat-start';const restored=validateScore(d);assert(restored.measures[0].leftBarline==='normal'&&restored.measures[0].barline==='repeat-start','舊記號改變');});
test('左右五種選項可存檔重開，無效左線拒絕',()=>{for(const kind of ['normal','double','final','repeat-start','repeat-end']){const d=fixture();d.measures[0].leftBarline=kind;d.measures[0].barline=kind;const restored=validateScore(JSON.parse(JSON.stringify(d)));assert(restored.measures[0].leftBarline===kind&&restored.measures[0].barline===kind,'記號遺失');}const d=fixture();d.measures[0].leftBarline='invalid';let rejected=false;try{validateScore(d);}catch{rejected=true;}assert(rejected,'接受無效資料');});
test('整小節複製與插入保留左右記號',()=>{const d=fixture();d.measures[0].leftBarline='repeat-start';d.measures[0].barline='repeat-end';const clip=copyMeasures(d,0,0);pasteFragment(d,clip,d.measures[3].id);const restored=validateScore(d);assert(restored.measures[4].leftBarline==='repeat-start'&&restored.measures[4].barline==='repeat-end','複製遺失記號');});
test('片段只有包含小節邊緣時帶入該側記號',()=>{const d=fixture(),b=d.measures[0];b.leftBarline='repeat-start';b.barline='repeat-end';const partial=copyFragment(d,b.notes[1].id,b.notes[2].id).measures[0];assert(partial.leftBarline==='normal'&&partial.barline==='normal','片段誤帶邊界');const full=copyFragment(d,b.notes[0].id,b.notes[3].id).measures[0];assert(full.leftBarline==='repeat-start'&&full.barline==='repeat-end','完整片段漏記號');});
test('曲首左反覆、共用邊界與雙向反覆正確繪製',()=>{const d=fixture();d.measures[0].leftBarline='repeat-start';d.measures[0].barline='repeat-end';d.measures[1].leftBarline='repeat-start';const p=renderScore(d,{print:true}).pages[0],boundaries=p.querySelectorAll('.measure-boundary');assert(boundaries.length===5,'邊界重複');assert(boundaries[0].querySelectorAll('circle').length===2,'曲首缺反覆');assert(boundaries[1].querySelectorAll('circle').length===4&&boundaries[1].querySelectorAll('line').length===3,'雙向反覆錯誤');});
test('相同邊界設定只繪製一次，換行仍保留左線',()=>{const d=fixture();d.measures[0].barline='repeat-start';d.measures[1].leftBarline='repeat-start';let boundaries=renderScore(d,{print:true}).pages[0].querySelectorAll('.measure-boundary');assert(boundaries[1].querySelectorAll('circle').length===2,'同一反覆重複');d.measures[0].breakAfter='line';boundaries=renderScore(d,{print:true}).pages[0].querySelectorAll('.measure-boundary');assert(boundaries[2].getAttribute('data-left')==='repeat-start','換行漏左線');});
test('畫面與列印小節線相同，不改變歌曲資料',()=>{const d=fixture();d.measures[0].leftBarline='repeat-start';const before=JSON.stringify(clone(d));const shape=print=>renderScore(d,{print}).pages[0].querySelectorAll('.measure-boundary');const a=Array.from(shape(false),n=>n.outerHTML),b=Array.from(shape(true),n=>n.outerHTML);assert(JSON.stringify(a)===JSON.stringify(b),'輸出不同');assert(JSON.stringify(d)===before,'排版修改資料');});
test('終止線在不同字級、畫面與列印中皆為左細右粗',()=>{
  for(const size of [22,28,36])for(const print of [false,true]){
    const d=fixture();d.settings.noteSize=size;d.measures.at(-1).barline='final';
    const boundary=Array.from(renderScore(d,{print}).pages[0].querySelectorAll('.measure-boundary')).at(-1);
    const strokes=Array.from(boundary.querySelectorAll('line')).sort((a,b)=>Number(a.getAttribute('x1'))-Number(b.getAttribute('x1')));
    assert(strokes.length===2&&Number(strokes[0].getAttribute('stroke-width'))<Number(strokes[1].getAttribute('stroke-width')),'終止線粗細方向反轉');
  }
});
try{
  const d=fixture();d.measures.at(-1).barline='final';
  const result=renderScore(d,{print:true}),row=result.layout[0].rows[0],spec=row.specs.at(-1);
  const bitmap=await createImageBitmap(await pageToPng(result.pages[0],2));
  try{
    const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
    const context=canvas.getContext('2d');context.drawImage(bitmap,0,0);
    const y=Math.round((row.y+6)*2),darkWidth=x=>{
      let count=0;for(let dx=-4;dx<=4;dx++)if(context.getImageData(Math.round(x*2)+dx,y,1,1).data[0]<128)count++;return count;
    };
    assert(darkWidth(spec.x+spec.width)>darkWidth(spec.x+spec.width-5),'PNG 終止線並非左細右粗');
    logs.push('PASS PNG 實際像素中的終止線為左細右粗');
  }finally{bitmap.close();}
}catch(error){logs.push('FAIL PNG 終止線方向：'+error.message);}
document.getElementById('results').textContent=logs.join('\n');document.title=logs.some(l=>l.startsWith('FAIL'))?'FAIL':'PASS';
const proof=fixture();proof.meta.title='左右小節線檢查譜';proof.measures[0].leftBarline='repeat-start';proof.measures[0].barline='repeat-end';proof.measures[1].leftBarline='repeat-start';proof.measures[2].breakAfter='line';proof.measures[3].leftBarline='repeat-start';proof.measures[3].barline='final';document.getElementById('proof').append(...renderScore(proof,{print:true}).pages);
