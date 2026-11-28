import { createServer, type IncomingMessage } from 'node:http'
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import pg from 'pg'
import { validateChange } from './validation.ts'

const derive=promisify(scrypt)
class HttpError extends Error {
  status:number
  constructor(status:number,message:string){super(message);this.status=status}
}
async function readBody(req:IncomingMessage) {
  if(!(req.headers['content-type']||'').startsWith('application/json'))throw new HttpError(415,'请求格式应为 JSON')
  let bytes=0
  const chunks:Buffer[]=[]
  for await(const chunk of req){bytes+=chunk.length;if(bytes>1048576)throw new HttpError(413,'请分批同步');chunks.push(chunk)}
  try{const result=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(result&&typeof result==='object'&&!Array.isArray(result))return result}catch{}
  throw new HttpError(400,'请求数据无效')
}
const digest=(token:string)=>createHash('sha256').update(token).digest('hex')
export async function createApi(connectionString:string, origins:string[]=[]) {
  const pool=new pg.Pool({connectionString,max:10})
  await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'))
  const attempts=new Map<string,{since:number;count:number}>()
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Type','application/json; charset=utf-8')
    res.setHeader('Vary','Origin')
    const respond=(status:number,body:object)=>{res.writeHead(status);res.end(JSON.stringify(body))}
    try{
      const origin=req.headers.origin
      if(origin){
        if(!origins.includes(origin)&&!['tauri://localhost','http://tauri.localhost','https://tauri.localhost'].includes(origin))throw new HttpError(403,'该客户端来源尚未配置')
        res.setHeader('Access-Control-Allow-Origin',origin)
        res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type')
        res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS')
      }
      if(req.method==='OPTIONS'){res.writeHead(204);res.end();return}
      if(req.method!=='POST'||!['/api/register','/api/login','/api/sync','/api/logout'].includes(req.url??''))throw new HttpError(404,'没有这个接口')
      const body=await readBody(req)
      if(req.url==='/api/register'||req.url==='/api/login'){
        const now=Date.now(),ip=req.socket.remoteAddress||''
        for(const [key,entry] of attempts)if(now-entry.since>60000)attempts.delete(key)
        const bucket=attempts.get(ip)??{since:now,count:0}
        bucket.count++;attempts.set(ip,bucket)
        if(bucket.count>35)throw new HttpError(429,'请求过于频繁，请稍后再试')
        const email=typeof body.email==='string'?body.email.trim().toLowerCase():''
        if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||typeof body.password!=='string'||body.password.length<10||body.password.length>256)throw new HttpError(400,'请填写有效邮箱及 10 至 256 位密码')
        let account:string
        if(req.url==='/api/register'){
          const salt=randomBytes(16).toString('hex'),hash=(await derive(body.password,salt,64) as Buffer).toString('hex')
          const result=await pool.query('INSERT INTO accounts(id,email,password_salt,password_hash) VALUES($1,$2,$3,$4) ON CONFLICT(email) DO NOTHING RETURNING id',[randomUUID(),email,salt,hash])
          if(!result.rowCount)throw new HttpError(409,'该邮箱无法注册，请尝试登录')
          account=result.rows[0].id
        }else{
          const result=await pool.query('SELECT id,password_salt,password_hash FROM accounts WHERE email=$1',[email])
          const user=result.rows[0],hash=await derive(body.password,user?.password_salt??'morebit-unknown-account',64) as Buffer
          if(!user||!timingSafeEqual(hash,Buffer.from(user.password_hash,'hex')))throw new HttpError(401,'邮箱或密码错误')
          account=user.id
        }
        const token=randomBytes(32).toString('base64url')
        await pool.query("INSERT INTO sessions(digest,account,expires) VALUES($1,$2,now()+interval '30 days')",[digest(token),account])
        respond(200,{token});return
      }
      const token=req.headers.authorization?.match(/^Bearer ([a-zA-Z0-9_-]{43})$/)?.[1]
      if(!token)throw new HttpError(401,'请重新登录')
      const session=await pool.query('SELECT account FROM sessions WHERE digest=$1 AND expires>now()',[digest(token)])
      if(!session.rowCount)throw new HttpError(401,'登录已过期，请重新登录')
      if(req.url==='/api/logout'){await pool.query('DELETE FROM sessions WHERE digest=$1',[digest(token)]);respond(200,{});return}
      if(!Array.isArray(body.changes)||body.changes.length>100||!body.changes.every(validateChange)||!Number.isSafeInteger(body.cursor)||body.cursor<0)throw new HttpError(400,'同步数据格式无效')
      const account=session.rows[0].account,db=await pool.connect()
      try{
        await db.query('BEGIN')
        const lock=await db.query('SELECT revision FROM accounts WHERE id=$1 FOR UPDATE',[account])
        let revision=Number(lock.rows[0].revision)
        if(body.cursor>revision)throw new HttpError(409,'同步位置与此账本不符')
        const accepted=[],conflicts=[],denied:string[]=[]
        for(const change of body.changes){
          const replay=await db.query('SELECT key,version FROM operations WHERE account=$1 AND id=$2',[account,change.opId])
          if(replay.rowCount){
            if(replay.rows[0].key!==change.key)throw new HttpError(409,'操作记录不一致')
            accepted.push({key:change.key,opId:change.opId,version:Number(replay.rows[0].version)});continue
          }
          const existing=await db.query('SELECT version,value FROM ledger_items WHERE account=$1 AND key=$2',[account,change.key])
          const row=existing.rows[0],previous=Number(row?.version??0)
          if(previous!==change.base){conflicts.push({key:change.key,version:previous,value:row?.value??null});continue}
          if(change.key.startsWith('outfits/')&&change.value){
            const paid=[change.value.head,change.value.neck].filter(id=>id&&id!=='scarf').map(id=>'purchases/'+id)
            if(paid.length){
              const owned=await db.query("SELECT key FROM ledger_items WHERE account=$1 AND key=ANY($2::text[]) AND value <> 'null'::jsonb",[account,paid])
              if(owned.rowCount!==paid.length){denied.push(change.key);conflicts.push({key:change.key,version:previous,value:row?.value??null});continue}
            }
          }
          if(change.key.startsWith('purchases/')){
            const rows=await db.query("SELECT key,value FROM ledger_items WHERE account=$1 AND (key LIKE 'rewards/%' OR key LIKE 'purchases/%') AND value <> 'null'::jsonb",[account])
            const days=rows.rows.filter(r=>r.key.startsWith('rewards/'))
            const available=new Set(days.map(r=>'d'+String(r.value).replaceAll('-','')))
            for(let week=1;week<=Math.floor(days.length/7);week++)available.add('w'+week)
            for(const item of rows.rows.filter(r=>r.key.startsWith('purchases/')))for(const coin of item.value.coins)available.delete(coin)
            if(!change.value.coins.every((coin:string)=>available.has(coin))){conflicts.push({key:change.key,version:previous,value:row?.value??null});continue}
          }
          revision++
          await db.query('INSERT INTO ledger_items(account,key,version,value) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT(account,key) DO UPDATE SET version=excluded.version,value=excluded.value',[account,change.key,revision,JSON.stringify(change.value)])
          await db.query('INSERT INTO operations(account,id,key,version) VALUES($1,$2,$3,$4)',[account,change.opId,change.key,revision])
          accepted.push({key:change.key,opId:change.opId,version:revision})
        }
        await db.query('UPDATE accounts SET revision=$2 WHERE id=$1',[account,revision])
        const updates=await db.query('SELECT key,version,value FROM ledger_items WHERE account=$1 AND version>$2 ORDER BY version LIMIT 201',[account,body.cursor])
        const changes=updates.rows.slice(0,200).map(item=>({...item,version:Number(item.version)}))
        const more=updates.rows.length>200,cursor=more?changes.at(-1).version:revision
        await db.query('COMMIT');respond(200,{accepted,conflicts,changes,cursor,more,denied})
      }catch(error){await db.query('ROLLBACK');throw error}finally{db.release()}
    }catch(error){if(error instanceof HttpError)respond(error.status,{error:error.message});else respond(500,{error:'服务暂时无法保存，请重试'})}
  })
  return {server,pool}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(!process.env.DATABASE_URL)throw Error('请配置 DATABASE_URL')
  const {server,pool}=await createApi(process.env.DATABASE_URL,(process.env.MOREBIT_ORIGINS||'').split(',').map(item=>item.trim()).filter(Boolean))
  server.listen(Number(process.env.PORT||8787),process.env.HOST||'127.0.0.1',()=>console.log('MoreBit sync is listening'))
  process.once('SIGTERM',()=>server.close(()=>void pool.end()))
}
