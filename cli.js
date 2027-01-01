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
function show(a){
  if(a.mode==='inventory'){log(a.note);log(a.files.map(safe).join('\n')||'目录为空');log('跳过',a.skipped.length);return;}
  log('当前任务　'+a.profile.task);
  for(const [key,label] of Object.entries(k.labels))log(label+'　'+a[key].length, a[key].map(safe).join('  '));
  if(a.skipped.length) log('有文件没检查完，这次不能写入。');
  if(a.lost.length)log('已登记文件找不到，请查找原件或备份。');
}
function help(){
  log(`Workspace Kit ${require('./package.json').version}    个人 AI 工作空间
  workspace-kit                       从默认设置开始，确认后在 ./my-workspace 创建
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
      log('想先做哪类工作？不同选项会换一套工作要求和草稿提纲，文件夹结构都一样。');
      const options=Object.keys(k.scenes);
      options.forEach((id,i)=>log(i+'  '+k.guide[id][0]+'　'+k.guide[id][1]));
      const ans=await ask('输入 0 到 4。拿不准就按回车选通用空间。 [0]');
      scene=ans===''?k.DEFAULT_SCENE:options.find((id,i)=>String(i)===ans);
      k.assert(scene,'没有这个选项。还没写入文件。请重新运行原命令，输入 0 到 4，或直接按回车。');
    }
    scene=scene||k.DEFAULT_SCENE;
    const preset=k.scenes[scene];k.assert(Object.hasOwn(k.scenes,scene),'找不到这个场景。请把 --scene 改成 general、weekly、meeting、product 或 custom 后重试。');
    if(guided&&!o.task){
      const [, ,question,example,weak]=k.guide[scene];
      log(question+' 这句话会写进工作空间，告诉 AI 要帮你做什么。最多 400 个字符。');
      log('「'+example+'」比「'+weak+'」更清楚。');
      const hint=preset.task?'回车保留 ['+preset.task+']':'请用一行写下任务，这一项没有默认值。';
      fields.task=(await ask(hint))||preset.task;
    }
    let p;
    try{
      if(guided&&!o.source){
        k.profile(scene,fields);
        log('两份材料说法不一样时，先看哪份？AI 会按这条要求核对。只写判断方法，不用贴原文。');
        log('「以签字纪要为准，没签字的单列」比「以最新的为准」更清楚。');
        fields.source=(await ask('回车保留 ['+preset.source+']'))||preset.source;
      }
      p=k.profile(scene,fields);
    }catch(err){
      throw Error(err.message+' 还没写入文件。请修改后重新运行原命令。');
    }
    const files=await k.generate(p);
    if(demo)files['content/assets/练习纪要.md']='# 虚构示例，仅供练习\n'+preset.example+'\n';
    log('\n请核对创建位置和工作要求\n位置　'+r+'\n用途　'+k.guide[scene][0]+'\n任务　'+p.task+'\n依据　'+p.source+'\n职责　'+p.role+'\n写法　'+p.style);
    log('将在这个文件夹里直接创建 '+Object.keys(files).length+' 个文件，包括工作要求、文件清单、草稿提纲和进度记录。不会上传资料。');
    log('建好后先打开「第一次使用.md」。'+(demo?'这是单独的示例空间，含一份虚构纪要。':''));
    if(o.preview){log(Object.keys(files).join('\n'));log('仅预览，未写入。确认后保留相同参数，去掉 --preview，并确保带有 --yes。');return;}
    if(!o.yes&&!await yes('确认在上面的位置创建吗？输入 y 创建，直接回车取消。'))return log('已取消，未写入。要改设置，请重新运行原命令。');
    const {report:a}=await disk.create(r,files);
    k.assert(a.mode==='managed' && ['missing','conflict','changed','lost','skipped'].every(n=>!a[n].length),'写入后检查出现差异，请运行 doctor。');
    log('已创建并复查。请打开「第一次使用.md」。把一份获准使用的材料放进 content/assets/。让 AI 打开这个空间，把材料路径和下面的话发给它。\n\n'+k.prompt(p));
    log('\n核对后先预览进度记录，确认后保存到 memory/snapshot.md。另开对话，请 AI 读进度、核对原件，说出决定、疑问和下一步。AI 无法访问本机时，只提供获准分享的脱敏摘录。');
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
  k.assert(a.mode==='managed'&&!a.skipped.length,'当前无法修改。请确认选择了正确的工作空间，并先核对未检查的文件。');
  const choice={restore:o.restore||[],include:o.include||[],accept:o.accept||[],values:fields};
  const interactive=!Object.keys(o).length;
  if(interactive) {
    for(const [action,list,label] of [['restore',a.missing,'恢复缺失的标准文件'],['restore',a.conflict,'按原标准替换该文件'],['include',a.added,'登记新增'],['accept',a.changed,'接受文件变化']]){
      for(const n of list)if(await yes(label+' '+safe(n)+'？'))choice[action].push(n);
    }
    const style=await ask('以后想先看到什么？例如“先列风险，再写下一步”。回车保留原写法。');
    if(style)choice.values.style=style;
  }
  if(!choice.restore.length&&!choice.include.length&&!choice.accept.length&&!Object.keys(fields).length)return log('没有选中要改的文件或设置，未写入。');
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
