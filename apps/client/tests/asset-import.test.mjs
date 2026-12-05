import test from 'node:test'
import assert from 'node:assert/strict'
import {parseAssetText,ocrRows} from '../src/domain/asset-import.ts'
test('收益支持正负号，错误千分位和混合币种不会静默转换',()=>{
  assert.equal(parseAssetText('日收益 +12.34','2026-12-04').dailyReturn,'12.34')
  assert.equal(parseAssetText('日收益 −12.34','2026-12-04').dailyReturn,'-12.34')
  assert.equal(parseAssetText('当前金额 1,2,34.00','2026-12-04').amount,undefined)
  assert.equal(parseAssetText('人民币\n美元\n当前金额 100.00','2026-12-04').currency,'MIXED')
})
const today='2026-12-04'
test('定期字段可跨行，保留真实利率和日期',()=>{
  const draft=parseAssetText('建设银行\n产品名称：整存整取\n存入金额\n50,000.00\n年利率 1.55%\n起息日期 2026年6月4日\n到期日期 2027-06-04\n币种 人民币',today)
  assert.equal(draft.amount,'50000.00');assert.equal(draft.rate,'1.55');assert.equal(draft.start,'2026-06-04');assert.equal(draft.type,'term');assert.equal(draft.currency,'CNY')
})
test('市值与本金冲突、汇总金额、遮挡和营销页不猜数字',()=>{
  for(const source of ['总资产 200,000.00','存入金额 ****','立即购买\n余额 100.00','当前市值 123.00\n本金 120.00']){
    assert.equal(parseAssetText(source,today).amount,undefined)
  }
})
test('七日年化和业绩比较基准不填入固定利率，昨日需明确截图日期',()=>{
  const draft=parseAssetText('余额宝\n持有金额 10,000.00\n七日年化 2.5%\n昨日收益 0.55',today)
  assert.equal(draft.amount,'10000.00');assert.equal(draft.rate,undefined);assert.equal(draft.dailyReturn,'0.55');assert.equal(draft.returnDate,undefined);assert.ok(draft.warnings.length)
})
test('外币明确标记，负收益保留，累计净值不覆盖单位净值',()=>{
  const draft=parseAssetText('币种 USD\n持仓金额 100.00\n当日收益 -1.25\n收益日期 2026-12-03\n累计净值 5.0\n单位净值 1.23',today)
  assert.equal(draft.currency,'USD');assert.equal(draft.dailyReturn,'-1.25');assert.equal(draft.price,'1.23');assert.equal(draft.returnDate,'2026-12-03')
})
test('现金产品详情页的总金额作为单笔金额；同一行并排的收益按标签取值',()=>{
  const draft=parseAssetText(['朝朝宝','总金额(元)','52,300.00','昨日收益(元) 1.93 累计收益(元) 286.41','七日年化收益率 1.35%','万份收益 0.3712'],today)
  assert.equal(draft.amount,'52300.00');assert.equal(draft.dailyReturn,'1.93');assert.equal(draft.type,'wealth');assert.equal(draft.rate,undefined)
  for(const source of ['总金额 52,300.00','总资产 200,000.00\n总金额 200,000.00\n七日年化 2.1%','持有金额 1,2,34.00累计收益 5.00']){
    assert.equal(parseAssetText(source,today).amount,undefined,source)
  }
})
test('文字框按同行位置合并，包含金额的原文不自动纠错',()=>{
  const rows=ocrRows([{text:'100.25',poly:[[100,10],[150,10],[150,30],[100,30]]},{text:'持有金额',poly:[[0,10],[80,10],[80,30],[0,30]]}])
  assert.deepEqual(rows,['持有金额 100.25']);assert.equal(parseAssetText(rows,today).amount,'100.25')
  assert.equal(parseAssetText('持有金额 10O.25',today).amount,undefined)
})
