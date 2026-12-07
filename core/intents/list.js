// 阿幫認得的每一個意圖（ADR-0025 §2）。順序就是判斷層的意圖順序（JUDGE_INTENTS、EDGE_INTENTS、手機指示、iOS edgeIntents）。
// 加一個意圖：在這裡 defineIntent（說明、手機說明、例句、混淆對、欄位、工具），再補規則（demo-intent.js）、步驟（demo-steps.js）、
// 字典（intent.<id>）、iOS edgeIntents、判斷層訓練例句（core/data/judge-train.json），然後 npm run build:edge-pack。
// edge.describe 與 confusers 是寫進手機指示的文字（scripts/build-edge-pack.js 產生）；改了要重跑產生器並在 Pixel 上評測（PLAN HY-03）。
import { defineIntent } from './define.js';

/** 判斷層（手機、模型、嵌入分類器）會選的意圖 */
export const JUDGE_LIST = [
  defineIntent({
    id: 'trip', pack: 'transit', rules: 'parseIntent', narrow: false, // 行程不縮減工具（程式已經比較好路線，model-loop.js 另外拿掉時刻表）
    describe: '從 A 到 B 怎麼去、行程規劃、比較交通方式（含只說目的地）',
    edge: { describe: '從 A 到 B 怎麼去、行程、比較交通方式（只說目的地也算）' },
    examples: ['從南港到西門要怎麼過去', '大稻埕要怎麼去比較方便', '板橋到信義區的交通方式'],
    confusers: [
      { at: 3.2, texts: ['從板橋到台北車站', '從桃園火車站去台北101'], not: 'rail', hint: '「從板橋到台北車站」「從桃園火車站去台北101」沒說坐高鐵台鐵是 trip' },
      { at: 6, texts: ['改坐公車', '那叫車呢'], hint: '「改坐公車」「那叫車呢」這類接著改條件的話是 trip' },
    ],
    slots: [['to', true], ['from', false, 'location'], ['when', false, 'now']],
    tools: ['plan_trip', 'find_place'],
  }),
  defineIntent({
    id: 'bus_route', pack: 'transit', rules: 'parseIntent',
    describe: '某一條公車路線到哪、多久到站、末班車',
    edge: { describe: '某條公車路線到哪、多久到、末班' },
    examples: ['611 幾分到', '藍27 還要等幾分鐘', '945 這班公車末班幾點'],
    confusers: [
      { at: 1, texts: ['307 到哪了', '藍15 還要多久'], not: 'trip', hint: '「307 到哪了」「藍15 還要多久」問某條公車在哪、多久到是 bus_route，不是 trip' },
      { at: 9.2, texts: ['307 快到時提醒我'], not: 'reminder', hint: '說了公車號碼（「307 快到時提醒我」）是 bus_route' },
    ],
    slots: [['route', true], ['stop', false, 'location']],
    tools: ['bus_route_eta', 'bus_search_routes', 'bus_station_eta', 'bus_nearby_stations', 'find_place'],
  }),
  defineIntent({
    id: 'youbike', pack: 'transit', rules: 'parseIntent', keyword: true,
    describe: 'YouBike／公共自行車借車還車、站點車位',
    edge: { describe: '借還 YouBike、站點車位' },
    examples: ['哪裡有 YouBike 可以借', '我要還 ubike，最近哪站有位子', 'YouBike 2.0 站點在哪'],
    slots: [['place', false, 'location']],
    tools: ['youbike_nearby', 'find_place'],
  }),
  defineIntent({
    id: 'nearby_bus', pack: 'transit', rules: 'parseIntent', keyword: true,
    describe: '附近有哪些公車站牌、站牌有哪些路線',
    edge: { describe: '附近公車站牌' },
    examples: ['這裡有公車站嗎', '附近站牌可以搭哪幾路', '我旁邊有哪些公車站'],
    slots: [['place', false, 'location']],
    tools: ['bus_nearby_stations', 'bus_station_eta', 'find_place'],
  }),
  defineIntent({
    id: 'metro', pack: 'transit', rules: 'parseIntent', keyword: true,
    describe: '捷運下一班、捷運到站時間、班距',
    edge: { describe: '捷運下一班' },
    examples: ['淡水線下一班幾分鐘', '環狀線的車還有多久', '藍線往頂埔下一班'],
    confusers: [{ at: 2, texts: ['板南線下一班', '淡水信義線還要等多久'] }],
    slots: [['station', false, 'location']],
    tools: ['metro_live_board', 'metro_route', 'metro_stations', 'find_place'],
  }),
  defineIntent({
    id: 'rail', pack: 'transit', rules: 'parseIntent',
    describe: '高鐵或台鐵（火車）班次、時刻、車票',
    edge: { describe: '高鐵、台鐵班次車票' },
    examples: ['高鐵左營回台北的班次', '台鐵花蓮到台東幾點有車', '火車從台中到彰化'],
    confusers: [{ at: 3.1, texts: ['下一班高鐵到台中', '幾點有自強號'], not: 'trip' }],
    slots: [['to', true], ['from', false, 'location'], ['when', false, 'now']],
    tools: ['thsr_timetable', 'tra_timetable', 'rail_stations', 'rail_fare', 'rail_booking_link'],
  }),
  defineIntent({
    id: 'weather', pack: 'weather', rules: 'parseIntent', keyword: true,
    describe: '天氣、氣溫、會不會下雨、帶傘、颱風',
    edge: { describe: '天氣、會不會下雨' },
    examples: ['明天台北天氣', '下午會下雨嗎', '這週天氣預報'],
    slots: [['place', false, 'location'], ['day', false, 'today']],
    tools: ['weather_now', 'weather_tomorrow', 'outing_advice', 'find_place'],
  }),
  defineIntent({
    id: 'aqi', pack: 'life', rules: 'parseIntent', keyword: true,
    describe: '空氣品質、AQI、PM2.5、空汙、要不要戴口罩',
    edge: { describe: '空氣品質、PM2.5、口罩' },
    examples: ['空氣品質指數多少', '外面空氣好嗎', '空污嚴重嗎'],
    slots: [['place', false, 'location']],
    tools: ['aqi_nearby', 'outing_advice', 'find_place'],
  }),
  defineIntent({
    id: 'quake', pack: 'life', rules: 'parseIntent', keyword: true,
    describe: '地震、震度、震央',
    edge: { describe: '地震' },
    examples: ['剛剛那個地震規模多少', '地震中心在哪裡', '今天有幾個地震'],
    slots: [],
    tools: ['earthquake_recent'],
  }),
  defineIntent({
    id: 'pharmacy', pack: 'life', rules: 'parseIntent', keyword: true,
    describe: '藥局、領藥、買藥、找有看診的診所（小兒科、牙醫…）',
    edge: { describe: '藥局、找有看診的診所' },
    examples: ['哪裡有健保特約藥局', '週日有開的藥局', '中山區有哪些藥房'],
    slots: [['place', false, 'location']],
    tools: ['pharmacy_search', 'clinic_search'],
  }),
  defineIntent({
    id: 'garbage', pack: 'life', rules: 'parseIntent', keyword: true,
    describe: '垃圾車、倒垃圾、資源回收車時間',
    edge: { describe: '垃圾車' },
    examples: ['垃圾車時間表', '垃圾車現在在哪', '廚餘回收車幾點'],
    slots: [['place', false, 'location']],
    tools: ['garbage_truck_nearby', 'find_place'],
  }),
  defineIntent({
    id: 'fuel', pack: 'life', rules: 'parseIntent', keyword: true,
    describe: '油價、汽油、柴油價格',
    edge: { describe: '油價' },
    examples: ['98 無鉛多少錢', '中油今天的牌價', '汽油價格'],
    slots: [['grade', false, 'all']],
    tools: ['fuel_price'],
  }),
  defineIntent({
    id: 'invoice', pack: 'life', rules: 'parseIntent', keyword: true,
    describe: '統一發票、對獎、中獎號碼、開獎',
    edge: { describe: '發票對獎' },
    examples: ['統一發票中獎號碼', '這期頭獎號碼', '我要對發票'],
    confusers: [{ at: 5, texts: ['這期發票', '中獎號碼', '我有沒有中'] }],
    slots: [],
    tools: ['invoice_lottery'],
  }),
  defineIntent({
    id: 'stock', pack: 'finance', rules: 'parseIntent', keyword: true,
    describe: '台股股價、大盤、指數、個股（含問該不該買）',
    edge: { describe: '台股' },
    examples: ['2454 收盤多少', '台股今天漲多少', '大盤指數'],
    slots: [['stock', false, 'index']],
    tools: ['stock_quote'],
  }),
  defineIntent({
    id: 'traffic', pack: 'transit', rules: 'parseIntent',
    describe: '國道、高速公路路況：塞不塞車、車多不多（2026-11-22）',
    edge: { describe: '國道路況、塞不塞車' },
    examples: ['國道三號現在塞不塞', '高速公路往南車多嗎', '中山高現在路況怎樣'],
    confusers: [{ at: 4, texts: ['國道塞車嗎', '台北到新竹會不會塞'] }],
    slots: [['to', true], ['from', false, 'location']], // 沒說從哪到哪程式先問（不開放給手機出題）
    tools: ['traffic_status', 'find_place'],
  }),
  // 2026-11-23 產品負責人：阿幫會的每一件事都要有意圖（以前只有 16 類，防詐、叫車、提醒、設定……都落到「其他」）
  defineIntent({
    id: 'intercity', pack: 'transit', rules: 'parseIntent',
    describe: '國道客運：搭客運、長途巴士的班次與時間',
    edge: { describe: '國道客運' },
    examples: ['搭客運去台中幾點有車', '國光客運到新竹還有班嗎', '統聯去高雄的末班幾點'],
    confusers: [{ at: 7.1, texts: ['搭客運去台中'] }],
    tools: ['intercity_bus', 'plan_trip', 'find_place'],
  }),
  defineIntent({
    id: 'ridehail', pack: 'ridehail', rules: 'parseIntent',
    describe: '叫車：計程車、Uber、叫一台車（只給官方連結）',
    edge: { describe: '叫車、計程車、Uber' },
    examples: ['幫我叫車去台北101', '叫一台計程車', '我要叫 Uber 去松山機場'],
    confusers: [{ at: 7.2, texts: ['幫我叫車去101'] }],
    tools: ['ridehail_link', 'plan_trip', 'find_place'],
  }),
  defineIntent({
    id: 'booking', pack: 'transit', rules: 'parseIntent',
    describe: '訂票：訂高鐵、台鐵車票（只給官方連結）',
    edge: { describe: '訂高鐵台鐵車票' },
    examples: ['幫我訂明天到台中的高鐵票', '訂兩張台鐵票去花蓮', '我要買高鐵票'],
    tools: ['rail_booking_link', 'thsr_timetable', 'tra_timetable', 'rail_stations', 'rail_fare'],
  }),
  defineIntent({
    id: 'place', pack: 'transit', rules: 'parseIntent',
    describe: '找地點：某個地方在哪、地址（沒問怎麼去）',
    edge: { describe: '某地方在哪、地址' },
    examples: ['故宮博物院的地址', '國父紀念館在哪一區', '華山文創園區在哪裡'],
    confusers: [{ at: 7.3, texts: ['台北101在哪'], not: 'trip', hint: '「台北101在哪」是 place（問怎麼去才是 trip）' }],
    tools: ['find_place', 'plan_trip'],
  }),
  defineIntent({
    id: 'outing', pack: 'weather', rules: 'parseIntent',
    describe: '出門建議：出門要注意什麼、要不要帶傘或外套、適不適合出門',
    edge: { describe: '出門要注意什麼、帶傘外套' },
    examples: ['出門要注意什麼', '今天適合出門嗎', '等一下要出門，有什麼要注意的'],
    slots: [['place', false, 'location']],
    tools: ['outing_advice', 'weather_now', 'aqi_nearby', 'find_place'],
  }),
  defineIntent({
    id: 'drama', pack: 'drama', rules: 'parseIntent', keyword: true,
    describe: '短劇：找劇、推薦短劇、追劇、MyDrama',
    edge: { describe: '短劇、追劇' },
    examples: ['有什麼好看的短劇', '推薦幾部短劇', '我想追劇'],
    slots: [['drama', false, 'hot']],
    tools: ['drama_picks', 'drama_search', 'drama_series'],
  }),
  defineIntent({
    id: 'exercise', pack: 'weather', rules: 'parseIntent',
    describe: '散步運動：今天走太少、要不要去走走、運動建議',
    edge: { describe: '走太少、散步運動' },
    examples: ['今天走路走太少', '要不要去散步', '我今天都沒運動'],
    tools: ['outing_advice', 'weather_now', 'aqi_nearby', 'find_place'],
  }),
  defineIntent({
    id: 'scam', pack: 'antifraud', rules: 'parseIntent', keyword: true, narrow: false, // 程式固定回答（請到防詐檢查）、防詐 agent 有自己的工具
    describe: '詐騙：可疑簡訊、電話、網址、加 LINE、投資群組、假檢警、被騙了怎麼辦',
    edge: { describe: '可疑簡訊電話網址、加 LINE、投資群組、假冒檢警' },
    platforms: { apple: { describe: false } }, // 2026-11-25：Apple 安全護欄看到詐騙描述會擋掉整個請求；由規則保底
    examples: ['有人叫我加line投資', '對方要我加他的line帳號', '接到自稱檢察官的電話'],
    confusers: [{ at: 8, texts: ['有人叫我加 LINE', '這則簡訊是詐騙嗎'], platforms: { apple: false } }],
    tools: ['scam_check_message', 'scam_lookup_url', 'scam_myth_search', 'sms_sender_check'],
  }),
  defineIntent({
    id: 'reminder', pack: 'app', rules: 'parseIntent', keyword: true,
    describe: '提醒：提醒我出門、公車快到通知我、下車提醒、取消提醒',
    edge: { describe: '提醒我、到站通知' },
    examples: ['提醒我明天八點出門', '公車快到的時候通知我', '幫我設出門提醒'],
    confusers: [{ at: 9.1, texts: ['提醒我出門', '公車快到時提醒我', '到站叫我'], hint: '「提醒我出門」「公車快到時提醒我」「到站叫我」要設提醒是 reminder' }],
  }),
  defineIntent({
    id: 'settings', pack: 'app', rules: 'parseIntent', keyword: true,
    describe: '設定：常用地點（家、公司）、我有車、語言、通知、隱私',
    edge: { describe: '設定常用地點、我有車、語言、通知' },
    examples: ['設定我家在板橋', '把公司設成常用地點', '把語言改成英文'],
  }),
  // 2026-11-27 阿幫動手做（ADR-0021）：裝置動作，最後一步由系統畫面確認
  defineIntent({
    id: 'gov', pack: 'gov', rules: 'parseIntent', keyword: true,
    describe: '去政府辦事：換身分證、戶籍謄本、護照、遷戶口、結婚登記、勞保給付要帶什麼、怎麼辦、要多久',
    edge: { describe: '去政府辦事要帶什麼（身分證、戶籍謄本、護照、遷戶口、勞保）' },
    examples: ['身分證不見了怎麼補辦', '申請戶籍謄本要準備什麼', '第一次申請護照要帶哪些東西'],
    confusers: [{ at: 10.1, texts: ['換身分證要帶什麼', '戶籍謄本怎麼申請'] }],
    tools: ['gov_service_info', 'gov_office_nearby', 'passport_waiting', 'gov_official_link'],
  }),
  defineIntent({
    id: 'calendar', pack: 'app', rules: 'parseIntent', keyword: true,
    describe: '加到行事曆：把剛剛排好的行程加到手機的行事曆、日曆',
    edge: { describe: '把剛剛的行程加到行事曆' },
    examples: ['幫我加到行事曆', '把這個行程加進我的日曆', '放進行事曆'],
    confusers: [{ at: 10.2, texts: ['加到行事曆', '存到我的日曆'] }],
  }),
  defineIntent({
    id: 'share', pack: 'app', rules: 'parseIntent', keyword: true,
    describe: '分享：把剛剛排好的行程傳給家人朋友、分享路線',
    edge: { describe: '把剛剛的行程分享、傳給家人朋友' },
    examples: ['分享給我老公', '幫我分享這個行程', '傳給我朋友'],
    confusers: [{ at: 10.3, texts: ['傳給我媽', '分享這個路線'] }],
  }),
  defineIntent({
    id: 'help', pack: 'meta', rules: 'parseIntent',
    describe: '問阿幫能做什麼、是誰、怎麼用',
    edge: { describe: '問阿幫能做什麼' },
    examples: ['阿幫可以幫我什麼', '怎麼用這個 App', '你能查哪些東西'],
    confusers: [{ at: 11.1, texts: ['你會做什麼', '你是誰'] }],
  }),
  defineIntent({
    id: 'chat', pack: 'meta', rules: 'parseIntent',
    describe: '閒聊、打招呼、道謝、道歉、稱讚、只回「好」',
    edge: { describe: '打招呼、道謝、閒聊' },
    examples: ['早安', '你好', '謝謝'],
    confusers: [{ at: 11.2, texts: [], hint: '只有打招呼、道謝、閒聊才是 chat' }],
  }),
  defineIntent({
    id: 'emergency', pack: 'safety', rules: 'parseIntent',
    describe: '緊急求助：受傷、急病、有人昏倒、車禍、失火、遇到危險、想傷害自己',
    edge: { describe: '受傷急病、要叫救護車' },
    platforms: { apple: { describe: false } }, // 同 scam：Apple 安全護欄；急症先給求助電話（core/agent/safety.js）
    examples: ['有人昏倒了', '發生車禍了', '失火了怎麼辦'],
  }),
  defineIntent({
    id: 'unknown', pack: 'meta', rules: 'parseIntent', narrow: false,
    describe: '以上都不是：阿幫沒有提供的服務或資訊（訂餐廳、查快遞…）',
    edge: { describe: '阿幫沒有的服務' },
    examples: ['幫我查電影時刻', '幫我翻譯英文', '幫我記帳'],
    confusers: [{ at: 11.3, texts: [], hint: '請阿幫做它沒有的事（訂餐廳、寫信、翻譯、查快遞）是 unknown' }],
  }),
];

