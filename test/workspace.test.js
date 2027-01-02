'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {spawnSync}=require('node:child_process');
const k=require('../lib/core'),disk=require('../lib/disk'),pack=require('../lib/archive');
const build=require('../scripts/build');
const cli=path.resolve(__dirname,'../cli.js');
const run=(args,input='')=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',input});
const txt=(r,n)=>fs.readFileSync(path.join(r,n),'utf8');
function temp(t){
  const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'wk-test-')));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return path.join(dir,'我的 空间');
}
async function init(t){
  const r=temp(t);await disk.create(r,await k.generate(k.profile('weekly')));return r;
}
for (const id of Object.keys(k.scenes)) test('scenario '+id,async t=>{
  const r=temp(t);
  const p=k.profile(id,id==='custom'?{task:'复核同行评审意见'}:{});
  const files=await k.generate(p);
  const {report:a}=await disk.create(r,files);
  assert.equal(a.mode,'managed');
  assert.ok(Object.keys(k.labels).every(key=>!a[key].length));
  assert.equal(Object.keys(files).length,24);
  assert.doesNotMatch(Object.values(files).join('\n'),/练习纪要|演练|课堂|培训|下周开展内部试用/);
  assert.deepEqual(Object.keys(files).filter(n=>n.startsWith('content/assets/')),['content/assets/INDEX.md']);
  assert.equal(Object.keys(files).filter(n=>n.endsWith('INDEX.md')).length,7);
  for(const n of Object.values(JSON.parse(files['skills/registry.json'])))assert.ok(n in files);
  assert.ok(txt(r,'第一次使用.md').includes(p.task));
  assert.equal(txt(r,'content/deliverables/draft/工作底稿.md').includes(k.scenes[id].outline[0]),true);
});
test('one task then confirmation, with scene and source overrides', t=>{
  const root=temp(t);
  const res=run(['init',root,'--scene','product','--source','以签字记录为准'],'给研发整理本周结论\ny\n');
  assert.equal(res.status,0,res.stderr);assert.equal(JSON.parse(txt(root,k.PROFILE)).scene,'product');
  assert.match(run(['prompt',root]).stdout,/以签字记录为准/);
  assert.equal(JSON.parse(txt(root,k.PROFILE)).task,'给研发整理本周结论');
});
test('cancel and preview have no side effects',t=>{
  const r=temp(t);assert.equal(run(['init',r],'\nn\n').status,0);
  assert.equal(run(['init',r,'--preview']).status,0);
  assert.ok(!fs.existsSync(r));
});
test('reject empty custom and unknown scene',()=>{
  assert.throws(()=>k.profile('custom'));assert.throws(()=>k.profile('toString'));
});
test('nonempty and unknown workspaces are left alone',async t=>{
  const r=temp(t);fs.mkdirSync(r);fs.writeFileSync(path.join(r,'notes'),'before');
  assert.notEqual(run(['init',r,'--yes']).status,0);
  const prev=await disk.scan(r);assert.equal(prev.report.mode,'inventory');
  assert.notEqual(run(['govern',r,'--include','notes']).status,0);
  assert.deepEqual(fs.readdirSync(r),['notes']);assert.equal(txt(r,'notes'),'before');
});
test('include, restore, retain, style and backup in a single reviewed plan',async t=>{
  const r=await init(t),a='content/assets/回执.md',n='core/SPEC.md',m='communications/INDEX.md';
  fs.writeFileSync(path.join(r,a),'来源 1');fs.writeFileSync(path.join(r,n),'原来的现场规范');
  fs.unlinkSync(path.join(r,m));fs.writeFileSync(path.join(r,'暂存.txt'),'not yet');
  const before=(await disk.scan(r)).report;
  assert.deepEqual(before.conflict,[n]);assert.deepEqual(before.missing,[m]);assert.equal(before.added.length,2);
  const choice={restore:[n,m],include:[a],values:{style:'负责人在前'}};
  const plan=await disk.plan(r,choice);
  assert.equal(txt(r,n),'原来的现场规范');
  const v=await disk.apply(r,choice,plan.key);
  assert.equal(txt(v.backup,n),'原来的现场规范');assert.deepEqual(v.report.added,['暂存.txt']);
  assert.equal(v.report.profile.style,'负责人在前');assert.ok(txt(r,'content/assets/INDEX.md').includes(a));
  assert.equal(txt(r,a),'来源 1');assert.equal(txt(r,'暂存.txt'),'not yet');
});
test('preview cannot silently discard user edits',async t=>{
  const r=await init(t),d={values:{style:'改为清单'}};
  const plan=await disk.plan(r,d);fs.writeFileSync(path.join(r,'补充.md'),'extra');
  await assert.rejects(()=>disk.apply(r,d,plan.key),/失效/);
  fs.writeFileSync(path.join(r,k.PROFILE),'hold');
  await assert.rejects(()=>disk.plan(r,d),/差异/);assert.equal(txt(r,k.PROFILE),'hold');
});
test('distinguish a missing original from an index',async t=>{
  const r=await init(t),n='memory/snapshot.md';fs.unlinkSync(path.join(r,n));
  assert.deepEqual((await disk.scan(r)).report.lost,[n]);
  await assert.rejects(()=>disk.plan(r,{restore:[n]}));
});
test('changed content must be accepted explicitly',async t=>{
  const r=await init(t),n='memory/snapshot.md';fs.writeFileSync(path.join(r,n),'待回执');
  const c={accept:[n]},p=await disk.plan(r,c);assert.deepEqual(Object.keys(p.writes),[k.BASE]);
  const v=await disk.apply(r,c,p.key);assert.deepEqual(v.report.changed,[]);assert.equal(txt(r,n),'待回执');
});
test('no writes through links',{skip:process.platform==='win32'},async t=>{
  const r=await init(t),n='content/assets/链接';
  fs.symlinkSync(r,path.join(r,n));assert.deepEqual((await disk.scan(r)).report.skipped,[n]);
  await assert.rejects(()=>disk.plan(r,{values:{role:'主持人'}}));
  assert.throws(()=>disk.rootPath(path.join(r,n)));
});
test('bad manifest and invalid paths fail closed',async t=>{
  const r=await init(t);fs.writeFileSync(path.join(r,k.BASE),'{}');
  assert.equal((await disk.scan(r)).report.mode,'inventory');
  for (const p of ['../x','c:\\x','foo//x','/tmp/x','a/.env','a/NUL'])assert.ok(!k.safeName(p));
  assert.throws(()=>pack({'../../x':'test'}));
});
test('demo, structured JSON, CLI review and stale replay', t=>{
  const r=temp(t);
  assert.equal(run(['demo',r,'--yes']).status,0);
  const n=JSON.parse(run(['doctor',r,'--json']).stdout).added[0];
  const args=['govern',r,'--include',n];
  const key=run(args).stdout.match(/--apply ([0-9a-f]{16})/)[1];
  assert.equal(run([...args,'--apply',key]).status,0);
  assert.notEqual(run([...args,'--apply',key]).status,0);
  assert.equal(JSON.parse(run(['doctor',r,'--json']).stdout).added.length,0);
});
test('built HTML is offline and contains the current shared core',()=>{
  assert.equal(build(),txt(path.resolve(__dirname,'..'),'index.html'));
  assert.doesNotMatch(build(),/https?:\/\/|<script src=|\bfetch\s*\(/);
});
test('offline page event wiring: change scenes, export first task and inspect file list',async()=>{
  const script=build().split('<script>')[1].split('</script>')[0];
  const els=new Map();let downloaded='',blob,clipboard='';
  function element(){return {children:[],dataset:{},setAttribute(){},appendChild(x){this.children.push(x);},remove(){},click(){downloaded=this.download;}};}
  const document={getElementById(id){if(!els.has(id))els.set(id,element());return els.get(id);},createElement:element,body:element()};
  const $=document.getElementById;
  const context={Blob,crypto:require('node:crypto').webcrypto,TextEncoder,TextDecoder,document,navigator:{clipboard:{async writeText(x){clipboard=x;}}},setTimeout(){},clearTimeout(){},URL:{createObjectURL(b){blob=b;return 'blob:local';},revokeObjectURL(){}}};
  vm.runInNewContext(script,context);
  assert.equal($('choices').children[0].dataset.id,'general');
  await $('download').onclick();assert.equal(downloaded,'my-workspace-general.zip');
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()),Buffer.from(await pack(await k.generate(k.profile('general'))).arrayBuffer()));
  $('choices').children.find(b=>b.dataset.id==='meeting').onclick();$('task').value='给团队整理会后的行动';$('task').oninput();await $('copy').onclick();
  assert.match(clipboard,/给团队整理会后的行动/);
  await $('download').onclick();
  assert.equal(downloaded,'my-workspace-meeting.zip');
  const p=k.profile('meeting',{task:'给团队整理会后的行动'}),files=await k.generate(p);
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()),Buffer.from(await pack(files).arrayBuffer()));
  $('auditTab').onclick();assert.equal($('make').hidden,true);
  await $('folder').onchange({target:{files:Object.entries(files).map(([n,v])=>({name:path.basename(n),size:Buffer.byteLength(v),webkitRelativePath:'root/'+n,arrayBuffer:async()=>Buffer.from(v),text:async()=>v}))}});
  assert.match($('auditoutput').textContent,/缺少标准文件　0/);assert.match($('auditoutput').textContent,/规则或索引有差异　0/);
  files['content/assets/原件.txt']='记录';
  await $('folder').onchange({target:{files:Object.entries(files).map(([n,v])=>({name:path.basename(n),size:Buffer.byteLength(v),webkitRelativePath:'root/'+n,arrayBuffer:async()=>Buffer.from(v),text:async()=>v}))}});
  assert.equal($('auditoutput').textContent.split('原件.txt').length,2);
  assert.match($('auditoutput').textContent,/未登记　1/);
  await $('handoffDemo').onclick();
  assert.equal(downloaded,'workspace-kit-handoff-demo.zip');
  const demo=await k.handoffDemo();
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()),Buffer.from(await pack(demo).arrayBuffer()));
  demo['content/assets/评审记录.md']='撤销决定';
  await $('folder').onchange({target:{files:Object.entries(demo).map(([n,v])=>({name:path.basename(n),size:Buffer.byteLength(v),webkitRelativePath:'root/'+n,arrayBuffer:async()=>Buffer.from(v),text:async()=>v}))}});
  assert.match($('auditoutput').textContent,/依据自确认后已变化/);

});
test('both guided and unattended init default to the general workspace', t=>{
  for(const options of [[],['--yes']]){
    const r=temp(t);
    const res=run(['init',r,...options],'\ny\n');
    assert.equal(res.status,0,res.stderr);
    const p=JSON.parse(txt(r,k.PROFILE));
    assert.deepEqual(p,k.profile('general'));
    assert.doesNotMatch(txt(r,'第一次使用.md'),/演练|会议跟进|周报|需求评审/);
    assert.equal(JSON.parse(run(['doctor',r,'--json']).stdout).mode,'managed');
  }
});
for(const schema of ['workspace-kit/1','workspace-kit/2','workspace-kit/3'])test('preserve templates for '+schema,async t=>{
  const r=temp(t),p=k.profile('meeting'),files=await k.generate(p);
  const tracked=k.decode(files[k.BASE]).tracked;
  Object.assign(files,k.system(p,tracked,schema));
  files[k.BASE]=k.baseline(p,tracked,schema);
  const a=(await disk.create(r,files)).report;
  assert.equal(a.mode,'managed');assert.deepEqual(a.conflict,[]);
  const action={values:{style:'行动优先'}};
  const plan=await disk.plan(r,action);
  const result=await disk.apply(r,action,plan.key);
  assert.deepEqual(result.report.conflict,[]);
  assert.equal(JSON.parse(txt(r,k.BASE)).schema,schema);
});

