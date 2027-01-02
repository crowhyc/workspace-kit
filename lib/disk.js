'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const k = require('./core');
const {assert} = k;
const file = (root,n) => path.join(root,...n.split('/'));
function info(f) {
  try{return fs.lstatSync(f);}catch(e){if(e.code==='ENOENT')return null; throw e;}
}
function rootPath(arg) {
  assert(typeof arg==='string' && arg.trim() && !arg.includes('\0'),'请指定有效路径。');
  const r=path.resolve(arg);
  assert(r!==path.parse(r).root && r!==require('node:os').homedir(),'请指定一个独立文件夹。');
  for(let q=r; q!==path.dirname(q); q=path.dirname(q)) {
    const s=info(q);
    assert(!s||s.isDirectory()&&!s.isSymbolicLink(),'路径中存在链接或同名文件，请使用真实目录。');
  }
  return r;
}
const OMIT = new Set(['.DS_Store','Thumbs.db','desktop.ini']);
function empty(r) {
  assert(info(path.dirname(r))?.isDirectory(),'找不到上一级文件夹。请在已有文件夹下取个新名字，再运行原命令。');
  const names=info(r)?fs.readdirSync(r):[];
  assert(names.every(n=>OMIT.has(n)&&info(path.join(r,n))?.isFile()),'这里已有文件，已保留原样。请换个新文件夹，或从工具目录运行 node cli.js doctor "原文件夹路径" 只读检查。');
}
function preflight(r,n) {
  assert(k.safeName(n),'不支持的写入路径。');
  let q=r;
  for(const seg of n.split('/')) {
    q=path.join(q,seg);const s=info(q);
    assert(!s || (!s.isSymbolicLink() && (q===file(r,n)?s.isFile():s.isDirectory())), '路径冲突 '+n);
  }
}
function freshWrite(r,n,data) {
  preflight(r,n);
  const f=file(r,n);
  fs.mkdirSync(path.dirname(f),{recursive:true,mode:0o700});
  fs.writeFileSync(f,data,{flag:'wx',mode:0o600});
}
async function create(r,files) {
  rootPath(r);empty(r);
  const made=[];
  try{
    for(const [n,t] of Object.entries(files)) {
      freshWrite(r,n,t);made.push(n);
      assert(fs.readFileSync(file(r,n),'utf8')===t,'文件校验失败 '+n);
    }
  }catch(err){
    for(const n of made.reverse()) {
      const f=file(r,n);
      if(info(f)?.isFile() && fs.readFileSync(f,'utf8')===files[n]) fs.unlinkSync(f);
    }
    throw err;
  }
  return scan(r);
}
async function scan(r) {
  rootPath(r);assert(info(r)?.isDirectory(),'找不到这个目录。');
  const actual=Object.create(null),skip=[],dirs=[];
  const canHash=info(path.join(r,'core'))?.isDirectory() && info(file(r,k.BASE))?.isFile();
  let base='',snapshot,total=0,count=0;
  async function walk(parent) {
    for(const name of fs.readdirSync(parent).sort()){
      assert(++count<=10000,'目录过大，请缩小到单个工作空间。');
      const f=path.join(parent,name);
      const n=path.relative(r,f).split(path.sep).join('/');
      const stat=info(f);
      if(stat?.isFile() && OMIT.has(name))continue;
      if(!stat||stat.isSymbolicLink()){skip.push(n);continue;}
      if(n==='workspace-backups' && stat.isDirectory() && canHash)continue;
      if(!k.safeName(n)){skip.push(n);continue;}
      if(stat.isDirectory()){dirs.push(n);await walk(f);continue;}
      if(!stat.isFile() || stat.size>32*1024*1024||total+stat.size>256*1024*1024){skip.push(n);continue;}
      if(!canHash){actual[n]='';continue;}
      total+=stat.size;
      const bytes=fs.readFileSync(f);
      actual[n]=await k.digest(bytes);
      if(n===k.BASE)base=bytes.toString('utf8');
      if(n===k.SNAP)snapshot=bytes.toString('utf8');
    }
  }
  await walk(r);
  const report=await k.audit(actual,base,skip);
  return {actual,dirs,base,report,handoff:k.handoff(actual,snapshot,report)};
}
async function plan(r,choices) {
  const {actual,dirs,base,report}=await scan(r);
  assert(report.mode==='managed','未识别为当前版本的空间。只读保留。');
  assert(!report.skipped.length,'还有未检查项，已停止写入。请先核对范围。');
  const {p,tracked,schema}=k.decode(base);
  const prev=k.system(p,tracked,schema);
  const restore=choices.restore||[];
  const proposals={restore:[...report.conflict,...report.missing],include:report.added,accept:report.changed};
  for(const [key,valid] of Object.entries(proposals)) {
    for (const n of choices[key]||[]) {
      assert(valid.includes(n) && k.safeName(n),'不在当前可选清单中 '+n);
      if(key!=='restore')tracked[n]=actual[n];
    }
  }
  const {scene,...fields}=p;
  const updated=k.profile(scene,{...fields,...choices.values});
  const next=k.system(updated,tracked,schema);
  const writes=Object.create(null), old=Object.create(null);
  for(const [n,value] of Object.entries(next)) {
    if (!restore.includes(n) && value===prev[n])continue;
    assert(restore.includes(n) || actual[n]===await k.digest(prev[n]),'请先检查相关文件，当前选择会覆盖未确认的差异 '+n);
    if(actual[n]!==await k.digest(value)) writes[n]=value;
  }
  const manifest=k.baseline(updated,tracked,schema);
  if(manifest!==base)writes[k.BASE]=manifest;
  assert(Object.keys(writes).length,'当前选择没有变动。');
  for (const n in writes){
    preflight(r,n);
    if(Object.hasOwn(actual,n))old[n]=fs.readFileSync(file(r,n));
  }
  const key=(await k.digest(k.json([r,actual,dirs,choices,writes]))).slice(0,16);
  return {key,writes,old,updated,actual};
}
function replaceFile(dst,contents) {
  const tmp=dst+'.'+randomUUID()+'.tmp';
  fs.writeFileSync(tmp,contents,{flag:'wx',mode:0o600});
  try{fs.renameSync(tmp,dst);}finally{if(info(tmp))fs.unlinkSync(tmp);}
}
async function apply(r,choices,key) {
  const {key:now,writes,old,actual}=await plan(r,choices);
  assert(now===key,'文件或选择发生变化，预览已失效。请重新检查。');
  const b=path.join(r,'workspace-backups');
  assert(!info(b)||info(b).isDirectory(),'备份路径冲突。');
  const backup=path.join(b,new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,8));
  fs.mkdirSync(backup,{recursive:true,mode:0o700});
  for(const [n,bytes] of Object.entries(old))freshWrite(backup,n,bytes);
  freshWrite(backup,'changes.json',k.json({written:Object.keys(writes),created:Object.keys(writes).filter(n=>!(n in old))}));
  const done=[];
  try{
    for(const [n,v] of Object.entries(writes)){
      preflight(r,n);
      const dest=file(r,n);
      if (n in old) {
        assert(actual[n]===await k.digest(fs.readFileSync(dest)),'文件已变化 '+n);
        replaceFile(dest,v);
      }else freshWrite(r,n,v);
      done.push(n);
      assert(fs.readFileSync(dest,'utf8')===v,'写后检查失败 '+n);
    }
  }catch(err){
    for(const n of done.reverse()){
      const dest=file(r,n);
      if (!info(dest)?.isFile() || fs.readFileSync(dest,'utf8')!==writes[n])continue;
      if(n in old)replaceFile(dest,old[n]);else fs.unlinkSync(dest);
    }
    throw Error(err.message+'。请核对备份 '+backup);
  }
  return {backup,changed:Object.keys(writes),report:(await scan(r)).report};
}
module.exports={rootPath,empty,create,scan,plan,apply};