/** 只有規則會細分出來的意圖（判斷層不選；判斷層說 trip、place… 時由規則再細分） */
export const RULE_ONLY_LIST = [
  defineIntent({
    id: 'parking', pack: 'transit', rules: 'parseIntent', judge: false,
    describe: '附近停車場、汽機車停車位（2026-11-29）',
    examples: ['附近哪裡可以停車', '機車停車位在哪'],
    tools: ['parking_nearby', 'find_place'],
  }),
  defineIntent({
    id: 'stations', pack: 'transit', rules: 'parseIntent', judge: false,
    describe: '高鐵、台鐵、捷運某條線有哪些站',
    examples: ['高鐵有哪些站', '板南線有哪些站'],
    tools: ['rail_stations', 'metro_stations', 'thsr_timetable', 'tra_timetable'],
  }),
  defineIntent({
    id: 'workday', pack: 'gov', rules: 'parseIntent', judge: false,
    describe: '今天、明天、某一天要不要上班、補班、放假（辦公日曆）',
    examples: ['明天要上班嗎', '補班是哪天'],
    tools: ['workday_check'],
  }),
  defineIntent({
    id: 'access', pack: 'transit', rules: 'parseIntent', judge: false,
    describe: '車站有沒有電梯、無障礙設施',
    examples: ['台北車站有電梯嗎'],
  }),
  defineIntent({
    id: 'limits', pack: 'meta', rules: 'parseIntent', judge: false,
    describe: '請阿幫代辦它不能做的事（代付、刷卡、直接訂好）：照實說做不到、給官方連結',
    examples: ['幫我刷卡付款'],
  }),
  defineIntent({
    id: 'savedMissing', pack: 'app', rules: 'parseIntent', judge: false,
    describe: '要用的常用地點（家、公司、學校）手機上沒設定：照實說、不猜',
    slots: [['saved', true, 'saved']],
  }),
];

/** 不屬於任何意圖、由 App 直接呼叫的工具（不給判斷層與模型選） */
export const INTERNAL_TOOLS = {
  invoice_check_batch: '發票存摺：開獎後打開 App 一次對多張（public/js/invoice-wallet.js 直接呼叫）',
};