test('a supplied task only needs confirmation and daily work has a short entry',t=>{
  const r=temp(t);
  const res=run(['init',r,'--task','整理评审记录'],'y\n');
  assert.equal(res.status,0,res.stderr);
  assert.equal(JSON.parse(txt(r,k.PROFILE)).task,'整理评审记录');
  assert.match(txt(r,'AGENTS.md'),/直接读 core\/profile.json、memory\/snapshot.md/);
  assert.match(txt(r,'第一次使用.md'),/原件里没有的新决定/);
  assert.doesNotMatch(txt(r,'AGENTS.md'),/Star|github\.com/i);
  assert.equal(run(['govern',r]).status,0);
  assert.match(run(['govern',r]).stdout,/未发现差异/);
});
function addOriginals(root,count=3){
  return Array.from({length:count},(_,i)=>{
    const n='content/assets/材料'+String(i+1).padStart(2,'0')+'.md';
    fs.writeFileSync(path.join(root,n),'原文 '+n);
    return n;
  });
}
test('20 originals, one group selection, one confirmation, two backed-up files',async t=>{
  const r=await init(t),docs=addOriginals(r,20);
  const idx='content/assets/INDEX.md',before=[txt(r,idx),txt(r,k.BASE)];
  const report=JSON.parse(run(['doctor',r,'--json']).stdout);
  assert.deepEqual(report.added,docs);
  assert.deepEqual(report.unindexed,docs);
  const displayed=run(['doctor',r]).stdout;
  assert.equal(displayed.split(docs[0]).length,2);
  const res=run(['govern',r],'全部\ny\n');
  assert.equal(res.status,0,res.stderr);
  assert.match(res.stdout,/预览　登记上面全部 20 份原件/);
  assert.equal(res.stdout.match(/\[y\/N\]/g).length,1);
  assert.match(res.stdout,/已写入 2 个文件/);
  for(const n of docs){
    assert.equal(txt(r,n),'原文 '+n);
    assert.ok(txt(r,idx).includes(n));
  }
  const backups=path.join(r,'workspace-backups');
  const folder=path.join(backups,fs.readdirSync(backups)[0]);
  assert.deepEqual([txt(folder,idx),txt(folder,k.BASE)],before);
  assert.deepEqual((await disk.scan(r)).report.added,[]);
});
test('partial selection de-duplicates numbers and keeps skipped originals',async t=>{
  const r=await init(t),[a,b,c]=addOriginals(r);
  const res=run(['govern',r],'1，3,1\ny\n');
  assert.equal(res.status,0,res.stderr);
  assert.match(res.stdout,/第 1、3 项/);
  assert.deepEqual((await disk.scan(r)).report.added,[b]);
  for(const n of [a,c])assert.ok(txt(r,'content/assets/INDEX.md').includes(n));
});
test('invalid, empty, cancelled and interrupted selections never write',async t=>{
  const r=await init(t);addOriginals(r);
  const before=(await disk.scan(r)).actual;
  for(const input of ['0\ny\n','4\ny\n','1,,3\ny\n','1.2\ny\n','y\ny\n','全部\n','\n','全部\n\n','1,2\nn\n']){
    const res=run(['govern',r],input);
    if(!['\n','全部\n\n','1,2\nn\n'].includes(input))assert.notEqual(res.status,0);
    assert.deepEqual((await disk.scan(r)).actual,before);
    assert.ok(!fs.existsSync(path.join(r,'workspace-backups')));
  }
});
test('group selection excludes rule restoration, progress edits and unrelated files',async t=>{
  const r=await init(t);addOriginals(r);
  fs.writeFileSync(path.join(r,'memory/snapshot.md'),'新的决定');
  fs.writeFileSync(path.join(r,'communications/讨论.md'),'会议记录');
  fs.writeFileSync(path.join(r,'core/SPEC.md'),'临时要求');
  fs.unlinkSync(path.join(r,'core/governance.md'));
  const res=run(['govern',r],'全部\n\n\n\n\ny\n');
  assert.equal(res.status,0,res.stderr);
  const a=(await disk.scan(r)).report;
  assert.deepEqual(a.missing,['core/governance.md']);
  assert.deepEqual(a.conflict,['core/SPEC.md']);
  assert.deepEqual(a.changed,['memory/snapshot.md']);
  assert.deepEqual(a.added,['communications/讨论.md']);
});

