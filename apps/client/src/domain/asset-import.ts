import { t } from './i18n.ts'
import { banks, day, type Kind } from './finance.ts'

export type AssetDraft = {
  name?: string; institution?: string; type?: Kind; amount?: string; rate?: string
  start?: string; end?: string; units?: string; price?: string; priceDate?: string; code?: string
  dailyReturn?: string; returnDate?: string; currency?: string; warnings: string[]; text: string
}
export type OcrLine = { text: string; poly?: [number, number][] }

/** Join nearby label/value boxes, without relying on a bank's fixed screen coordinates. */
export function ocrRows(items: OcrLine[]): string[] {
  const positioned = items.filter(item => item.poly?.length).map(item => {
    const ys = item.poly!.map(p => p[1]), xs = item.poly!.map(p => p[0])
    return { text:item.text, x:Math.min(...xs), y:(Math.max(...ys)+Math.min(...ys))/2, height:Math.max(...ys)-Math.min(...ys) }
  }).sort((a,b)=>a.y-b.y || a.x-b.x)
  if (positioned.length !== items.length) return items.map(item => item.text)
  const rows: typeof positioned[] = []
  for (const item of positioned) {
    const row = rows[rows.length-1]
    if (row && Math.abs(row[0].y-item.y) < Math.min(row[0].height,item.height)*.55) row.push(item)
    else rows.push([item])
  }
  return rows.map(row=>row.sort((a,b)=>a.x-b.x).map(item=>item.text).join(' '))
}

