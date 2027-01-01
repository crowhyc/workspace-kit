'use strict';
const fs=require('node:fs'),path=require('node:path');
function build() {
  const read=n=>fs.readFileSync(path.join(__dirname,'..',n),'utf8');
  return read('web/template.html')
    .replace('<meta charset="utf-8">',()=>`<meta charset="utf-8">\n<!--\n${read('LICENSE').trim()}\n-->`)
    .replace('/* CORE */',()=>read('lib/core.js'))
    .replace('/* ZIP */',()=>read('lib/archive.js'))
    .replace('/* INTERFACE */',()=>read('web/app.js'));
}
if(require.main===module)fs.writeFileSync(path.join(__dirname,'..','index.html'),build());
module.exports=build;
