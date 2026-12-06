import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {resolve,dirname,posix} from 'node:path';
import {fileURLToPath} from 'node:url';
import {artManifest} from '../v8/art.js';
import {recordings} from '../v8/recordings.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const args=process.argv.slice(2);
const hosted=args.includes('--hosted');
const output=resolve(args.find(arg=>arg!=='--hosted') || resolve(root,hosted?'release/hosted/index.html':'release/websim/index.html'));
const outputRoot=dirname(output);
const read=name=>readFile(resolve(root,name),'utf8');
const imports={};

// The offline entry embeds browser-native modules through an import map.
// Hosted builds keep the original source paths and can receive WebSim's API.
async function pack(name) {
  const id='echoes/'+name;
  if(Object.hasOwn(imports,id)) return;
  imports[id]='';
  const code=await read(name);
  const siblings=new Set();
  const translated=code.replace(/\bfrom\s+(['"])(\.{1,2}\/[^'"]+)\1/g,(_,quote,path)=>{
    const sibling=posix.normalize(posix.join(posix.dirname(name),path));
    siblings.add(sibling);
    return 'from '+JSON.stringify('echoes/'+sibling);
  });
  if(!hosted)imports[id]='data:text/javascript;base64,'+Buffer.from(translated).toString('base64');
  for(const sibling of siblings) await pack(sibling);
}

let html=await read('index.html');
const styles=[];
for(const match of html.matchAll(/<link rel="stylesheet" href="\.\/([^"]+)">/g)) {
  styles.push(match[1]);
  if(!hosted) {
    const css=await read(match[1]);
    html=html.replace(match[0],()=>'<style>\n'+css+'\n</style>');
  }
}
await pack('v8/app.js');
await pack('tools/v8-live-check.mjs');
const images={};
if(!hosted) {
  for(const art of Object.values(artManifest)) {
    const data=await readFile(resolve(root,'assets/v8',art.key+'.jpg'));
    images[art.key]='data:image/jpeg;base64,'+data.toString('base64');
  }
  html=html.replace('<script type="module" src="./v8/app.js"></script>',()=>[
    '<script id="chapter-art" type="application/json">'+JSON.stringify(images)+'</script>',
    '<script type="importmap">'+JSON.stringify({imports})+'</script>',
    '<script type="module">import "echoes/v8/app.js";</script>'
  ].join('\n'));
}

const companionFiles=[
  'assets/v8/regimental-crest.png',
  'assets/v8/regiment-token.png',
  ...recordings.map(({id})=>'assets/v8/audio/'+id+'.mp3')
];
if(hosted) {
  companionFiles.push(...styles,...Object.keys(imports).map(id=>id.slice('echoes/'.length)),
    ...Object.keys(artManifest).map(key=>'assets/v8/'+key+'.jpg'));
}
for(const name of companionFiles) {
  const source=resolve(root,name);
  const target=resolve(outputRoot,name);
  if(target===source)throw new Error('Choose a release directory other than the project root.');
  await mkdir(dirname(target),{recursive:true});
  await copyFile(source,target);
}
await writeFile(output,html);
console.log(output, Object.keys(imports).length+' modules, '+Object.keys(artManifest).length+' paintings, '+companionFiles.length+' companion files, '+Buffer.byteLength(html)+' HTML bytes');
