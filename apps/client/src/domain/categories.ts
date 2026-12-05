import { currentLocale, t } from './i18n.ts'
import type { Flow } from './finance.ts'

export const categoryGroups: Record<string, string[]> = {
  餐饮: ['早餐', '午餐', '晚餐', '外卖', '火锅聚餐', '咖啡', '奶茶', '零食甜点', '夜宵', '饮用水'],
  生鲜: ['买菜生鲜', '水果', '肉蛋水产', '米面粮油', '乳品', '超市食品'],
  出行: ['地铁公交', '打车', '共享单车', '加油充电', '停车', '高速过路费', '车辆保养', '洗车', '车险', '租车'],
  旅行: ['高铁机票', '旅行住宿', '旅行门票', '行李寄存', '签证证件', '旅游团费'],
  居家: ['房租', '房贷', '还款', '水电燃气', '宽带话费', '物业费', '清洁家政', '日用品', '家具家电', '维修', '搬家', '供暖费', '利息支出'],
  购物: ['服饰鞋包', '美妆护肤', '数码产品', '网购', '快递邮寄', '配饰', '鲜花绿植', '理发'],
  文娱: ['电影演出', '音乐', '游戏', '会员订阅', '展览博物馆', '桌游', '摄影'],
  运动: ['运动健身', '球类', '游泳', '运动装备', '场地租用'],
  健康: ['看病挂号', '药品', '体检', '牙科', '护理', '验光配镜', '疫苗', '商业保险'],
  学习: ['图书', '课程培训', '文具', '考试报名', '打印复印', '软件工具'],
  家庭: ['孩子用品', '学费', '托育', '长辈赡养', '家庭照护'],
  养宠: ['宠物口粮', '宠物用品', '猫砂尿垫', '宠物看诊', '宠物洗护', '宠物寄养'],
  人情: ['礼物', '人情往来', '婚庆礼金', '节日红包', '公益捐赠', '聚会活动'],
  其他: ['手续服务费', '遗失赔付', '其他'],
}
export const incomeCategories = ['工资', '奖金', '兼职', '报销', '红包', '礼金', '利息分红', '二手出售', '补贴津贴', '奖学金', '租金收入', '稿酬', '佣金提成', '其他收入']
export const refundCategories = ['退款', '消费退货', '订单取消', '价格保护', '押金退回', '退票退款', '报销', '其他退款']
export const commonExpenses = ['早餐', '午餐', '晚餐', '外卖', '咖啡', '地铁公交', '买菜生鲜', '日用品']
export const defaultFixed = ['房租', '房贷', '还款', '利息支出', '水电燃气', '宽带话费', '物业费', '会员订阅', '供暖费', '商业保险']
export const transferCategories = ['账户转账', '信用卡还款', '偿还本金', '存款到期转出', '零钱提现', '转账']
export const debtFlowCategories = ['亲友借款', '借出周转', '收回借款', '代付垫款', '其他借贷']
export const adjustCategories = ['余额校准']

// Keep stored labels intact. A search word suggests a category but never renames an existing entry.
const aliases: Record<string, string> = {
  地铁公交: '地铁 公交 公交卡 交通卡 通勤 巴士', 打车: '出租车 滴滴 网约车 出租', 共享单车: '骑车 自行车 单车',
  加油充电: '汽油 电车充电 充电桩', 高速过路费: '通行费 ETC 路桥费', 高铁机票: '飞机 火车 动车 航班',
  旅行住宿: '酒店 民宿 旅馆', 旅行门票: '景点 乐园', 买菜生鲜: '菜市场 蔬菜 菜钱', 超市食品: '便利店 商超',
  早餐: '早饭 早点', 午餐: '中饭 午饭', 晚餐: '晚饭', 火锅聚餐: '涮肉 串串', 零食甜点: '蛋糕 面包 冰淇淋',
  奶茶: '珍珠奶茶 茶饮', 房租: '租房 租金', 宽带话费: '手机费 流量 网费', 水电燃气: '水费 电费 燃气费 煤气',
  会员订阅: '视频会员 自动续费 流媒体', 软件工具: '云盘 软件许可', 日用品: '纸巾 洗衣液', 看病挂号: '门诊 医院',
  药品: '买药 药店', 验光配镜: '眼镜 隐形眼镜', 宠物口粮: '猫粮 狗粮 鸟粮 猫条', 猫砂尿垫: '猫砂 尿垫',
  宠物看诊: '宠物医院 兽医', 托育: '托儿 幼儿园', 人情往来: '随礼 份子钱', 商业保险: '保费',
  价格保护: '价保 退差价', 押金退回: '退押金', 退票退款: '机票退款 火车退票', 兼职: '副业 零工', 佣金提成: '销售提成',
}

