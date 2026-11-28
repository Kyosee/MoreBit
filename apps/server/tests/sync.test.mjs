import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {createApi} from '../server.ts'

test('两台设备离线记录、幂等重试、并发、删除和账号隔离', async context=>{
  if(!process.env.TEST_DATABASE_URL)throw Error('设置 TEST_DATABASE_URL 为测试用 PostgreSQL 连接串')
  const {server,pool}=await createApi(process.env.TEST_DATABASE_URL,['http://127.0.0.1:5173'])
  server.listen(0,'127.0.0.1');await once(server,'listening')
  const endpoint=`http://127.0.0.1:${server.address().port}/api/`
  const suffix=randomUUID()+'@example.test'
  context.after(async()=>{await new Promise(resolve=>server.close(resolve));await pool.query('DELETE FROM accounts WHERE email IN ($1,$2)',['one'+suffix,'two'+suffix]);await pool.end()})
  const post=async(path,body,token='')=>{
    const response=await fetch(endpoint+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)})
    return {status:response.status,...await response.json()}
  }
  const credentials={email:'one'+suffix,password:randomUUID()}
  const primary=await post('register',credentials),second=await post('login',credentials)
  assert.equal(primary.status,200);assert.equal(second.status,200)
  const other=await post('register',{...credentials,email:'two'+suffix})
  const sync=(token,cursor,changes)=>post('sync',{cursor,changes},token)
  const write=(id,base,cents=1200)=>({key:'entries/'+id,opId:randomUUID(),base,value:{id,date:'2026-11-15',flow:'expense',cents,category:'午餐',note:'午饭'}})
  const change=write('first',0)
  const result=await sync(primary.token,0,[change]);assert.equal(result.status,200);assert.equal(result.cursor,1)
  const replay=await sync(primary.token,0,[change]);assert.equal(replay.cursor,1);assert.equal(replay.accepted[0].version,1)
  const device2=await sync(second.token,0,[]);assert.equal(device2.changes[0].value.cents,1200)
  const concurrent=await Promise.all([sync(primary.token,1,[write('a',0)]),sync(second.token,1,[write('b',0)])])
  assert.deepEqual(concurrent.map(row=>row.status),[200,200])
  const merged=await sync(primary.token,0,[]);assert.equal(merged.changes.length,3)
  const updated=await sync(primary.token,merged.cursor,[write('first',1,1600)])
  const conflict=await sync(second.token,1,[write('first',1,1700)]);assert.equal(conflict.conflicts[0].value.cents,1600)
  const remove=await sync(primary.token,updated.cursor,[{key:'entries/first',base:updated.cursor,opId:randomUUID(),value:null}])
  assert.equal(remove.changes[0].value,null)
  const zombie=await sync(second.token,1,[write('first',1)]);assert.equal(zombie.conflicts[0].value,null)
  assert.deepEqual((await sync(other.token,0,[])).changes,[])
  const reward=date=>({key:'rewards/'+date,opId:randomUUID(),base:0,value:date})
  await sync(primary.token,0,[reward('2026-11-14'),reward('2026-11-15')])
  const purchase=(id,coins)=>({key:'purchases/'+id,opId:randomUUID(),base:0,value:{id,coins}})
  const purchases=await Promise.all([sync(primary.token,0,[purchase('daisy',['d20261114'])]),sync(second.token,0,[purchase('bow',['d20261114','d20261115'])])])
  assert.equal(purchases.filter(r=>r.accepted.length===1).length,1);assert.equal(purchases.filter(r=>r.conflicts.length===1).length,1)
  const outfit={key:'outfits/samoyed',opId:randomUUID(),base:0,value:{id:'samoyed',head:'',neck:'scarf'}}
  assert.equal((await sync(primary.token,0,[outfit])).accepted.length,1)
  assert.ok((await sync(second.token,0,[])).changes.some(row=>row.key===outfit.key&&row.value.neck==='scarf'))
  const unowned={key:'outfits/cat',opId:randomUUID(),base:0,value:{id:'cat',head:'beret',neck:''}}
  assert.deepEqual((await sync(primary.token,0,[unowned])).denied,[unowned.key])
  assert.equal((await sync(primary.token,0,[{...write('bad',0),value:{id:'bad',flow:'expense'}}])).status,400)
  assert.equal((await post('logout',{},second.token)).status,200)
  assert.equal((await sync(second.token,0,[])).status,401)
})
