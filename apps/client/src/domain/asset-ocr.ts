import { t } from './i18n.ts'
import type { OcrLine } from './asset-import'

export function recognizeAssetImage(image: Blob, progress: (status: string) => void, signal: AbortSignal): Promise<OcrLine[]> {
  // #ifdef H5
  if (typeof Worker !== 'function' || typeof WebAssembly !== 'object' || typeof OffscreenCanvas !== 'function') return Promise.reject(Error(t('当前设备不支持本地识别，可使用粘贴文字或手动录入')))
  return new Promise((resolve,reject)=>{
    let worker:Worker|undefined, finished=false
    const urls:string[]=[]
    const controller=new AbortController()
    const finish=()=>{finished=true;clearTimeout(timer);controller.abort();worker?.terminate();urls.forEach(url=>URL.revokeObjectURL(url));signal.removeEventListener('abort',abort)}
    const abort=()=>{finish();reject(Error(t('已取消识别，填写内容仍保留')))}
    const timer=setTimeout(()=>{finish();reject(Error(t('识别耗时过长，可裁切单笔持仓后重试')))},180000)
    signal.addEventListener('abort',abort,{once:true})
    if(signal.aborted){abort();return}
    // Name the failing step, so a runtime problem is not reported as a network problem.
    const fallback={
      load:t('本地识别组件加载失败，请重启应用后重试；也可粘贴图片文字或手动录入。'),
      model:t('识别模型下载失败，请检查网络后重试；也可粘贴图片文字或手动录入。'),
      engine:t('本地识别组件无法启动，可能是设备内存不足；可粘贴图片文字或手动录入。'),
      predict:t('这张图片未能识别，可裁切成单笔持仓后重试，或粘贴图片文字。'),
    }
    let stage:keyof typeof fallback='load'
    void (async()=>{
      try {
        progress(t('正在准备本地识别模型，首次使用需要下载…'))
        const {PaddleOCR}=await import('@paddleocr/paddleocr-js')
        stage='model'
        for(const name of ['PP-OCRv5_mobile_det','PP-OCRv5_mobile_rec']) {
          const url='https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/'+name+'_onnx_infer.tar'
          let cache:Cache|undefined
          try{cache=await caches.open('morebit-ocr-ppv5-v1')}catch{/* Optional resource cache. */}
          let response=await cache?.match(url)
          // The model host reflects Origin without Vary; bypass the shared HTTP cache, then use our per-origin resource cache.
          if(!response){response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:controller.signal});if(!response.ok)throw Error(t('模型下载失败，请检查网络后重试'));try{await cache?.put(url,response.clone())}catch{/* Continue in memory. */}}
          const blob=await response.blob()
          if(finished)return
          urls.push(URL.createObjectURL(blob))
        }
        const runtimeUrl=new URL('ocr-runtime/',document.baseURI).href
        stage='engine'
        const engine=await PaddleOCR.create({worker:{createWorker:()=>{
          if(finished)throw Error(t('识别已取消'))
          worker=new Worker(runtimeUrl+'paddle-worker.js',{type:'module'})
          worker.addEventListener('error',()=>{finish();reject(Error(t('识别资源无法启动，可检查网络或改用粘贴文字')))},{once:true})
          return worker
        }},textDetectionModelName:'PP-OCRv5_mobile_det',textRecognitionModelName:'PP-OCRv5_mobile_rec',textDetectionModelAsset:{url:urls[0]},textRecognitionModelAsset:{url:urls[1]},textRecognitionBatchSize:1,ortOptions:{backend:'wasm',numThreads:1,wasmPaths:runtimeUrl}})
        if(finished)return
        stage='predict'
        progress(t('正在本机识别文字，图片不会上传…'))
        const results=await engine.predict(image,{textDetLimitSideLen:1280,textDetLimitType:'max',textRecScoreThresh:.35})
        if(!finished){finish();resolve(results[0].items)}
      }catch(error){
        if(finished)return
        finish()
        const message=error instanceof Error?error.message:''
        console.warn('[ocr] '+stage+' failed:',message||error)
        // The stage message is the one to show; the original error is only for the log above.
        reject(Error(fallback[stage]))
      }
    })()
  })
  // #endif
  // #ifndef H5
  return Promise.reject(Error(t('此平台暂不支持本地图片识别，可粘贴系统提取的文字或手动录入')))
  // #endif
}