test('prepared demo is checkable and governance cannot hide changed evidence',async t=>{
  const r=temp(t);
  assert.equal(run(['demo',r,'--handoff','--preview']).status,0);
  assert.ok(!fs.existsSync(r));
  const result=run(['demo',r,'--handoff','--yes']);
  assert.equal(result.status,0,result.stderr);
  const source='content/assets/评审记录.md';
  const start=JSON.parse(run(['doctor',r,'--json','--evidence',source]).stdout);
  assert.equal(start.handoff.status,'checkable');
  assert.equal(start.evidence[0].sha256,await k.digest(fs.readFileSync(path.join(r,source))));
  assert.match(txt(r,k.SNAP),/暂不写排期/);
  assert.doesNotMatch(txt(r,source),/暂不写排期/);
  fs.writeFileSync(path.join(r,source),'决定撤销');
  const choice={accept:[source]};
  const plan=await disk.plan(r,choice);
  await disk.apply(r,choice,plan.key);
  const after=JSON.parse(run(['doctor',r,'--json']).stdout);
  assert.deepEqual(after.changed,[]);
  assert.equal(after.handoff.status,'review');
  assert.equal(after.handoff.sources[0].status,'changed');
  assert.match(txt(r,k.SNAP),/仅通过当前页/);
  fs.unlinkSync(path.join(r,source));
  assert.equal(JSON.parse(run(['doctor',r,'--json']).stdout).handoff.sources[0].status,'missing');
});
test('fresh, legacy, absent actions, unsafe references and changed files have distinct results',async t=>{
  const r=await init(t);
  const check=()=>JSON.parse(run(['doctor',r,'--json']).stdout).handoff;
  assert.equal(check().status,'new');
  const pathName='content/assets/材料.md';
  fs.writeFileSync(path.join(r,pathName),'内容');
  const snap=path.join(r,k.SNAP);
  fs.writeFileSync(snap,'# 旧进度\n旧记录。');
  assert.equal(check().status,'review');
  fs.writeFileSync(snap,'- 依据: `'+pathName+'`\n## 下一步\n确认');
  assert.equal(check().sources[0].status,'unverified');
  fs.writeFileSync(snap,'- 依据: `../secrets.md`\n## 下一步\n待定');
  const h=check();
  assert.equal(h.status,'review');
  assert.equal(h.sources.length,0);
  assert.match(h.issues.join('\n'),/明确的下一步/);
  const old=(await disk.scan(r)).actual;
  check();
  assert.deepEqual((await disk.scan(r)).actual,old);
});
test('closing guidance is event-driven and never authorizes writes',async t=>{
 const r=await init(t);
 assert.match(txt(r,'AGENTS.md'),/拒绝或无变化时不写/);
 assert.match(txt(r,'core/memory-policy.md'),/明确同意才保存/);
 assert.match(run(['prompt',r]).stdout,/无变化或未获同意不写/);
});
