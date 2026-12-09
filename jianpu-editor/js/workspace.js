// Interface preferences are independent of saved score data.
export function setupWorkspace(onResize) {
  const workspace=document.querySelector('.workspace'),divider=document.getElementById('workspaceDivider');
  const tabs=[...document.querySelectorAll('[role="tab"]')];
  const key='melo-jianpu-workspace-v1';
  let share=50;
  try{const saved=Number(localStorage.getItem(key));if(saved>=30&&saved<=70)share=saved;}catch{}
  const update=(value,persist=false)=>{
    share=Math.max(30,Math.min(70,value));
    workspace.style.setProperty('--panel-share',`${share}%`);
    divider.setAttribute('aria-valuenow',String(Math.round(share)));
    divider.setAttribute('aria-valuetext',`輸入區 ${Math.round(share)}%，譜面 ${Math.round(100-share)}%`);
    if(persist)try{localStorage.setItem(key,String(share));}catch{}
  };
  update(share);
  const activate=tab=>{const changed=tab.getAttribute('aria-selected')!=='true';for(const item of tabs){const active=item===tab;item.setAttribute('aria-selected',String(active));item.tabIndex=active?0:-1;document.getElementById(item.getAttribute('aria-controls')).hidden=!active;}if(changed)document.querySelector('.panel-scroll').scrollTop=0;};
  tabs.forEach((tab,index)=>{
    tab.onclick=()=>activate(tab);
    tab.onkeydown=event=>{
      event.stopPropagation();let next;
      if(event.key==='ArrowRight')next=(index+1)%tabs.length;
      if(event.key==='ArrowLeft')next=(index+tabs.length-1)%tabs.length;
      if(event.key==='Home')next=0;if(event.key==='End')next=tabs.length-1;
      if(next!==undefined){event.preventDefault();activate(tabs[next]);tabs[next].focus();}
    };
  });
  let dragging=false;
  divider.onpointerdown=event=>{if(event.button!==0)return;event.preventDefault();dragging=true;divider.setPointerCapture(event.pointerId);document.body.classList.add('resizing');};
  divider.onpointermove=event=>{if(!dragging)return;const box=workspace.getBoundingClientRect();update((event.clientX-box.left)/box.width*100);};
  const finish=()=>{if(!dragging)return;dragging=false;document.body.classList.remove('resizing');update(share,true);};
  divider.onpointerup=finish;divider.onpointercancel=finish;divider.onlostpointercapture=finish;
  divider.ondblclick=()=>update(50,true);
  divider.onkeydown=event=>{
    event.stopPropagation();const step=event.shiftKey?10:2;
    if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();update(event.key==='Home'?30:event.key==='End'?70:share+(event.key==='ArrowLeft'?-step:step),true);}
  };
  let resizeFrame;
  const observer=new ResizeObserver(()=>{cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(onResize);});observer.observe(document.getElementById('stage'));
}
