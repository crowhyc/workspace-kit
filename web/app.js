'use strict';
(() => {
  const k=WorkspaceKit,$=id=>document.getElementById(id);
  let active=k.DEFAULT_SCENE,timer,rev=0,serial=0;
  const drafts=Object.create(null);
  function message(s,error=false){
    clearTimeout(timer);$('toast').className=error?'error':'';
    $('toast').textContent=s;$('toast').hidden=false;
    timer=setTimeout(()=>$('toast').hidden=true,4600);
  }
  const fields=['role','task','source','style'];
  function read() {return Object.fromEntries(fields.map(key=>[key,$(key).value.replace(/\s+/g,' ').trim()]));}
  const current=()=>k.profile(active,read());
  function preview(){
    const i=++rev;
    $('title').textContent=k.scenes[active].label+'工作底稿';
    $('files').textContent='';$('filecount').textContent='查看将生成的文件';
    try{
      const p=current();$('prompt').textContent=k.prompt(p);
      k.generate(p).then(files=>{
        if(i!==rev)return;
        $('filecount').textContent='查看将生成的 '+Object.keys(files).length+' 个文件';
        $('files').textContent=Object.keys(files).sort().join('\n');
      }).catch(err=>{if(i===rev)$('files').textContent=err.message;});
    }catch{$('prompt').textContent='请填好任务、依据、角色和写法，预览会在这里更新。';}
  }
  function select(id){
    active=id;
    $('taskLabel').textContent=id===k.DEFAULT_SCENE?'这里长期管理什么工作？':'这次要给谁交付什么？';
    for(const key of fields) $(key).value=(drafts[id]||k.scenes[id])[key];
    for(const b of $('choices').children)b.setAttribute('aria-pressed',String(b.dataset.id===id));
    preview();
  }
  for(const [id,s] of Object.entries(k.scenes)){
    const b=document.createElement('button');b.dataset.id=id;b.textContent=s.label;
    b.onclick=()=>{drafts[active]=read();select(id);};
    $('choices').appendChild(b);
  }
  for(const key of fields)$(key).oninput=preview;
  select(active);
  function tab(make){
    $('make').hidden=!make;$('audit').hidden=make;
    $('makeTab').setAttribute('aria-pressed',String(make));$('auditTab').setAttribute('aria-pressed',String(!make));
  }
  $('makeTab').onclick=()=>tab(true);$('auditTab').onclick=()=>tab(false);
  $('copy').onclick=async()=>{
    try {
      const t=k.prompt(current());
      try {await navigator.clipboard.writeText(t);message('已复制。请把提示词和材料位置一起发给 AI。');}
      catch{
        const range=document.createRange();range.selectNodeContents($('prompt'));
        const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);
        message('已选中提示词，请按 Ctrl+C 或 ⌘C 复制。');
      }
    }catch(err){message(err.message,true);}
  };
  $('download').onclick=async()=>{
    $('download').disabled=true;
    try{
      const p=current();const files=await k.generate(p);
      const url=URL.createObjectURL(packWorkspace(files)),a=document.createElement('a');
      a.href=url;a.download='my-workspace-'+p.scene+'.zip';
      document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      message('ZIP 已生成。解压后打开「第一次使用.md」。');
    }catch(err){message(err.message,true);}finally{$('download').disabled=false;}
  };
  $('folder').onchange=async ev=>{
    const i=++serial, out=$('auditoutput'),files=Array.from(ev.target.files);
    if(!files.length){out.textContent='目录为空或未选择目录。';return;}
    out.textContent='正在本地检查…';
    try {
      k.assert(files.length<=10000,'文件太多，请只选择工作空间根目录。');
      const m=Object.create(null),skipped=[];
      let total=0,base='';
      for (const f of files) {
        if(i!==serial)return;
        const n=f.webkitRelativePath.split('/').slice(1).join('/');
        if(n.startsWith('workspace-backups/') || ['.DS_Store','Thumbs.db','desktop.ini'].includes(f.name))continue;
        if(!k.safeName(n)||f.size>32*1024*1024||total+f.size>256*1024*1024){skipped.push(n);continue;}
        total+=f.size;
        m[n]=await k.digest(await f.arrayBuffer());
        if(n===k.BASE)base=await f.text();
      }
      const a=await k.audit(m,base,skipped);
      if(i!==serial)return;
      out.textContent=a.mode==='inventory'?[a.note,'已看到 '+a.files.length+' 个文件，跳过 '+skipped.length+' 项。',...a.files].join('\n'):
        ['任务　'+a.profile.task,...Object.entries(k.labels).map(([q,t])=>t+'　'+a[q].length+(a[q].length?'\n'+a[q].join('\n'):''))].join('\n\n');
    }catch(err){if(i===serial)out.textContent='检查未完成。'+err.message;}
    finally{ev.target.value='';}
  };
})();
