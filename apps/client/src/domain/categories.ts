import type { Flow } from './finance'

export const categoryGroups: Record<string,string[]> = {
  餐饮: ['早餐','午餐','晚餐','外卖','火锅聚餐','咖啡','奶茶','零食甜点','夜宵','饮用水'],
  生鲜: ['买菜生鲜','水果','肉蛋水产','米面粮油','乳品','超市食品'],
  出行: ['地铁公交','打车','共享单车','加油充电','停车','高速过路费','车辆保养','洗车','车险','租车'],
  旅行: ['高铁机票','旅行住宿','旅行门票','行李寄存','签证证件','旅游团费'],
  居家: ['房租','房贷','水电燃气','宽带话费','物业费','清洁家政','日用品','家具家电','维修','搬家','供暖费'],
  购物: ['服饰鞋包','美妆护肤','数码产品','网购','快递邮寄','配饰','鲜花绿植','理发'],
  文娱: ['电影演出','音乐','游戏','会员订阅','展览博物馆','桌游','摄影'],
  运动: ['运动健身','球类','游泳','运动装备','场地租用'],
  健康: ['看病挂号','药品','体检','牙科','护理','验光配镜','疫苗','商业保险'],
  学习: ['图书','课程培训','文具','考试报名','打印复印','软件工具'],
  家庭: ['孩子用品','学费','托育','长辈赡养','家庭照护'],
  养宠: ['宠物口粮','宠物用品','猫砂尿垫','宠物看诊','宠物洗护','宠物寄养'],
  人情: ['礼物','人情往来','婚庆礼金','节日红包','公益捐赠','聚会活动'],
  其他: ['手续服务费','遗失赔付','其他']
}
export const incomeCategories=['工资','奖金','兼职','报销','红包','礼金','利息分红','二手出售','补贴津贴','奖学金','租金收入','稿酬','佣金提成','其他收入']
export const refundCategories=['退款','消费退货','订单取消','价格保护','押金退回','退票退款','报销','其他退款']
export const commonExpenses=['早餐','午餐','晚餐','外卖','咖啡','地铁公交','买菜生鲜','日用品']
export const defaultFixed=['房租','房贷','水电燃气','宽带话费','物业费','会员订阅','供暖费','商业保险']

// Keep stored labels intact. A search word suggests a category but never renames an existing entry.
const aliases: Record<string,string> = {
  地铁公交:'地铁 公交 公交卡 交通卡 通勤 巴士', 打车:'出租车 滴滴 网约车 出租', 共享单车:'骑车 自行车 单车',
  加油充电:'汽油 电车充电 充电桩', 高速过路费:'通行费 ETC 路桥费', 高铁机票:'飞机 火车 动车 航班',
  旅行住宿:'酒店 民宿 旅馆', 旅行门票:'景点 乐园', 买菜生鲜:'菜市场 蔬菜 菜钱', 超市食品:'便利店 商超',
  早餐:'早饭 早点', 午餐:'中饭 午饭', 晚餐:'晚饭', 火锅聚餐:'涮肉 串串', 零食甜点:'蛋糕 面包 冰淇淋',
  奶茶:'珍珠奶茶 茶饮', 房租:'租房 租金', 宽带话费:'手机费 流量 网费', 水电燃气:'水费 电费 燃气费 煤气',
  会员订阅:'视频会员 自动续费 流媒体', 软件工具:'云盘 软件许可', 日用品:'纸巾 洗衣液', 看病挂号:'门诊 医院',
  药品:'买药 药店', 验光配镜:'眼镜 隐形眼镜', 宠物口粮:'猫粮 狗粮 鸟粮 猫条', 猫砂尿垫:'猫砂 尿垫',
  宠物看诊:'宠物医院 兽医', 托育:'托儿 幼儿园', 人情往来:'随礼 份子钱', 商业保险:'保费',
  价格保护:'价保 退差价', 押金退回:'退押金', 退票退款:'机票退款 火车退票', 兼职:'副业 零工', 佣金提成:'销售提成'
}

