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
  if (result.done) throw Error('输入已结束，本次未确认。');
  return result.value.trim();
}
async function yes(question) {return /^(y|yes|确认)$/i.test(await ask(question+' [y/N]'));}
function show(a){
  if(a.mode==='inventory'){log(a.note);log(a.files.map(safe).join('\n')||'目录为空');log('跳过',a.skipped.length);return;}
  log('当前任务　'+a.profile.task);
  for(const [key,label] of Object.entries(k.labels))log(label+'　'+a[key].length, a[key].map(safe).join('  '));
  if(a.skipped.length) log('检查范围不完整，写入已停用。');
  if(a.lost.length)log('已登记文件找不到，请查找原件或备份。');
}
function help(){
  log(`Workspace Kit ${require('./package.json').version}    个人 AI 工作空间
  workspace-kit                       启动三问向导，默认写入 ./my-workspace
  workspace-kit init [目录]           在空目录创建，支持 --scene general|weekly|meeting|product|custom
                                      --role 角色 --task 任务 --source 依据 --style 写法
                                      --preview 只预览，--yes 明确按给定设置执行
  workspace-kit demo [目录]           生成含虚构资料的会议练习，默认 ./workspace-demo
  workspace-kit prompt [目录]         取得新会话的第一条提示词
  workspace-kit doctor [目录]         只读检查，支持 --json
  workspace-kit govern [目录]         逐项选择，预览确认后执行。也可指定以下选项
                                      --restore 路径 --include 路径 --accept 路径
                                      --role 角色 --task 任务 --source 依据 --style 写法
                                      自动化调用可在复核后追加 --apply 预览码
检查、治理、提示词的默认目录是当前目录。路径有空格时请加引号。
本工具只操作本地文件。业务判断由你和你的 AI 完成。`);
}
async function main(){
  const types={};for(const q of ['yes','preview','json','help','version'])types[q]={type:'boolean'};
  for(const q of ['scene','task','role','style','source','apply'])types[q]={type:'string'};
  for(const q of ['restore','include','accept'])types[q]={type:'string',multiple:true};
  const {values:o,positionals:pos}=parseArgs({args,options:types,allowPositionals:true});
  if(o.help||pos[0]==='help')return help();
  if(o.version)return log(require('./package.json').version);
  const [op='init',arg]=pos;
  k.assert(['init','demo','doctor','prompt','govern'].includes(op) && pos.length<=2,'请运行 workspace-kit --help 查看用法。');
  const fields=Object.fromEntries(['role','task','source','style'].filter(k=>k in o).map(k=>[k,o[k]]));
  const allowed={init:['role','task','source','style','yes','preview','scene'],demo:['preview','yes'],doctor:['json'],prompt:[],govern:['role','task','source','style','restore','include','accept','apply','preview']};
  for(const key of Object.keys(o))k.assert(allowed[op].includes(key),'此命令不支持 --'+key);
  const r=disk.rootPath(arg??(op==='init'?'my-workspace':op==='demo'?'workspace-demo':'.'));
  if(op==='init'||op==='demo'){
    disk.empty(r);
    const demo=op==='demo',guided=!o.yes&&!o.preview&&!demo;
    let scene=demo?'meeting':o.scene;
    if(!scene&&guided){
      log('回车建立通用空间，也可以选择一份场景模板。');
      const options=Object.keys(k.scenes);
      const ans=await ask(options.map((id,i)=>i+' '+k.scenes[id].label).join('　')+' [0]');
      scene=ans===''?k.DEFAULT_SCENE:options.find((id,i)=>String(i)===ans);
      k.assert(scene,'请输入上面列出的数字。');
    }
    scene=scene||k.DEFAULT_SCENE;
    const preset=k.scenes[scene];k.assert(Object.hasOwn(k.scenes,scene),'未知场景，请查看 --help。');
    if(guided){
      if(!o.task)fields.task=(await ask((scene===k.DEFAULT_SCENE?'这里长期管理什么工作？':'这次要给谁交付什么？')+' ['+preset.task+']'))||preset.task;
      if(!o.source)fields.source=(await ask('哪份材料能定论？ ['+preset.source+']'))||preset.source;
    }
    const p=k.profile(scene,fields), files=await k.generate(p);
    if(demo)files['content/assets/练习纪要.md']='# 虚构示例，仅供练习\n'+preset.example+'\n';
    log('\n目标　'+r+'\n场景　'+preset.label+'\n角色　'+p.role+'\n任务　'+p.task+'\n依据　'+p.source+'\n写法　'+p.style);
    log('拟新建 '+Object.keys(files).length+' 个文件，包括规则、个人设置、工作底稿、分类索引和使用说明。');
    if(o.preview){log(Object.keys(files).join('\n'));return;}
    if(!o.yes&&!await yes('只在上述目录创建，是否继续？'))return log('已取消，无写入。');
    const {report:a}=await disk.create(r,files);
    k.assert(a.mode==='managed' && ['missing','conflict','changed','lost','skipped'].every(n=>!a[n].length),'写入后检查出现差异，请运行 doctor。');
    log('已创建并复查。请打开「第一次使用.md」。\n\n'+k.prompt(p));
    if(demo)log('\n演练材料位于 content/assets/练习纪要.md。用 doctor 找到未登记项，再用 govern 登记它。');
    return;
  }
  const {report:a}=await disk.scan(r);
  if(op==='doctor')return o.json?log(k.json(a)):show(a);
  if(op==='prompt'){
    k.assert(a.mode==='managed'&&!a.conflict.includes(k.PROFILE)&&!a.missing.includes(k.PROFILE),'没有可信的个人设置，请先检查。');
    return log(k.prompt(a.profile));
  }
  show(a);
  k.assert(a.mode==='managed'&&!a.skipped.length,'只能调整具有受支持基线且完整检查过的目录。');
  const choice={restore:o.restore||[],include:o.include||[],accept:o.accept||[],values:fields};
  const interactive=!Object.keys(o).length;
  if(interactive) {
    for(const [action,list,label] of [['restore',a.missing,'恢复缺失的标准文件'],['restore',a.conflict,'按原标准替换该文件'],['include',a.added,'登记新增'],['accept',a.changed,'接受文件变化']]){
      for(const n of list)if(await yes(label+' '+safe(n)+'？'))choice[action].push(n);
    }
    const style=await ask('以后想采用什么写法？回车保留现状。');
    if(style)choice.values.style=style;
  }
  if(!choice.restore.length&&!choice.include.length&&!choice.accept.length&&!Object.keys(fields).length)return log('未选任何修改。');
  const preview=await disk.plan(r,choice);
  log('\n目录',r,'\n你的选择',k.json(choice));
  for(const [n,next] of Object.entries(preview.writes)){
    log('将写入 '+n);
    if(n===k.BASE)continue;
    const old=preview.old[n];
    if(old&&choice.restore.includes(n))k.assert(old.length<16000 && old.toString('utf8').length<=4500,'现有文件较长，请先手动核对并保留副本。');
    if(old)log('修改前\n'+safe(old.toString('utf8')).slice(0,4500));
    log('修改后\n'+safe(next).slice(0,4500));
  }
  if(o.preview||(!interactive&&!o.apply))return log('仅预览。确认后原命令去掉 --preview 并追加 --apply '+preview.key);
  if(interactive && !await yes('检查以上变更，确认备份并应用？'))return log('已取消，无写入。');
  const result=await disk.apply(r,choice,interactive?preview.key:o.apply);
  log('已写入 '+result.changed.length+' 个文件。备份目录 '+result.backup);show(result.report);
}
main().catch(e=>{console.error('已停止。'+safe(e.message));process.exitCode=1;}).finally(()=>reader?.close());
