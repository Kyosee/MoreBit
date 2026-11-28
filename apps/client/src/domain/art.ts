import { ref, watch, type Ref } from 'vue'

const pending=new Map<string,Promise<string>>()
export function animationPath(name:Ref<string>,fallback:Ref<string>){
  const src=ref('')
  watch([name,fallback],([current,portrait],_,cleanup)=>{
    let valid=true
    cleanup(()=>{valid=false})
    // #ifdef MP-WEIXIN
    if(current.endsWith('.gif')||current.includes('/frames-')||current.includes('/worn-')){
      const app=getApp() as {morebitAnimation?:(file:string)=>Promise<string>}
      if(app?.morebitAnimation){
        src.value=portrait
        const file=current.slice(current.lastIndexOf('/')+1)
        if(!pending.has(file))pending.set(file,app.morebitAnimation(file).catch(problem=>{pending.delete(file);throw problem}))
        pending.get(file)!.then(value=>{if(valid)src.value=value}).catch(()=>{})
        return
      }
    }
    // #endif
    src.value=current
  },{immediate:true})
  return src
}