export function groupsFor(flow: Flow): Record<string,string[]> {
  if (flow === 'refund') return {退款:refundCategories}
  if (flow === 'income' || flow === 'salary') return {收入:incomeCategories}
  return categoryGroups
}
export function quickCategories(flow: Flow, selected: string, recent: string[]) {
  const defaults = flow === 'fixed' ? defaultFixed : flow === 'refund' ? refundCategories :
    flow === 'income' || flow === 'salary' ? incomeCategories : commonExpenses
  return [...new Set([selected,...recent,...defaults].filter(Boolean))].slice(0,8)
}
export function matchingCategories(groups: Record<string,string[]>, query: string) {
  const term=query.trim().toLowerCase()
  if (!term) return []
  return [...new Set(Object.entries(groups).flatMap(([group,items])=>items.filter(name=>
    [name,group,aliases[name] || ''].some(text=>text.toLowerCase().includes(term))
  )))]
}

const actions: [string, RegExp][] = [
  ['hotpot',/火锅|火鍋|涮肉|麻辣烫|海底捞|串串/],
  ['petcare',/宠物口粮|宠物用品|猫粮|狗粮|鸟粮|猫砂|宠物洗护|宠物寄养/],
  ['chores',/清洁|家政|扫地|拖地|搬家|维修/],['bills',/房租|房贷|水电|电费|话费|物业费|供暖费/],
  ['travel',/旅行住宿|行李寄存|签证证件|旅游团费|民宿|旅行门票/],
  ['coffee',/咖啡|奶茶|饮品|喝茶|饮用水/], ['grocery',/买菜|生鲜|水果|超市食品|肉蛋水产|米面粮油|乳品/],
  ['meal',/餐饮|早餐|午餐|晚餐|外卖|吃饭|甜点|零食|夜宵/],
  ['book',/图书|书店|阅读|买书|学习|课程|文具|考试|学费|打印|软件工具/],
  ['ticket',/交通|出行|地铁|公交|车票|打车|高铁|共享单车|加油|停车|机票|旅行|租车|过路费|行李|签证|旅游/],
  ['exercise',/运动|健身|跑步|球类|篮球|足球|游泳|场地租用/],
  ['music',/音乐|演出|电影|游戏|会员订阅|娱乐|桌游/],
  ['medicine',/看病|挂号|药品|体检|牙科|护理|医疗|看诊|配镜|疫苗/],
  ['savings',/工资|收入|奖金|分红|兼职|红包|报销|退款|转存|利息|礼金|稿酬|津贴|佣金|奖学金/],
  ['shopping',/购物|网购|日用品|服饰|鞋包|美妆|数码|家具|礼物|快递|用品|口粮|猫砂|配饰|鲜花/]
]
export function reaction(note:string,category:string,flow?:Flow) {
  const specific=actions.find(([,pattern])=>pattern.test(note))?.[0]
  if(specific) return specific
  if(flow==='income'||flow==='refund'||flow==='salary') return 'savings'
  // Outgoing gifts and red envelopes should not show the incoming-money action.
  if(flow==='expense'||flow==='fixed'){
    if(category==='节日红包'||category==='婚庆礼金')return 'happy'
  }
  return actions.find(([,pattern])=>pattern.test(category))?.[0] ?? 'happy'
}
export const reactionCaption: Record<string,string>={hotpot:'正在涮火锅',coffee:'正在喝一杯热饮',grocery:'正在收拾菜篮',meal:'准备开饭了',book:'翻开了书',ticket:'准备出门了',exercise:'开始运动了',music:'跟着音乐打拍子',medicine:'在整理医药包',savings:'存下了一枚金币',shopping:'正在拆购物袋',happy:'点亮了小屋',petcare:'在给食盆添粮',chores:'正在扫地',bills:'给账单盖章',travel:'在收拾行李'}