export function groupsFor(flow: Flow): Record<string, string[]> {
  if (flow === 'refund') return { 退款: refundCategories }
  if (flow === 'income' || flow === 'salary') return { 收入: incomeCategories }
  if (flow === 'transfer') return { 转账: transferCategories }
  if (flow === 'borrow' || flow === 'lend' || flow === 'collect') return { 借贷: debtFlowCategories }
  if (flow === 'adjust') return { 校准: adjustCategories }
  return categoryGroups
}
const groupIcons: Record<string, string> = {
  餐饮: 'utensils', 生鲜: 'salad', 出行: 'train-front', 旅行: 'plane', 居家: 'house', 购物: 'shopping-bag', 文娱: 'ticket', 运动: 'dumbbell',
  健康: 'heart-pulse', 学习: 'book-open', 家庭: 'baby', 养宠: 'paw-print', 人情: 'gift', 收入: 'wallet', 退款: 'rotate-ccw',
  转账: 'rotate-ccw', 借贷: 'hand-coins', 校准: 'settings',
}
const itemIcons: Record<string, string> = {
  早餐: 'croissant', 午餐: 'utensils', 晚餐: 'soup', 外卖: 'package-open', 咖啡: 'coffee', 奶茶: 'milk', 买菜生鲜: 'shopping-basket',
  日用品: 'shopping-bag', 夜宵: 'moon', 兼职: 'hand-coins', 利息分红: 'hand-coins', 红包: 'gift', 礼金: 'gift', 共享单车: 'bike',
}
export function categoryIcon(name: string, flow: Flow | 'yield') {
  if (flow === 'yield') return '/static/ui/hand-coins.svg'
  const groups = groupsFor(flow)
  const group = Object.keys(groups).find(key => groups[key].includes(name)) || '自定义'
  return '/static/ui/' + (itemIcons[name] || groupIcons[group] || 'tag') + '.svg'
}
export function quickCategories(flow: Flow, selected: string, recent: string[]) {
  const defaults = flow === 'fixed'
    ? defaultFixed
    : flow === 'refund'
      ? refundCategories
      : flow === 'income' || flow === 'salary'
        ? incomeCategories
        : flow === 'transfer'
          ? transferCategories
          : flow === 'borrow' || flow === 'lend' || flow === 'collect'
            ? debtFlowCategories
            : flow === 'adjust'
              ? adjustCategories
              : commonExpenses
  return [...new Set([selected, ...recent, ...defaults].filter(Boolean))].slice(0, 8)
}
export function matchingCategories(groups: Record<string, string[]>, query: string) {
  const term = query.trim().toLowerCase()
  if (!term) return []
  return [...new Set(Object.entries(groups).flatMap(([group, items]) => items.filter(name =>
    // English names are searchable too; the stored category stays the Chinese name.
    [name, group, aliases[name] || '', t(name), t(group)].some(text => text.toLowerCase().includes(term)),
  )))]
}

const presetCategories = [...new Set([
  ...Object.values(categoryGroups).flat(), ...incomeCategories, ...refundCategories, ...transferCategories, ...debtFlowCategories, ...adjustCategories,
  ...Object.keys(categoryGroups),
])]

/** The stored name for category text typed in the current language ("Lunch" is saved as 午餐); other text is kept as typed. */
export function categoryKey(text: string): string {
  const typed = text.trim()
  return presetCategories.find(name => t(name) !== name && t(name) === typed) ?? text
}

/** An English name in the text ("taxi", "metro"): the whole name first, then a word only one name uses. */
function englishCategory(names: string[], text: string) {
  const words = (value: string) => value.toLowerCase().split(/[^a-z']+/).filter(word => word.length >= 4)
  const typed = new Set(text.toLowerCase().split(/[^a-z']+/))
  const shown = names.map(name => ({ name, english: t(name).toLowerCase() })).filter(item => item.english !== item.name.toLowerCase())
  const whole = shown.find(item => new RegExp('(^|[^a-z])' + item.english.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z])').test(text.toLowerCase()))
  if (whole) return whole.name
  const count = new Map<string, number>()
  for (const item of shown) for (const word of new Set(words(item.english))) count.set(word, (count.get(word) ?? 0) + 1)
  return shown.find(item => words(item.english).some(word => count.get(word) === 1 && typed.has(word)))?.name
}

/** Picks the most likely stored category for free text such as a merchant or goods name. */
export function guessCategory(flow: Flow, ...texts: string[]) {
  const names = Object.values(groupsFor(flow)).flat()
  for (const raw of texts.filter(Boolean)) {
    const text = raw.toLowerCase()
    const hit = names.find(name => text.includes(name.toLowerCase()))
      ?? names.find(name => (aliases[name] || '').split(' ').some(word => word.length >= 2 && text.includes(word.toLowerCase())))
      ?? (currentLocale() === 'en' ? englishCategory(names, text) : undefined)
    if (hit) return hit
  }
  return flow === 'income' || flow === 'salary'
    ? '其他收入'
    : flow === 'refund'
      ? '其他退款'
      : flow === 'transfer'
        ? '账户转账'
        : flow === 'borrow' || flow === 'lend' || flow === 'collect'
          ? '亲友借款'
          : flow === 'adjust'
            ? '余额校准'
            : '其他'
}