export function parseAssetText(input: string | string[], today: string): AssetDraft {
  const lines = (Array.isArray(input) ? input : input.split(/\r?\n/)).map(line=>line.trim()).filter(Boolean)
  const text = lines.join('\n'), compact = text.replace(/\s/g,''), warnings: string[] = []
  const draft: AssetDraft = { text, warnings }
  // `inline`: a number may be followed by the next label on the same row, e.g. "昨日收益 1.93 累计收益 286.41".
  const pick = (aliases: string[], pattern: RegExp, label: string, inline = false): string | undefined => {
    const values: string[] = []
    const beforeLabel = new RegExp(pattern.source.replace(/\$$/, '(?=[\\u4e00-\\u9fff])'))
    for (let i=0;i<lines.length;i++) {
      const line=lines[i].replace(/\s/g,'')
      for(const alias of aliases) {
        if(!line.startsWith(alias))continue
        let tail=line.slice(alias.length).replace(/^[（(](?:元|人民币|%|份|股)[）)]/,'').replace(/^[:：]/,'')
        if(!tail)tail=(lines[i+1]||'').replace(/\s/g,'')
        const match=tail.match(pattern)??(inline?tail.match(beforeLabel):null)
        if(match)values.push(match[1])
      }
    }
    const unique=[...new Set(values)]
    if(unique.length>1){warnings.push(t('{label}存在多个值，请按单笔资产核对', { label: label }));return}
    return unique[0]
  }
  const amountPattern=/^[¥￥]?([+−-]?(?:\d{1,3}(?:[,，]\d{3})+|\d+)(?:\.\d{1,2})?)(?:元|人民币)?$/
  const cleanMoney=(raw?:string)=>raw?.replace(/[,，]/g,'').replace(/^−/,'-').replace(/^\+/,'')
  // Cash products such as 余额宝, 零钱通 and 朝朝宝 label their own balance 总金额; portfolio pages say 总资产.
  const cashProduct=/七日年化|7日年化|万份收益/.test(compact)&&!/总资产|资产总额/.test(compact)
  draft.amount=cleanMoney(pick(['持有金额','持仓金额','当前金额','持仓市值','当前市值','现有市值','资产余额','存款本金','存入金额','本金','余额',...(cashProduct?['总金额']:[])],amountPattern,t('金额'),true))
  // A portfolio total is never a product amount.
  if(!draft.amount&&/总资产|总金额|资产总额/.test(compact))warnings.push(t('截图可能是资产汇总页，请补充单笔持仓详情'))
  draft.name=pick(['产品名称','基金名称','存款名称','证券名称'],/^([^:：]{2,60})$/,t('产品名称'))
  draft.institution=banks.find(bank=>bank!=='其他机构'&&compact.includes(bank))
  if(/定期|整存整取|大额存单/.test(compact))draft.type='term'
  else if(/活期存款/.test(compact))draft.type='demand'
  else if(/股票|证券持仓|股数/.test(compact))draft.type='stock'
  else if(/货币基金|七日年化|7日年化|万份收益/.test(compact))draft.type='wealth'
  else if(/基金|单位净值/.test(compact))draft.type=/理财产品/.test(compact)?'wealth':'fund'
  else if(/理财/.test(compact))draft.type='wealth'
  else if(/国债|债券/.test(compact))draft.type='bond'
  draft.rate=pick(['执行年利率','合同年利率','存款年利率','年利率'],/^(\d+(?:\.\d+)?)%$/,t('年利率'))
  if(/业绩比较基准|七日年化|7日年化/.test(compact))warnings.push(t('业绩比较基准、七日年化仅供参考，不作为固定利率填入'))
  const datePattern=/^(\d{4}[-年/.]\d{1,2}[-月/.]\d{1,2})日?(?:\s.*)?$/
  const cleanDate=(raw?:string)=>{if(!raw)return;const parts=raw.split(/[-年/月.]/);const value=parts.map((p,i)=>i? p.padStart(2,'0'):p).join('-');return Number.isFinite(day(value))?value:undefined}
  draft.start=cleanDate(pick(['起息日期','起息日','存入日期','开户日期','买入日期'],datePattern,t('起始日')))
  draft.end=cleanDate(pick(['到期日期','到期日'],datePattern,t('到期日')))
  draft.priceDate=cleanDate(pick(['净值日期','净值日','估值日期'],datePattern,t('净值日期')))
  draft.returnDate=cleanDate(pick(['收益日期','收益日'],datePattern,t('收益日期')))
  draft.dailyReturn=cleanMoney(pick(['昨日收益','当日收益','日收益'],amountPattern,t('每日收益'),true))
  if(draft.dailyReturn&&!draft.returnDate)warnings.push(t('已识别收益金额，请确认对应日期；“昨日”以截图拍摄日为准'))
  draft.units=pick(['持有份额','持仓份额','总份额','持有股数'],/^(\d[\d,，]*(?:\.\d{1,6})?)(?:份|股)?$/,t('份额'))?.replace(/[,，]/g,'')
  draft.price=pick(['单位净值','每份净值','当前价格'],/^[¥￥]?(\d+(?:\.\d{1,6})?)(?:元)?$/,t('价格'))
  draft.code=pick(['产品代码','基金代码','证券代码'],/^((?:sh|sz)?\d{6})$/i,t('产品代码'))
  const currencies=[...new Set([...compact.matchAll(/人民币|CNY|RMB|美元|USD|港币|HKD|欧元|EUR|日元|JPY/gi)].map(m=>({人民币:'CNY',RMB:'CNY',美元:'USD',港币:'HKD',欧元:'EUR',日元:'JPY'}[m[0]]||m[0].toUpperCase())))]
  if(currencies.length===1)draft.currency=currencies[0]
  if(currencies.length>1){draft.currency='MIXED';warnings.push(t('截图包含多个币种，请拆成单笔资产后核对'))}
  if(draft.currency&&draft.currency!=='CNY')warnings.push(t('识别到{currency}，请换算为当前账本币种后填写；不会自动换算', { currency: draft.currency }))
  if(draft.start&&draft.start>today){draft.start=undefined;warnings.push(t('起始日晚于今天，请核对'))}
  if(/立即购买|立即申购/.test(compact)&&!/持有|持仓|存款本金|存入金额/.test(compact)){draft.amount=undefined;warnings.push(t('可能是产品介绍页，不能直接视为已持有资产'))}
  if(!draft.amount)warnings.push(t('未找到唯一的单笔资产金额，请手动填写'))
  return draft
}
