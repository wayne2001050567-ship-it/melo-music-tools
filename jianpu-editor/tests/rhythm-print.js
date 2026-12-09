import {rhythmDemo,uid,validateScore} from '../js/model.js';
import {renderScore} from '../js/render.js';
const compound=new URLSearchParams(location.search).has('compound'),d=rhythmDemo(compound);
d.measures[3].breakAfter='page';
d.spans.push({id:uid(),type:'slur',start:d.measures[2].notes[0].id,end:d.measures[4].notes[1].id});
d.harmonies.push({id:uid(),measureId:d.measures[0].id,onset:compound?48:16,text:'G/B'});
validateScore(d);document.getElementById('proof').append(...renderScore(d,{print:true}).pages);
