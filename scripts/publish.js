'use strict';
// Release only a fixed set of public source files in a fresh repository.
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const root=path.join(__dirname,'..');
const files=[
  '.gitignore','.gitattributes','README.md','LICENSE','package.json','cli.js','index.html',
  'lib/core.js','lib/disk.js','lib/archive.js','web/app.js','web/template.html',
  'scripts/build.js','scripts/publish.js','test/workspace.test.js',
  'lib/README.md','scripts/README.md','test/README.md','web/README.md'
];
function command(dir,exe,args) {
  const env={...process.env,GH_HOST:'github.com',GH_PROMPT_DISABLED:'1'};
  for (const k of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GH_REPO'])delete env[k];
  return execFileSync(exe,args,{cwd:dir,env,stdio:['ignore','pipe','inherit'],encoding:'utf8'}).trim();
}
function stage(dir){
  for(const name of files) {
    const input=path.join(root,name),copy=path.join(dir,name);
    if(!fs.lstatSync(input).isFile()||fs.realpathSync(input)!==path.join(fs.realpathSync(root),name))throw Error('文件路径异常 '+name);
    fs.mkdirSync(path.dirname(copy),{recursive:true});fs.copyFileSync(input,copy);
  }
  fs.chmodSync(path.join(dir,'cli.js'),0o755);
  command(dir,process.execPath,['--test','test/workspace.test.js']);
  const git=(...args)=>command(dir,'git',args);
  git('init','-q','-b','main');git('add','--',...files);
  git('-c','user.name=Workspace Kit','-c','user.email=workspace-kit@example.invalid','-c','commit.gpgSign=false','commit','-q','-m','Workspace Kit '+require('../package.json').version);
  const tracked=git('ls-files').split('\n').sort();
  if(JSON.stringify(tracked)!==JSON.stringify([...files].sort()))throw Error('发布清单不匹配');
  console.log('完成隔离测试。发布清单\n'+tracked.join('\n'));
}
function main(){
  const args=process.argv.slice(2);
  if(args.length && !(args.length===1&&args[0]==='--public'))throw Error('仅支持无参数预览，或 --public 发布。');
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'workspace-kit-release-'));
  try{
    stage(tmp);
    if(!args.length){console.log('只做了本地预检。未连接 GitHub。');return;}
    const gh=(...params)=>command(tmp,'gh',params);
    const owner=gh('api','user','--jq','.login');
    if(!/^[a-z\d-]+$/i.test(owner))throw Error('无法确认当前 GitHub 用户。');
    const repo=owner+'/workspace-kit';
    console.log('新建个人公开仓库 '+repo+'。同名仓库存在时将停止。');
    gh('repo','create',repo,'--public','--source',tmp,'--remote','origin','--push','--description','从第一项任务开始，建立可持续使用的个人 AI 工作空间。离线向导与 CLI。');
    const status=JSON.parse(gh('repo','view',repo,'--json','nameWithOwner,url,visibility'));
    const sha=gh('api','repos/'+repo+'/commits/main','--jq','.sha');
    if(status.nameWithOwner!==repo||status.visibility!=='PUBLIC'||sha!==command(tmp,'git',['rev-parse','HEAD']))throw Error('远端校验未通过，请核对仓库。');
    console.log('已验证公开仓库 '+status.url);
  } finally {fs.rmSync(tmp,{recursive:true,force:true});}
}
try{main();}catch(e){console.error('未确认发布成功。请核对 Git、gh 登录状态和同名仓库情况。'+e.message);process.exitCode=1;}
