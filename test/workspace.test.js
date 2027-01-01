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
  assert.equal(Object.keys(files).filter(n=>n.endsWith('INDEX.md')).length,7);
  for(const n of Object.values(JSON.parse(files['skills/registry.json'])))assert.ok(n in files);
  assert.ok(txt(r,'第一次使用.md').includes(p.task));
  assert.equal(txt(r,'content/deliverables/draft/工作底稿.md').includes(k.scenes[id].outline[0]),true);
});
test('only three setup questions, then confirmation', t=>{
  const root=temp(t);
  const res=run(['init',root],'3\n给研发整理本周结论\n以签字记录为准\ny\n');
  assert.equal(res.status,0,res.stderr);assert.equal(JSON.parse(txt(root,k.PROFILE)).scene,'product');
  assert.match(run(['prompt',root]).stdout,/以签字记录为准/);
});
test('cancel and preview have no side effects',t=>{
  const r=temp(t);assert.equal(run(['init',r],'\n\n\nn\n').status,0);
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
  const context={Blob,crypto:require('node:crypto').webcrypto,TextEncoder,document,navigator:{clipboard:{async writeText(x){clipboard=x;}}},setTimeout(){},clearTimeout(){},URL:{createObjectURL(b){blob=b;return 'blob:local';},revokeObjectURL(){}}};
  vm.runInNewContext(script,context);
  $('choices').children[1].onclick();$('task').value='给团队整理会后的行动';$('task').oninput();await $('copy').onclick();
  assert.match(clipboard,/给团队整理会后的行动/);
  await $('download').onclick();
  assert.equal(downloaded,'my-workspace-meeting.zip');
  const p=k.profile('meeting',{task:'给团队整理会后的行动'}),files=await k.generate(p);
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()),Buffer.from(await pack(files).arrayBuffer()));
  $('auditTab').onclick();assert.equal($('make').hidden,true);
  await $('folder').onchange({target:{files:Object.entries(files).map(([n,v])=>({name:path.basename(n),size:Buffer.byteLength(v),webkitRelativePath:'root/'+n,arrayBuffer:async()=>Buffer.from(v),text:async()=>v}))}});
  assert.match($('auditoutput').textContent,/缺少标准文件　0/);assert.match($('auditoutput').textContent,/规则或索引有差异　0/);
});
