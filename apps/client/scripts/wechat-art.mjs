import { mkdir, readFile, readdir, rmdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const source = fileURLToPath(new URL('../src/static/art/',import.meta.url))
const prefix = 'morebit-motion/'
const hook = '\n/* MoreBit motion subpackages */\n'
export async function packWechatArt(output) {
  if (!['mp-weixin'].includes(path.basename(path.resolve(output)))) throw Error('Expected the WeChat compiler output directory')
  const appFile=path.join(output,'app.json'), scriptFile=path.join(output,'app.js')
  const config=JSON.parse(await readFile(appFile,'utf8'))
  const script=(await readFile(scriptFile,'utf8')).split(hook)[0]
  const files=await readdir(source)
  const names=files.filter(name=>/^(?:(?:frames|worn)-[a-z]+-[a-z]+\.png|action-[a-z]+\.gif)$/.test(name)).sort()
  for(const name of files.filter(file=>file.endsWith('.gif')&&!file.startsWith('action-')))await rm(path.join(output,'static','art',name),{force:true})
  const bins=[]
  const existing=config.subPackages??config.subpackages??[]
  const packages=existing.filter(item=>!item.root.startsWith(prefix))
  const loaders=[]
  for(const name of names){
    const data=await readFile(path.join(source,name))
    const bytes=Math.ceil(data.length/3)*4+64
    if(bytes>1930000)throw Error('Animation exceeds one subpackage: '+name)
    let bin=bins.at(-1)
    if(!bin||bin.size+bytes>1930000){bin={root:prefix+'pack'+bins.length,size:0,files:[]};bins.push(bin)}
    bin.size+=bytes;bin.files.push(name)
    const root=path.join(output,bin.root)
    await mkdir(root,{recursive:true})
    const module=name.slice(0,-4)
    await writeFile(path.join(root,module+'.js'),'module.exports='+JSON.stringify(data.toString('base64'))+';\n')
    loaders.push(JSON.stringify(name)+':()=>require.async('+JSON.stringify('./'+bin.root+'/'+module+'.js')+')')
    await rm(path.join(output,'static','art',name),{force:true})
  }
  for(const bin of bins){
    const root=path.join(output,bin.root)
    packages.push({root:bin.root,pages:['index']})
    await writeFile(path.join(root,'index.json'),JSON.stringify({navigationBarTitleText:'伙伴动作'}))
    await writeFile(path.join(root,'index.js'),`Page({openRoom(){wx.reLaunch({url:'/pages/room/index'})}});\n`)
    await writeFile(path.join(root,'index.wxml'),'<button bindtap="openRoom">进入伙伴的小屋</button>')
    await writeFile(path.join(root,'index.wxss'),'')
    const keep=new Set(['index.js','index.json','index.wxml','index.wxss',...bin.files.map(name=>name.slice(0,-4)+'.js')])
    for(const old of await readdir(root))if(!keep.has(old))await rm(path.join(root,old))
  }
  const folder=path.join(output,prefix)
  if(bins.length)for(const old of await readdir(folder))if(/^pack\d+$/.test(old)&&!bins.some(bin=>bin.root===prefix+old)){
    const obsolete=path.join(folder,old)
    for(const file of await readdir(obsolete))await rm(path.join(obsolete,file))
    await rmdir(obsolete)
  }
  config.subPackages=packages;delete config.subpackages
  const resolver=`const morebitMotions={${loaders.join(',')}};\n`+
    `getApp().morebitAnimation=function(name){const load=morebitMotions[name];if(!load)return Promise.reject(new Error('动作尚未打包'));return load().then(data=>new Promise((resolve,reject)=>{const filePath=wx.env.USER_DATA_PATH+'/morebit-'+name;wx.getFileSystemManager().writeFile({filePath,data,encoding:'base64',success:()=>resolve(filePath),fail:reject})}))};\n`
  await writeFile(appFile,JSON.stringify(config,null,2)+'\n')
  await writeFile(scriptFile,script+hook+resolver)
  return {animations:names.length,packages:bins.length}
}
export function wechatArtPlugin(){
  return {name:'morebit-wechat-art',enforce:'post',apply:'build',
    writeBundle:{order:'post',sequential:true,async handler(options){
      if(process.env.UNI_PLATFORM!=='mp-weixin')return
      const output=process.env.UNI_OUTPUT_DIR||options.dir
      if(output&&await stat(path.join(output,'app.js')).catch(()=>null))await packWechatArt(output)
    }}}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  packWechatArt(path.resolve(process.argv[2])).then(console.log).catch(error=>{console.error(error.message);process.exitCode=1})
}
