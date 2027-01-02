#!/usr/bin/env node
'use strict';
const readline = require('node:readline');
const k = require('./lib/core');
const disk = require('./lib/disk');
const {parseArgs}=require('node:util');
const log=console.log;
const args=process.argv.slice(2);
const safe=s=>String(s).replace(/[\x00-\x08\x0b-\x1f\x7f]/g,'�');
let reader, iterator;
async function ask(label) {
  if(!reader){reader=readline.createInterface({input:process.stdin,crlfDelay:Infinity,terminal:false});iterator=reader[Symbol.asyncIterator]();}
  process.stdout.write(label+' ');
  const result=await iterator.next();
  if (result.done) throw Error('输入已结束，本次未确认。请重新运行原命令。');
  return result.value.trim();
}
async function yes(question) {return /^(y|yes|确认)$/i.test(await ask(question+' [y/N]'));}
function show(a,includeTask=true){
  if(a.mode==='inventory'){log(a.note);log(a.files.map(safe).join('\n')||'目录为空');log('跳过',a.skipped.length);return;}
  if(includeTask)log('当前任务　'+a.profile.task);
  for(const [key,label] of Object.entries(k.labels)){
    const paths=k.visiblePaths(a,key);
    if(paths.length)log(label+'　'+paths.length,paths.map(safe).join('  '));
  }
  if(Object.keys(k.labels).every(key=>!a[key].length))log('检查完成，未发现差异。');
  if(a.skipped.length) log('有文件没检查完，这次不能写入。');
  if(a.lost.length)log('已登记文件找不到，请查找原件或备份。');
}
function help(){
  log(`Workspace Kit ${require('./package.json').version}    个人 AI 工作空间
  workspace-kit                       从默认设置开始，确认后在 ./my-workspace 创建
  workspace-kit init [目录]           在空目录创建，支持 --scene general|weekly|meeting|product|custom
                                      --role 角色 --task 任务 --source 依据 --style 写法
                                      --preview 只预览，--yes 明确按给定设置执行
  workspace-kit demo [目录]           生成含虚构资料的会议练习；--handoff 体验交接
  workspace-kit prompt [目录]         取得新会话的第一条提示词
  workspace-kit doctor [目录]         只读检查结构和交接；--json --evidence 路径 可取依据摘要
  workspace-kit govern [目录]         可按编号批选新增原件，预览确认后执行
                                      --restore 路径 --include 路径 --accept 路径
                                      --role 角色 --task 任务 --source 依据 --style 写法
                                      自动化调用可在复核后追加 --apply 预览码
检查、治理、提示词的默认目录是当前目录。路径有空格时请加引号。
本工具只操作本地文件。业务判断由你和你的 AI 完成。`);
}
// Only new originals can be grouped. Restoration and changed files stay opt-in per path.
async function chooseOriginals(paths) {
  log('新增 '+paths.length+' 份原件。登记会更新文件清单，原件内容不变。');
  paths.forEach((name,i)=>log((i+1)+'  '+safe(name)));
  const raw=await ask('登记哪些？输入编号（如 1,3）或“全部”，回车跳过。');
  if(!raw)return [];
  if(raw==='全部')return paths;
  const ids=raw.split(/[,，]/).map(x=>x.trim());
  k.assert(ids.every(x=>/^[1-9]\d*$/.test(x) && Number(x)<=paths.length),
    '编号无效，未写入。重新运行后请输入 1 到 '+paths.length+' 之间的编号，用逗号分隔。');
  return [...new Set(ids)].map(id=>paths[Number(id)-1]);
}
function showPreview(r,choice,preview,batch) {
  const idx='content/assets/INDEX.md';
  const paths=Object.keys(preview.writes);
  // A pure registration only adds these exact entries to an intact, generated index.
  if(batch.length && choice.include.length && !choice.restore.length && !choice.accept.length &&
     paths.length===2 && paths.includes(idx) && paths.includes(k.BASE)){
    const selected=new Set(choice.include);
    const ids=batch.flatMap((name,i)=>selected.has(name)?[i+1]:[]);
    const which=ids.length===batch.length?'全部 '+ids.length+' 份原件':'第 '+ids.join('、')+' 项';
    log('预览　登记上面'+which+'，保留原有登记和未选文件。');
    log('只备份并更新 '+idx+' 和 '+k.BASE+'，保存路径与摘要。原件不变。');
    return;
  }
  log('\n目录',r,'\n你的选择',k.json(choice));
  for(const [n,next] of Object.entries(preview.writes)){
    log('将写入 '+n);
    if(n===k.BASE)continue;
    const old=preview.old[n];
    if(old&&choice.restore.includes(n))k.assert(old.length<16000 && old.toString('utf8').length<=4500,'现有文件较长，请先手动核对并保留副本。');
    if(old)log('修改前\n'+safe(old.toString('utf8')).slice(0,4500));
    log('修改后\n'+safe(next).slice(0,4500));
  }
}
async function main(){
  const types={};for(const q of ['yes','preview','json','help','version','handoff'])types[q]={type:'boolean'};
  for(const q of ['scene','task','role','style','source','apply'])types[q]={type:'string'};
  for(const q of ['restore','include','accept','evidence'])types[q]={type:'string',multiple:true};
  const {values:o,positionals:pos}=parseArgs({args,options:types,allowPositionals:true});
  if(o.help||pos[0]==='help')return help();
  if(o.version)return log(require('./package.json').version);
  const [op='init',arg]=pos;
  k.assert(['init','demo','doctor','prompt','govern'].includes(op) && pos.length<=2,'请运行 workspace-kit --help 查看用法。');
  const fields=Object.fromEntries(['role','task','source','style'].filter(k=>k in o).map(k=>[k,o[k]]));
  const allowed={init:['role','task','source','style','yes','preview','scene'],demo:['preview','yes','handoff'],doctor:['json','evidence'],prompt:[],govern:['role','task','source','style','restore','include','accept','apply','preview']};
  for(const key of Object.keys(o))k.assert(allowed[op].includes(key),'此命令不支持 --'+key);
  const r=disk.rootPath(arg??(op==='init'?'my-workspace':op==='demo'?'workspace-demo':'.'));
  if(op==='init'||op==='demo'){
    disk.empty(r);
    const demo=op==='demo',guided=!o.yes&&!o.preview&&!demo;
    const scene=demo?'meeting':o.scene??k.DEFAULT_SCENE;
    k.assert(Object.hasOwn(k.scenes,scene),'找不到这个场景。请使用 general、weekly、meeting、product 或 custom。');
    const preset=k.scenes[scene];
    if(guided && o.task===undefined){
      const [label,,question,example]=k.guide[scene];
      log(label+' · '+question+' 这句话会写进工作空间，告诉 AI 先做什么。');
      log('比如“'+example+'”。想换模板可用 --scene weekly、meeting、product 或 custom。');
      fields.task=(await ask(preset.task?'回车保留 ['+preset.task+']':'请写一句任务，最多 400 个字符。'))||preset.task;
    }
    const p=k.profile(scene,fields);
    const files=demo&&o.handoff?await k.handoffDemo():await k.generate(p);
    const shown=demo&&o.handoff?k.decode(files[k.BASE]).p:p;
    if(demo&&!o.handoff)files['content/assets/练习纪要.md']='# 虚构示例，仅供练习\n'+preset.example+'\n';
    log('\n请核对创建位置和工作要求\n位置　'+r+'\n用途　'+k.guide[shown.scene][0]+'\n任务　'+shown.task+'\n依据　'+shown.source+'\n职责　'+shown.role+'\n写法　'+shown.style);
    log('将在这个文件夹里直接创建 '+Object.keys(files).length+' 个文件，包括工作要求、文件清单、草稿提纲和进度记录。不会上传资料。');
    log('建好后先打开「第一次使用.md」。'+(demo?'这是单独的示例空间，含一份虚构纪要。':''));
    if(o.preview){log(Object.keys(files).join('\n'));log('仅预览，未写入。确认后保留相同参数，去掉 --preview，并确保带有 --yes。');return;}
    if(guided)log('要换判断依据、角色或写法，取消后加 --source、--role 或 --style 重新运行。');
    if(!o.yes&&!await yes('确认在上面的位置创建吗？输入 y 创建，直接回车取消。'))return log('已取消，未写入。要改设置，请重新运行原命令。');
    const {report:a}=await disk.create(r,files);
    k.assert(a.mode==='managed' && ['missing','conflict','changed','lost','skipped'].every(n=>!a[n].length),'写入后检查出现差异，请运行 doctor。');
    log(demo&&o.handoff?'已创建并复查。请另开空白对话，直接打开虚构示例空间。':'已创建并复查。请打开「第一次使用.md」。把一份获准使用的材料放进 content/assets/。让 AI 打开这个空间，把材料路径和下面的话发给它。\n\n'+k.workPrompt(shown));
    log('\n核对后先预览进度记录，确认后保存到 memory/snapshot.md。另开对话，请 AI 读进度、核对原件，说出决定、疑问和下一步。AI 无法访问本机时，只提供获准分享的脱敏摘录。');
    if(demo&&o.handoff)log('\n交接实测：用新对话打开这个空间，问 README 中的三道题。答案不要放进空间。');
    if(demo&&!o.handoff)log('\n演练材料位于 content/assets/练习纪要.md。运行 govern 选择这份原件，核对预览后确认登记。');
    return;
  }
  const {report:a,actual,handoff}=await disk.scan(r);
  if(op==='doctor'){
    const evidence=(o.evidence||[]).map(path=>{
      k.assert(k.isEvidence(path),'请选择空间内的业务依据文件。');
      return {path,sha256:actual[path]||null};
    });
    if(o.json)return log(k.json({...a,handoff,...(o.evidence?{evidence}:{})}));
    show(a);log(k.handoffLines(handoff).map(safe).join('\n'));
    if(evidence.length)log(k.json(evidence));
    return;
  }
  if(op==='prompt'){
    k.assert(a.mode==='managed'&&!a.conflict.includes(k.PROFILE)&&!a.missing.includes(k.PROFILE),'没有可信的个人设置，请先检查。');
    return log(k.workPrompt(a.profile));
  }
  const interactive=!Object.keys(o).length;
  const originals=a.mode==='managed' ? a.added.filter(n=>n.startsWith('content/assets/')) : [];
  const batch=interactive && a.mode==='managed' && !a.skipped.length && originals.length>1 ? originals : [];
  const grouped=new Set(batch);
  const remaining=batch.length ? a.added.filter(n=>!grouped.has(n)) : a.added;
  if(batch.length){
    log('目录　'+r);
    const other={...a,added:remaining,unindexed:a.unindexed.filter(n=>!grouped.has(n))};
    if(Object.keys(k.labels).some(key=>other[key].length))show(other);
  }else show(a);
  k.assert(a.mode==='managed'&&!a.skipped.length,'当前无法修改。请确认选择了正确的工作空间，并先核对未检查的文件。');
  const choice={restore:o.restore||[],include:o.include||[],accept:o.accept||[],values:fields};
  if(interactive){
    if(batch.length)choice.include=await chooseOriginals(batch);
    for(const [action,list,label] of [['restore',a.missing,'恢复缺失的标准文件'],['restore',a.conflict,'按原标准替换该文件'],['include',remaining,'登记新增'],['accept',a.changed,'接受文件变化']]){
      for(const n of list)if(await yes(label+' '+safe(n)+'？'))choice[action].push(n);
    }
  }
  if(!choice.restore.length&&!choice.include.length&&!choice.accept.length&&!Object.keys(fields).length)return log('没有选中要改的文件或设置，未写入。');
  const preview=await disk.plan(r,choice);
  for(const n of [...choice.include,...choice.accept,...choice.restore]){
    k.assert(actual[n]===preview.actual[n],'选择期间文件发生变化，请重新检查。未写入。');
  }
  const onlyBatch=choice.include.every(n=>grouped.has(n));
  showPreview(r,choice,preview,onlyBatch?batch:[]);
  if(o.preview||(!interactive&&!o.apply))return log('仅预览。确认后原命令去掉 --preview 并追加 --apply '+preview.key);
  if(interactive && !await yes('检查以上变更，确认备份并应用？'))return log('已取消，无写入。');
  const result=await disk.apply(r,choice,interactive?preview.key:o.apply);
  log('已写入 '+result.changed.length+' 个文件。备份目录 '+result.backup);
  show(result.report,false);
}
main().catch(e=>{console.error('已停止。'+safe(e.message));process.exitCode=1;}).finally(()=>reader?.close());
