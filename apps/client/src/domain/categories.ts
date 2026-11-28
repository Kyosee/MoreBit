export const categoryGroups: Record<string, string[]> = {
  餐饮: ['早餐','午餐','晚餐','外卖','火锅聚餐','咖啡','奶茶','零食甜点','水果','买菜生鲜','超市食品'],
  出行: ['地铁公交','打车','共享单车','加油充电','停车','高铁机票','旅行住宿'],
  居家: ['房租','房贷','水电燃气','宽带话费','物业费','清洁家政','日用品','家具家电','维修'],
  购物: ['服饰鞋包','美妆护肤','数码产品','网购','快递邮寄'],
  娱乐: ['电影演出','音乐','游戏','会员订阅','运动健身','球类','旅行门票'],
  健康: ['看病挂号','药品','体检','牙科','护理'],
  学习: ['图书','课程培训','文具','考试报名'],
  家庭: ['孩子用品','学费','宠物用品','宠物看诊','礼物','人情往来','公益捐赠','其他']
}
export const incomeCategories=['工资','奖金','兼职','报销','红包','礼金','利息分红','二手出售','其他收入']
export const commonExpenses=['早餐','午餐','晚餐','外卖','咖啡','地铁公交','买菜生鲜','日用品']
export const defaultFixed=['房租','房贷','水电燃气','宽带话费','物业费','会员订阅']
const actions: [string, RegExp][] = [
  ['hotpot',/火锅|火鍋|涮肉|麻辣烫|海底捞|串串/],
  ['coffee',/咖啡|奶茶|饮品|喝茶/], ['grocery',/买菜|生鲜|水果|超市食品/],
  ['meal',/餐饮|早餐|午餐|晚餐|外卖|吃饭|甜点|零食/],
  ['book',/图书|书店|阅读|买书|学习|课程|文具|考试|学费/],
  ['ticket',/交通|出行|地铁|公交|车票|打车|高铁|共享单车|加油|停车|机票|旅行/],
  ['exercise',/运动|健身|跑步|球类|篮球|足球|游泳/],
  ['music',/音乐|演出|电影|游戏|会员订阅|娱乐/],
  ['medicine',/看病|挂号|药品|体检|牙科|护理|医疗|看诊/],
  ['savings',/工资|收入|奖金|分红|兼职|红包|报销|退款|转存|利息|礼金/],
  ['shopping',/购物|网购|日用品|服饰|鞋包|美妆|数码|家具|礼物|快递|用品/]
]
export function reaction(note:string,category:string) {
  return actions.find(([,pattern])=>pattern.test(note))?.[0] ?? actions.find(([,pattern])=>pattern.test(category))?.[0] ?? 'happy'
}
export const reactionCaption: Record<string,string>={hotpot:'正在涮火锅',coffee:'正在喝一杯热饮',grocery:'正在收拾菜篮',meal:'准备开饭了',book:'翻开了书',ticket:'准备出门了',exercise:'开始运动了',music:'跟着音乐打拍子',medicine:'在整理医药包',savings:'存下了一枚金币',shopping:'正在拆购物袋',happy:'点亮了小屋'}
