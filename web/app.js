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
  function preview(justSelected=false){
    const i=++rev;
    $('title').textContent=k.guide[active][0]+' · 下面是可以发给 AI 的话';
    $('where').textContent='文件名是 my-workspace-'+active+'.zip，保存位置由浏览器决定。';
    $('prompt').className='';
    $('files').textContent='';$('filecount').textContent='查看文件清单';
    try{
      const p=current();$('prompt').textContent=k.workPrompt(p);
      k.generate(p).then(files=>{
        if(i!==rev)return;
        $('filecount').textContent='查看全部 '+Object.keys(files).length+' 个文件';
        $('files').textContent=Object.keys(files).sort().join('\n');
      }).catch(err=>{if(i===rev)$('files').textContent=err.message;});
    }catch(err){
      if(justSelected && active==='custom' && !$('task').value){
        $('prompt').textContent='先写一句任务，写好就能在这里核对。也可以选「通用空间」，直接用现成的建议。';
        return;
      }
      $('prompt').className='error';
      const vals=read(),empty=fields.find(key=>!vals[key]);
      const fallback=empty&&k.scenes[active][empty];
      $('prompt').textContent=(empty&&empty!=='task'?'展开「按需调整判断依据、角色和写法」。':'')+err.message+(fallback?' 也可以填回「'+fallback+'」。':'');
    }
  }
  function select(id){
    active=id;
    const [, ,question,example,weak]=k.guide[id];
    $('taskLabel').textContent=question;
    $('taskUse').textContent=(id==='custom'?'这一项要自己写。':'可以保留原文。')+'这句话会写进工作空间，告诉 AI 要帮你做什么。最多 400 个字符。';
    $('taskExample').textContent='「'+example+'」比「'+weak+'」更清楚。';
    $('task').placeholder=example;
    for(const key of fields) $(key).value=(drafts[id]||k.scenes[id])[key];
    for(const b of $('choices').children)b.setAttribute('aria-pressed',String(b.dataset.id===id));
    preview(true);
  }
  for(const id of Object.keys(k.scenes)){
    const b=document.createElement('button');b.dataset.id=id;b.textContent=k.guide[id].slice(0,2).join('\n');
    b.onclick=()=>{drafts[active]=read();select(id);};
    $('choices').appendChild(b);
  }
  for(const key of fields)$(key).oninput=()=>preview();
  select(active);
  function tab(make){
    $('make').hidden=!make;$('audit').hidden=make;
    $('makeTab').setAttribute('aria-pressed',String(make));$('auditTab').setAttribute('aria-pressed',String(!make));
  }
  $('makeTab').onclick=()=>tab(true);$('auditTab').onclick=()=>tab(false);
  function explainError(err){
    preview();
    message($('prompt').className==='error'?$('prompt').textContent:err.message,true);
  }
  $('copy').onclick=async()=>{
    try {
      const t=k.workPrompt(current());
      try {await navigator.clipboard.writeText(t);message('已复制。等工作空间解压后，再把这段话和材料路径发给 AI。');}
      catch{
        const range=document.createRange();range.selectNodeContents($('prompt'));
        const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);
        message('已选中这段话。按 Ctrl+C 或 ⌘C 复制。');
      }
    }catch(err){explainError(err);}
  };
  $('download').onclick=async()=>{
    $('download').disabled=true;
    try{
      const p=current();const files=await k.generate(p);
      const url=URL.createObjectURL(packWorkspace(files)),a=document.createElement('a');
      a.href=url;a.download='my-workspace-'+p.scene+'.zip';
      document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      message('已请求下载。请看浏览器下载记录，解压后打开 my-workspace/第一次使用.md。');
    }catch(err){
      explainError(Error('没能生成下载文件。请保留本页，核对填写内容和浏览器的下载权限后再试。'+err.message));
    }finally{$('download').disabled=false;}
  };
  $('handoffDemo').onclick=async()=>{
    $('handoffDemo').disabled=true;
    try{
      const url=URL.createObjectURL(packWorkspace(await k.handoffDemo())),a=document.createElement('a');
      a.href=url;a.download='workspace-kit-handoff-demo.zip';document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      message('解压到独立空位置，让新对话读示例空间。按 README 三题核对。');
    }catch(err){message('未能下载示例：'+err.message,true);}
    finally{$('handoffDemo').disabled=false;}
  };
  $('folder').onchange=async ev=>{
    const i=++serial, out=$('auditoutput'),files=Array.from(ev.target.files);
    if(!files.length){out.textContent='没读到文件。请重新选择解压后放有 AGENTS.md 的文件夹。';return;}
    out.textContent='正在本地检查…';
    try {
      k.assert(files.length<=10000,'文件太多，请只选择工作空间根目录。');
      const m=Object.create(null),skipped=[];
      let total=0,base='',snapshot;
      for (const f of files) {
        if(i!==serial)return;
        const n=f.webkitRelativePath.split('/').slice(1).join('/');
        if(n.startsWith('workspace-backups/') || ['.DS_Store','Thumbs.db','desktop.ini'].includes(f.name))continue;
        if(!k.safeName(n)||f.size>32*1024*1024||total+f.size>256*1024*1024){skipped.push(n);continue;}
        total+=f.size;
        const bytes=await f.arrayBuffer();
        m[n]=await k.digest(bytes);
        if(n===k.BASE)base=new TextDecoder().decode(bytes);
        if(n===k.SNAP)snapshot=new TextDecoder().decode(bytes);
      }
      const a=await k.audit(m,base,skipped);
      if(i!==serial)return;
      out.textContent=a.mode==='inventory'?[a.note,'已看到 '+a.files.length+' 个文件，跳过 '+skipped.length+' 项。',...a.files].join('\n'):
        ['任务　'+a.profile.task,...Object.entries(k.labels).map(([q,t])=>{
          const paths=k.visiblePaths(a,q);
          return t+'　'+paths.length+(paths.length?'\n'+paths.join('\n'):'');
        }),...k.handoffLines(k.handoff(m,snapshot,a))].join('\n\n');
    }catch(err){if(i===serial)out.textContent='检查没完成。请确认选中了一个工作空间。'+err.message;}
    finally{ev.target.value='';}
  };
})();
