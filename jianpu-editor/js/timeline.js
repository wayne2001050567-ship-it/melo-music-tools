import {beatTicks,expectedTicks} from './model.js';

// UI cursors share musical time; they never own notes or harmony objects.
export function normalizeCursor(doc,cursor,{allowEnd=false}={}){
  const bar=doc.measures.find(b=>b.id===cursor?.measureId)||doc.measures[0];
  const max=expectedTicks(doc,bar)-(allowEnd?0:1);
  return {measureId:bar.id,onset:Math.max(0,Math.min(max,Number.isInteger(cursor?.onset)?cursor.onset:0))};
}
export function parseBeatFraction(value){
  const source=String(value).trim();if(source.length>32)throw new Error('拍值過長。');let numerator,denominator;
  if(/^\d+\/\d+$/.test(source)){const parts=source.split('/');numerator=BigInt(parts[0]);denominator=BigInt(parts[1]);}
  else if(/^\d+(?:\.\d+)?$/.test(source)){const [whole,part='']=source.split('.');denominator=10n**BigInt(part.length);numerator=BigInt(whole)*denominator+BigInt(part||'0');}
  else throw new Error('請輸入正分數拍值，例如 1/4、1/3、1/2、2/3、1 或 2。');
  if(numerator<=0n||denominator<=0n||numerator>1000000n||denominator>1000000n)throw new Error('移動間隔需為合理的正拍數。');
  return {numerator,denominator};
}
export function stepTicks(doc,cursor,step){
  const bar=doc.measures.find(b=>b.id===cursor.measureId)||doc.measures[0];
  const value=step.kind==='half'?'1/2':step.kind==='beat'?'1':step.kind==='two'?'2':step.fraction;
  const {numerator,denominator}=parseBeatFraction(value),amount=BigInt(beatTicks(doc,bar))*numerator;
  if(amount%denominator!==0n)throw new Error('這個拍值無法精確定位，請使用可整除的分數拍。');
  const ticks=Number(amount/denominator);if(ticks>57600)throw new Error('移動間隔過大。');return ticks;
}
export function adjacentMeasure(doc,cursor,direction,{start=false}={}){
  const current=normalizeCursor(doc,cursor),index=doc.measures.findIndex(b=>b.id===current.measureId),target=doc.measures[index+direction];
  if(!target)return current;
  return {measureId:target.id,onset:start||current.onset>=expectedTicks(doc,target)?0:current.onset};
}
export function moveTime(doc,cursor,direction,step){
  const current=normalizeCursor(doc,cursor);
  if(step.kind==='measure')return adjacentMeasure(doc,current,direction);
  // Consume logical big beats across meter changes, using exact rational arithmetic.
  stepTicks(doc,current,step);
  const fraction=step.kind==='half'?'1/2':step.kind==='beat'?'1':step.kind==='two'?'2':step.fraction;
  let {numerator:n,denominator:d}=parseBeatFraction(fraction),index=doc.measures.findIndex(b=>b.id===current.measureId),onset=current.onset;
  const reduce=()=>{let a=n,b=d;while(b){const r=a%b;a=b;b=r;}n/=a;d/=a;};
  while(n>0n){
    if(direction<0&&onset===0){if(index===0)return current;index--;onset=expectedTicks(doc,doc.measures[index]);}
    const bar=doc.measures[index],beat=BigInt(beatTicks(doc,bar)),available=BigInt(direction>0?expectedTicks(doc,bar)-onset:onset);
    if(n*beat<=available*d){
      if(n*beat%d!==0n)throw new Error('跨拍號後無法精確保留這個分數拍點，請選共同拍點。');
      onset+=direction*Number(n*beat/d);
      if(onset===expectedTicks(doc,bar)){if(index===doc.measures.length-1)return current;index++;onset=0;}
      return {measureId:doc.measures[index].id,onset};
    }
    n=n*beat-available*d;d*=beat;reduce();
    if(direction>0){if(index===doc.measures.length-1)return current;index++;onset=0;}else onset=0;
  }
  return {measureId:doc.measures[index].id,onset};
}

export function fractionLabel(numerator,denominator){
  let a=numerator,b=denominator;while(b){const r=a%b;a=b;b=r;}return denominator/a===1?String(numerator/a):`${numerator/a}/${denominator/a}`;
}
export function cursorLabel(doc,cursor){
  const current=normalizeCursor(doc,cursor),bar=doc.measures.find(b=>b.id===current.measureId),beat=beatTicks(doc,bar);
  const whole=Math.floor(current.onset/beat),rest=current.onset%beat;
  return `第 ${doc.measures.indexOf(bar)+1} 小節 · 第 ${whole+1} 大拍${rest?`＋${fractionLabel(rest,beat)} 拍`:''}`;
}
