/* ==========================================================================
 *  栄冠スカウトシミュレーター：設定とデータ
 *    1. ゲーム設定 … 回数・確率・点数などの調整はここ
 *    2. データ     … 都道府県・選手名・寸評・レジェンド
 * ========================================================================== */

/* ==========================================================================
 *  修正ログ（新しいものを上に追記。日時は依頼を受けた時刻）
 *  2026-12-15 19:57  寸評の特殊能力：基本版（B）がつく確率を 70% → 50% に変更（tokunoGetRate 0.88 → 0.68。上位版18%は据え置き）
 *  2026-12-15 19:53  転生レジェンドから中谷 仁を削除（和歌山県のゆかりレジェンドも解除）。佐々木 朗希 を 佐々木 主浩 に変更
 *  2026-12-15 19:40  寸評と特殊能力を追加（投手21種・野手34種。A/B段階のあるものは B を基本に A が上位として付く）。
 *                    「低めへの性急が良い」は「低めへの制球が良い」に修正。既存と同じ寸評は追加せず。
 *                    素材型（能力なし）の割合が変わらないよう、素材型の weight を調整
 *  2026-12-15 19:30  北海道を北北海道・南北海道、東京を東東京・西東京に分割（REGIONS_MASTER：47→49地区）。
 *                    田中将大は南北海道、王貞治は東東京にゆかりのレジェンドとして設定
 *  2026-12-12 14:18  LEGEND_POOL の personality（使われていない項目）を全員分削除
 *  2026-12-12 14:13  本物の天才の割合：全国大会出場・優勝を 92% → 60%（trueGeniusRate.national）。レジェンドの性格をランダムに
 *                    変更したため、LEGEND_POOL の personality は使われなくなった
 *  2026-12-11 10:46  能力値の調整：球速を平均約150km・最大160kmに（CONFIG.speed, legendSpeed）。転生選手の能力の幅を追加（legendStats：
 *                    投手の制球・スタミナ=D〜B、野手=C〜B）。転生選手より上の能力を持つ一般選手を約5%に（overLegendRate）。
 *                    総合評価の点数を厳しく（EVALUATIONS：SS 13000／S 10800／A 9000／B 7500／C 6000）
 *  2026-12-11 10:16  修正ログ欄を追加
 *  2026-12-11 10:10  null を使わない形に整理（legendId: null / tokuno: null の項目を省略）。動作は変更なし
 *  2026-12-11 10:08  レジェンドの出現をゆかりの県だけに変更。legendHometownRate を削除
 *  2026-12-10 22:53  好感触が出る割合を+10ポイント（CONFIG.strongBonus を追加）
 * ========================================================================== */

// ==========================================================================
// 1. ゲーム設定
// ==========================================================================
const CONFIG = {
    maxActions: 10,              // 1人あたりのスカウト回数
    maxRoster: 8,                // 入学式で入部対象になる上限人数（好感触の順）
    candidatesPerRegion: 8,      // 1都道府県の候補人数
    maxNameLength: 8,            // プレイヤー名の最大文字数

    legendRate: 0.042,           // 転生レジェンドの出現率
    geniusRate: 0.015,           // 「彼は『天才』なのかもしれない」の出現率
    trueGeniusRate: { national: 0.6, other: 0.25 },  // 寸評が本物の天才である割合（national=全国大会出場・優勝）
    geniusTokunoRate: 0.6,       // 本物の天才が特殊能力を持つ割合
    tokunoUpgradeRate: 0.18,     // 寸評の特能が上位版になる割合
    tokunoGetRate: 0.68,         // 寸評の特能（上位版を含む）を持つ割合（上位版18%＋基本版50%）

    // 入学時の球速：base + バー×perLv ± noise（天才は +geniusBonus）。max を超えない
    speed: { base: 139, perLv: 4, noise: 2, geniusBonus: 3, max: 160 },
    legendSpeed: [156, 160],     // 転生選手の球速（最小, 最大）
    // 転生選手の能力値の幅（数値。ランクの目安：A=82以上, B=70, C=58, D=46）
    legendStats: { pitcher: [46, 81], fielder: [64, 81] },  // 投手の制球・スタミナ＝D〜B／野手の能力＝C〜B（Bが上限）
    overLegendRate: 0.035,       // 転生選手より上（Aランク）の能力を持つ一般選手の割合（天才の分と合わせて約5%）

    balancedStarRate: 0.1,       // 「バランス」の県で、全能力が高い選手になる割合
    specialistRate: 0.8,         // 「一芸」の県で、一芸型の選手になる割合

    legendPenalty: 0.08,         // レジェンドの勧誘が難しくなる分
    retryBonus: 0.28,            // 再スカウト1回ごとの成功率アップ
    maxSuccessRate: 0.96,        // 成功率の上限
    strongShare: 0.68,           // 成功のうち「かなり手応えあり」になる割合
    strongBonus: 0.10            // 好感触の確率に足す分（「まずまず」から回す。成功率は変わらない）
};

// 入学式で入部する確率
const JOIN_RATE = { strong: 0.96, moderate: 0.62, weak: 0.22 };

// 中学戦績： weight=出やすさ, baseStat=能力の基準値, successRate=勧誘の基本成功率
const RECORDS = [
    { name: '地区大会出場',     weight: 32, baseStat: 1.8, successRate: 0.78 },
    { name: '都道府県ベスト4',  weight: 35, baseStat: 2.5, successRate: 0.68 },
    { name: '全国大会出場',     weight: 23, baseStat: 3.2, successRate: 0.56, national: true },
    { name: '全国大会優勝',     weight: 10, baseStat: 3.8, successRate: 0.45, national: true }
];

// 査定の点数
const SCORE = {
    statMultiplier: 14,          // 能力値の平均に掛ける倍率
    genius: 450,
    legend: 600,
    goldTokuno: 350,
    keyTokuno: 300,              // keyTokunoNames に含まれる特能
    normalTokuno: 150,
    keyTokunoNames: ['キャッチャーA', 'キャッチャーB', '威圧感']
};

// 総合評価（min点以上でそのランク。上から順に判定）
const EVALUATIONS = [
    { min: 13000, rank: 'SS', comment: '【歴史的黄金世代】天才・レジェンド・超強力特能が勢揃い！夏春連覇が現実味を帯びる伝説のスカウト結果！' },
    { min: 10800, rank: 'S',  comment: '【名門のスカウト網】即戦力だらけの素晴らしい新入生が揃った！甲子園優勝を十分に狙える戦力！' },
    { min: 9000, rank: 'A',  comment: '【大成功の補強】チームの核となる好素材を複数確保！弱点を補い、上位進出が期待できる布陣！' },
    { min: 7500, rank: 'B',  comment: '【堅実なスカウト】光る一芸を持つ選手が入部。育成次第でレギュラー争いが活性化しそうだ！' },
    { min: 6000, rank: 'C',  comment: '【まずまずの収穫】人数や特能面でやや物足りなさが残るが、これからの伸びしろに期待しよう。' },
    { min: 0,    rank: 'D',  comment: '部員は集まったものの、育成には時間がかかりそうだ。まずは基礎練習から鍛え直そう！' }
];

// 初期能力ランク（点数が min 以上でそのランク。未満はすべて G）
const STAT_RANKS = [[82, 'A'], [70, 'B'], [58, 'C'], [46, 'D'], [34, 'E'], [22, 'F']];

// 都道府県の特徴（プレイのたびに各県へランダムに割り当てる）
//   color=地図の色, desc=画面下の説明, positions=出現ポジションの抽選箱（多く書くほど出やすい）
//   bonus=能力の上乗せ, shape=能力の形（'balanced'=そろっている, 'specialist'=一芸型になりやすい）
const ANY_POSITIONS = ['投手', '捕手', '一塁手', '二塁手', '三塁手', '遊撃手', '外野手'];
const TRENDS = {
    '投手': { color: '#ff7f95', desc: '好投手の育成が盛んなようです。', bonus: { pitch: 0.5 },
        positions: ['投手', '投手', '投手', '捕手', '一塁手', '二塁手', '三塁手', '遊撃手', '外野手'] },
    '打撃': { color: '#5eeaa8', desc: '強打者の育成が盛んなようです。', bonus: { hit: 0.6 },
        positions: ['一塁手', '三塁手', '外野手', '外野手', '捕手', '投手', '二塁手', '遊撃手'] },
    '守備': { color: '#ffc414', desc: '守りのうまい選手の育成が盛んなようです。', bonus: { defense: 0.7 },
        positions: ['二塁手', '遊撃手', '捕手', '外野手', '投手', '三塁手', '一塁手'] },
    'バランス': { color: '#19f0f5', desc: '能力のバランスがいい選手がそろっているようです。', bonus: {}, shape: 'balanced',
        positions: ANY_POSITIONS },
    '一芸': { color: '#dd9cff', desc: '一部の能力が突出した選手が多いようです。', bonus: {}, shape: 'specialist',
        positions: ANY_POSITIONS }
};

// ポジション： order=リストの並び順（投手→捕手→内野手→外野手）, short=略称, group=色分け
const POSITIONS = {
    '投手':   { order: 0, short: '投', group: 0 },
    '捕手':   { order: 1, short: '捕', group: 1 },
    '一塁手': { order: 2, short: '一', group: 2 },
    '二塁手': { order: 3, short: '二', group: 2 },
    '三塁手': { order: 4, short: '三', group: 2 },
    '遊撃手': { order: 5, short: '遊', group: 2 },
    '外野手': { order: 6, short: '外', group: 3 }
};

// 交渉状況： label=一覧の表示, priority=競合時に入部判定する順番（大きいほど先）
const STATUS = {
    none:     { label: '－',         priority: 0 },
    weak:     { label: '△薄い',     priority: 1 },
    moderate: { label: '○まずまず', priority: 2 },
    strong:   { label: '◎好感触',   priority: 3 }
};

// ==========================================================================
// 2. データ
// ==========================================================================
// 都道府県： area=地区, legendId=ゆかりのレジェンド（いない県は書かない。特徴はゲーム開始時に決まる）
const REGIONS_MASTER = [
    // 北海道（北北海道・南北海道の2地区）
    { id: 'kita_hokkaido', name: '北北海道', area: '北海道' },
    { id: 'minami_hokkaido', name: '南北海道', area: '北海道', legendId: 'tanaka_m' },

    // 東北
    { id: 'aomori', name: '青森県', area: '東北', legendId: 'sakamoto' },
    { id: 'iwate', name: '岩手県', area: '東北', legendId: 'ohtani' },
    { id: 'miyagi', name: '宮城県', area: '東北', legendId: 'sasaki_k' },
    { id: 'akita', name: '秋田県', area: '東北', legendId: 'ochiai' },
    { id: 'yamagata', name: '山形県', area: '東北' },
    { id: 'fukushima', name: '福島県', area: '東北' },

    // 関東
    { id: 'ibaraki', name: '茨城県', area: '関東' },
    { id: 'tochigi', name: '栃木県', area: '関東' },
    { id: 'gunma', name: '群馬県', area: '関東' },
    { id: 'saitama', name: '埼玉県', area: '関東' },
    { id: 'chiba', name: '千葉県', area: '関東', legendId: 'nagashima' },

    // 東京（東東京・西東京の2地区）
    { id: 'higashi_tokyo', name: '東東京', area: '東京', legendId: 'oh_s' },
    { id: 'nishi_tokyo', name: '西東京', area: '東京' },

    // 関東
    { id: 'kanagawa', name: '神奈川県', area: '関東', legendId: 'matsuzaka' },

    // 北信越
    { id: 'niigata', name: '新潟県', area: '北信越' },
    { id: 'toyama', name: '富山県', area: '北信越' },
    { id: 'ishikawa', name: '石川県', area: '北信越', legendId: 'matsui_h' },
    { id: 'fukui', name: '福井県', area: '北信越' },

    // 関東
    { id: 'yamanashi', name: '山梨県', area: '関東' },

    // 北信越
    { id: 'nagano', name: '長野県', area: '北信越' },

    // 東海
    { id: 'gifu', name: '岐阜県', area: '東海' },
    { id: 'shizuoka', name: '静岡県', area: '東海' },
    { id: 'aichi', name: '愛知県', area: '東海', legendId: 'ichiro' },
    { id: 'mie', name: '三重県', area: '東海' },

    // 近畿
    { id: 'shiga', name: '滋賀県', area: '近畿' },
    { id: 'kyoto', name: '京都府', area: '近畿', legendId: 'nomura_k' },
    { id: 'osaka', name: '大阪府', area: '近畿', legendId: 'darvish' },
    { id: 'hyogo', name: '兵庫県', area: '近畿', legendId: 'furuta' },
    { id: 'nara', name: '奈良県', area: '近畿' },
    { id: 'wakayama', name: '和歌山県', area: '近畿' },

    // 中国
    { id: 'tottori', name: '鳥取県', area: '中国' },
    { id: 'shimane', name: '島根県', area: '中国' },
    { id: 'okayama', name: '岡山県', area: '中国', legendId: 'yamamoto_y' },
    { id: 'hiroshima', name: '広島県', area: '中国', legendId: 'kuroda' },
    { id: 'yamaguchi', name: '山口県', area: '中国' },

    // 四国
    { id: 'tokushima', name: '徳島県', area: '四国' },
    { id: 'kagawa', name: '香川県', area: '四国' },
    { id: 'ehime', name: '愛媛県', area: '四国' },
    { id: 'kochi', name: '高知県', area: '四国', legendId: 'fujikawa' },

    // 九州
    { id: 'fukuoka', name: '福岡県', area: '九州', legendId: 'shinjo' },
    { id: 'saga', name: '佐賀県', area: '九州' },
    { id: 'nagasaki', name: '長崎県', area: '九州' },
    { id: 'kumamoto', name: '熊本県', area: '九州', legendId: 'murakami_m' },
    { id: 'oita', name: '大分県', area: '九州' },
    { id: 'miyazaki', name: '宮崎県', area: '九州' },
    { id: 'kagoshima', name: '鹿児島県', area: '九州' },
    { id: 'okinawa', name: '沖縄県', area: '九州', legendId: 'miyagi_h' }
];

// 転生レジェンド（tokuno の type: gold=金特, blue=青特）。性格は書かない（ゲーム中に毎回ランダムで決まる）
const LEGEND_POOL = [
    { id: 'ohtani', name: '大谷 翔平', pos: '投手', record: '全国大会優勝', comment: '投打に規格外のスケールを持つ二刀流の怪物', tokuno: [{ name: '怪物球威', type: 'gold' }, { name: 'パワーヒッター', type: 'blue' }, { name: 'ノビA', type: 'blue' }] },
    { id: 'ichiro', name: 'イチロー', pos: '外野手', record: '全国大会出場', comment: '天才的なバットコントロールとレーザービームを持つ', tokuno: [{ name: '安打製造機', type: 'gold' }, { name: 'アベレージヒッター', type: 'blue' }, { name: 'レーザービーム', type: 'blue' }] },
    { id: 'matsui_h', name: '松井 秀喜', pos: '外野手', record: '全国大会優勝', comment: '打席での迫力が他と違う世代最強スラッガー', tokuno: [{ name: 'アーチスト', type: 'gold' }, { name: '威圧感', type: 'blue' }, { name: '広角打法', type: 'blue' }] },
    { id: 'furuta', name: '古田 敦也', pos: '捕手', record: '全国大会出場', comment: '好リードが光る球界の頭脳と呼ぶべき司令塔', tokuno: [{ name: '球界の頭脳', type: 'gold' }, { name: 'キャッチャーA', type: 'blue' }, { name: 'ブロック○', type: 'blue' }] },
    { id: 'darvish', name: 'ダルビッシュ 有', pos: '投手', record: '全国大会優勝', comment: '多彩な変化球と奪三振力が高い本格派右腕', tokuno: [{ name: 'ドクターK', type: 'gold' }, { name: '奪三振', type: 'blue' }, { name: 'キレ○', type: 'blue' }] },
    { id: 'oh_s', name: '王 貞治', pos: '一塁手', record: '全国大会優勝', comment: '一本足打法から放たれる打球は次元が違う', tokuno: [{ name: 'アーチスト', type: 'gold' }, { name: 'パワーヒッター', type: 'blue' }, { name: '選球眼', type: 'blue' }] },
    { id: 'nagashima', name: '長嶋 茂雄', pos: '三塁手', record: '全国大会出場', comment: '天性の勝負強さと華やかさを持つミスター候補', tokuno: [{ name: '勝負師', type: 'gold' }, { name: 'チャンスA', type: 'blue' }, { name: '固め打ち', type: 'blue' }] },
    { id: 'tanaka_m', name: '田中 将大', pos: '投手', record: '全国大会優勝', comment: '強打者相手にも臆せぬ投球を見せる大舞台の鬼', tokuno: [{ name: '不屈の魂', type: 'gold' }, { name: '対ピンチA', type: 'blue' }, { name: '尻上がり', type: 'blue' }] },
    { id: 'sakamoto', name: '坂本 勇人', pos: '遊撃手', record: '全国大会出場', comment: '攻守に高いセンスを誇る大型ショートストップ', tokuno: [{ name: '広角砲', type: 'gold' }, { name: 'アベレージヒッター', type: 'blue' }, { name: '守備職人', type: 'blue' }] },
    { id: 'nomura_k', name: '野村 克也', pos: '捕手', record: '都道府県ベスト4', comment: '好リードが光るデータと配球のスペシャリスト', tokuno: [{ name: '球界の頭脳', type: 'gold' }, { name: 'キャッチャーB', type: 'blue' }, { name: 'ささやき戦術', type: 'blue' }] },
    { id: 'matsuzaka', name: '松坂 大輔', pos: '投手', record: '全国大会優勝', comment: '剛速球とスライダーで世代を制圧する平成の怪物', tokuno: [{ name: '怪物球威', type: 'gold' }, { name: '奪三振', type: 'blue' }, { name: '対ピンチB', type: 'blue' }] },
    { id: 'yamamoto_y', name: '山本 由伸', pos: '投手', record: '全国大会出場', comment: 'ノビのある直球と精密機械のような制球力が持ち味', tokuno: [{ name: '精密機械', type: 'gold' }, { name: 'ノビA', type: 'blue' }, { name: '低め○', type: 'blue' }] },
    { id: 'murakami_m', name: '村上 宗隆', pos: '三塁手', record: '全国大会出場', comment: '打席での迫力が他と違う規格外の若き三冠王候補', tokuno: [{ name: 'アーチスト', type: 'gold' }, { name: '威圧感', type: 'blue' }, { name: 'パワーヒッター', type: 'blue' }] },
    { id: 'sasaki_k', name: '佐々木 主浩', pos: '投手', record: '全国大会出場', comment: '落差の大きなフォークが武器の大魔神候補', tokuno: [{ name: '怪物球威', type: 'gold' }, { name: 'ノビA', type: 'blue' }, { name: '奪三振', type: 'blue' }] },
    { id: 'ochiai', name: '落合 博満', pos: '一塁手', record: '全国大会出場', comment: '広角に強い打球を打ち分ける孤高の三冠打者', tokuno: [{ name: '広角砲', type: 'gold' }, { name: '広角打法', type: 'blue' }, { name: 'アベレージヒッター', type: 'blue' }] },
    { id: 'kuroda', name: '黒田 博樹', pos: '投手', record: '全国大会出場', comment: '打たせて取る投球術と男気あふれるエース候補', tokuno: [{ name: '不屈の魂', type: 'gold' }, { name: '打たれ強さA', type: 'blue' }, { name: '根性○', type: 'blue' }] },
    { id: 'fujikawa', name: '藤川 球児', pos: '投手', record: '全国大会出場', comment: 'ノビのある直球が持ち味の火の玉ストレート右腕', tokuno: [{ name: '火の玉ボール', type: 'gold' }, { name: 'ノビA', type: 'blue' }, { name: '奪三振', type: 'blue' }] },
    { id: 'shinjo', name: '新庄 剛志', pos: '外野手', record: '全国大会出場', comment: '守備範囲の広さと強肩が際立つ華やかなスター候補', tokuno: [{ name: '魔術師', type: 'gold' }, { name: 'レーザービーム', type: 'blue' }, { name: '守備職人', type: 'blue' }] },
    { id: 'miyagi_h', name: '宮城 大弥', pos: '投手', record: '全国大会出場', comment: '緩急自在の投球術と強心臓を持つ好左腕', tokuno: [{ name: '変幻自在', type: 'gold' }, { name: '対ピンチA', type: 'blue' }, { name: '緩急○', type: 'blue' }] }
];

const FIRST_NAMES = [
    '翔太', '蓮', '大翔', '陽翔', '湊', '蒼', '樹', '悠真', '律', '朝陽',
    '健太', '拓海', '陸', '海斗', '颯太', '大和', '翼', '直樹', '和也', '哲也',
    '誠', '剛', '純一', '裕太', '亮介', '駿', '隼人', '龍之介', '虎太郎', '獅童',
    '健吾', '大地', '航平', '涼太', '雄大', '康平', '俊介', '達也', '慎吾', '一真',
    '優斗', '結翔', '陽向', '碧', '伊織', '奏太', '晴翔', '暖', '蒼空', '瑛太',
    '悠斗', '颯', '陽太', '大輝', '凌', '蒼太', '湊斗', '悠人', '朔', '新',
    '海翔', '瑛斗', '柊', '恭平', '大樹', '啓太', '光希', '竜也', '圭介', '勇気',
    '拓真', '将太', '蓮斗', '琉生', '凪', '慶', '一樹', '賢人', '優', '光',
    '涼', '智也', '祐介', '洋平', '貴之', '孝介', '周平', '良太', '恒一', '巧',
    '匠', '響', '玲央', '空', '陽', '旭', '瞬', '昂', '仁志', '英司',
    '健一', '修平', '慎太郎', '敦', '学', '浩二', '浩太', '大介', '太一', '隆太',
    '達郎', '徹', '智樹', '豪', '譲', '慧', '凜太朗', '尚也', '直人', '信也',
    '範之', '秀樹', '英雄', '広大', '文也', '雅人', '正樹', '雅也', '守', '充',
    '稜', '稜太', '龍', '良介', '亮太', '礼央', '渉', '和樹', '一輝', '一馬',
    '勇斗', '健斗', '煌', '桜介', '柚希', '悠生', '倫太郎', '雄太', '友哉', '遼',
    '遼太郎', '蒼真', '陽斗'
];

const LAST_NAMES = [
    '佐藤', '鈴木', '高橋', '田中', '伊藤', '渡辺', '山本', '中村', '小林', '加藤',
    '吉田', '山田', '佐々木', '山口', '松本', '井上', '木村', '林', '斎藤', '清水',
    '山崎', '森', '池田', '橋本', '阿部', '石川', '山下', '中島', '石井', '小川',
    '前田', '岡田', '長谷川', '藤田', '後藤', '近藤', '村上', '遠藤', '青木', '坂本',
    '斉藤', '福田', '太田', '西村', '藤井', '金子', '岡本', '藤原', '三浦', '中野',
    '大塚', '千葉', '久保', '松井', '木下', '野口', '松田', '菅原', '原田', '内田',
    '谷口', '今井', '高木', '安藤', '上田', '武田', '村田', '小島', '河野', '横山',
    '宮崎', '大野', '工藤', '杉山', '南', '平野', '小山', '松尾', '新井', '古川',
    '浜田', '竹内', '西田', '菊地', '川口', '増田', '北村', '野村', '田村', '島田',
    '久保田', '中川', '秋山', '吉川', '石田', '関', '本田', '土屋', '吉村', '小松',
    '栗原', '古賀', '岩崎', '大久保', '水野', '安田', '星野', '宮本', '高田', '内藤',
    '平井', '辻', '堀', '熊谷', '丸山', '今村', '柴田', '大西', '馬場', '酒井',
    '竹田', '川村', '川上', '浅野', '江口', '荒井', '三宅', '玉井', '和田', '片山'
];

// 寸評： tokuno=身につきやすい特能（付かない寸評は書かない）, altTokuno=上位版, weight=出やすさ（末尾は「素材型」）
const COMMENTS_PITCHER = [
    { text: 'ノビのある直球が持ち味', tokuno: { name: 'ノビB', type: 'blue' }, altTokuno: { name: 'ノビA', type: 'blue' }, weight: 10 },
    { text: '奪三振力が高い本格派', tokuno: { name: '奪三振', type: 'blue' }, altTokuno: { name: 'ドクターK', type: 'gold' }, weight: 10 },
    { text: '強打者相手にも臆せぬ投球', tokuno: { name: '対強打者○', type: 'blue' }, altTokuno: { name: '対ピンチB', type: 'blue' }, weight: 10 },
    { text: 'ピンチに動じない強い精神力', tokuno: { name: '対ピンチB', type: 'blue' }, altTokuno: { name: '対ピンチA', type: 'blue' }, weight: 9 },
    { text: '変化球のキレが抜群', tokuno: { name: 'キレ○', type: 'blue' }, altTokuno: { name: '驚異の切れ味', type: 'gold' }, weight: 10 },
    { text: '打たせて取る投球術が光る', tokuno: { name: '打たれ強さB', type: 'blue' }, altTokuno: { name: '低め○', type: 'blue' }, weight: 10 },
    { text: 'スタミナがあり終盤も落ちない', tokuno: { name: '尻上がり', type: 'blue' }, altTokuno: { name: '根性○', type: 'blue' }, weight: 9 },
    { text: '安定して速い球を投げられる', tokuno: { name: '球速安定', type: 'blue' }, weight: 10 },
    { text: '打たれても動じない', tokuno: { name: '打たれ強さB', type: 'blue' }, altTokuno: { name: '打たれ強さA', type: 'blue' }, weight: 10 },
    { text: '重い球質が魅力', tokuno: { name: '重い球', type: 'blue' }, weight: 10 },
    { text: '緩急をつけた投球が光る', tokuno: { name: '緩急○', type: 'blue' }, weight: 10 },
    { text: '利腕から対角線への角度ある投球が魅力', tokuno: { name: 'クロスファイヤー', type: 'blue' }, weight: 10 },
    { text: '厳しい内角攻めが得意', tokuno: { name: '内角攻め', type: 'blue' }, weight: 10 },
    { text: 'キレのある変化球が持ち味', tokuno: { name: 'キレ○', type: 'blue' }, weight: 10 },
    { text: 'クイックモーションが良い', tokuno: { name: 'クイックB', type: 'blue' }, altTokuno: { name: 'クイックA', type: 'blue' }, weight: 10 },
    { text: 'けん制動作が速い', tokuno: { name: '牽制○', type: 'blue' }, weight: 10 },
    { text: '尻上がりに調子を上げる', tokuno: { name: '尻上がり', type: 'blue' }, weight: 10 },
    { text: '球持ちの良さがウリ', tokuno: { name: '球持ち○', type: 'blue' }, weight: 10 },
    { text: '中学生とは思えぬ威圧感', tokuno: { name: '威圧感', type: 'blue' }, weight: 10 },
    { text: '直球と変化球が見分けづらいフォーム', tokuno: { name: 'リリース○', type: 'blue' }, weight: 10 },
    { text: '直球にジャイロ回転がかかる', tokuno: { name: 'ジャイロボール', type: 'blue' }, weight: 10 },
    { text: '疲れ知らずの投球が魅力', tokuno: { name: '根性○', type: 'blue' }, weight: 10 },
    { text: '闘志あふれる投球が特徴的', tokuno: { name: '闘志', type: 'blue' }, weight: 10 },
    { text: 'ド真ん中への失投が少ない', tokuno: { name: '逃げ球', type: 'blue' }, weight: 10 },
    { text: '低めへの制球が良い', tokuno: { name: '低め○', type: 'blue' }, weight: 10 },
    { text: '左打者を苦にしない', tokuno: { name: '対左打者B', type: 'blue' }, altTokuno: { name: '対左打者A', type: 'blue' }, weight: 10 },
    { text: 'ピンチの場面に強い', tokuno: { name: '対ピンチB', type: 'blue' }, altTokuno: { name: '対ピンチA', type: 'blue' }, weight: 10 },
    { text: '味方打線の援護を呼び込む投球', tokuno: { name: '勝ち運', type: 'blue' }, weight: 10 },
    { text: '将来性を感じる素材型', altTokuno: { name: 'リリース○', type: 'blue' }, weight: 57 }
];

const COMMENTS_CATCHER = [
    { text: '好リードが光る司令塔', tokuno: { name: 'キャッチャーB', type: 'blue' }, altTokuno: { name: 'キャッチャーA', type: 'blue' }, weight: 18 },
    { text: '二塁送球の素早さが際立つ', tokuno: { name: '送球B', type: 'blue' }, altTokuno: { name: 'バズーカ送球', type: 'gold' }, weight: 10 },
    { text: '打席での迫力が他と違う', tokuno: { name: '威圧感', type: 'blue' }, altTokuno: { name: 'パワーヒッター', type: 'blue' }, weight: 6 },
    { text: '本塁上の守りが非常に堅い', tokuno: { name: 'ブロック○', type: 'blue' }, altTokuno: { name: 'キャッチャーC', type: 'blue' }, weight: 10 },
    { text: '堅実なプレーが持ち味', altTokuno: { name: '意外性', type: 'blue' }, weight: 12 }
];

const COMMENTS_FIELDER = [
    { text: '打席での迫力が他と違う', tokuno: { name: '威圧感', type: 'blue' }, altTokuno: { name: 'パワーヒッター', type: 'blue' }, weight: 7 },
    { text: '広角に強い打球を打ち分ける', tokuno: { name: '広角打法', type: 'blue' }, altTokuno: { name: 'アベレージヒッター', type: 'blue' }, weight: 10 },
    { text: 'ここ一番の勝負強さが光る', tokuno: { name: 'チャンスB', type: 'blue' }, altTokuno: { name: 'チャンスA', type: 'blue' }, weight: 10 },
    { text: 'ヒットを量産する好打者', tokuno: { name: 'アベレージヒッター', type: 'blue' }, altTokuno: { name: '固め打ち', type: 'blue' }, weight: 10 },
    { text: '長打力が魅力のスラッガー', tokuno: { name: 'パワーヒッター', type: 'blue' }, altTokuno: { name: 'プルヒッター', type: 'blue' }, weight: 10 },
    { text: '守備範囲の広さが際立つ', tokuno: { name: '守備職人', type: 'blue' }, altTokuno: { name: '送球B', type: 'blue' }, weight: 10 },
    { text: '塁に出ると非常に厄介な存在', tokuno: { name: '盗塁B', type: 'blue' }, altTokuno: { name: '走塁B', type: 'blue' }, weight: 10 },
    { text: 'バントや小技が器用', tokuno: { name: 'バント職人', type: 'blue' }, altTokuno: { name: '内野安打○', type: 'blue' }, weight: 10 },
    { text: '打ってからの走り出しが早い', tokuno: { name: '内野安打○', type: 'blue' }, weight: 10 },
    { text: '追い込まれても強い打撃見せる', tokuno: { name: '粘り打ち', type: 'blue' }, weight: 10 },
    { text: '思わぬ一発が魅力', tokuno: { name: '意外性', type: 'blue' }, weight: 10 },
    { text: '際どいボール球も見送れる', tokuno: { name: '選球眼', type: 'blue' }, weight: 10 },
    { text: '際どい球もカットして粘る', tokuno: { name: 'カット打ち', type: 'blue' }, weight: 10 },
    { text: '芸術的な流し打ち', tokuno: { name: '流し打ち', type: 'blue' }, weight: 10 },
    { text: '好投手にも果敢に立ち向かう', tokuno: { name: '対エース○', type: 'blue' }, weight: 10 },
    { text: 'サヨナラのチャンスを逃さない', tokuno: { name: 'サヨナラ男', type: 'blue' }, weight: 10 },
    { text: '初球逃さぬ一振り見せる', tokuno: { name: '初球○', type: 'blue' }, weight: 10 },
    { text: '送球の正確さがウリ', tokuno: { name: '送球B', type: 'blue' }, altTokuno: { name: '送球A', type: 'blue' }, weight: 10 },
    { text: '走塁技術が高い', tokuno: { name: '走塁B', type: 'blue' }, altTokuno: { name: '走塁A', type: 'blue' }, weight: 10 },
    { text: '外めの球にも対応できる', tokuno: { name: 'アウトコースヒッター', type: 'blue' }, weight: 10 },
    { text: '代打の切り札として活躍', tokuno: { name: '代打○', type: 'blue' }, weight: 10 },
    { text: '高い守備センスが魅力', tokuno: { name: '守備職人', type: 'blue' }, weight: 10 },
    { text: '高めの球に強い', tokuno: { name: 'ハイボールヒッター', type: 'blue' }, weight: 10 },
    { text: 'チームの盛り上げ役としても活躍', tokuno: { name: 'ムード○', type: 'blue' }, weight: 10 },
    { text: 'チャンスの場面に強い', tokuno: { name: 'チャンスB', type: 'blue' }, altTokuno: { name: 'チャンスA', type: 'blue' }, weight: 10 },
    { text: 'チャンスの起点を作る打撃', tokuno: { name: 'チャンスメーカー', type: 'blue' }, weight: 10 },
    { text: '天性のヒットメーカー', tokuno: { name: 'アベレージヒッター', type: 'blue' }, weight: 10 },
    { text: '天性のホームランバッター', tokuno: { name: 'パワーヒッター', type: 'blue' }, weight: 10 },
    { text: '盗塁のセンスあり', tokuno: { name: '盗塁B', type: 'blue' }, altTokuno: { name: '盗塁A', type: 'blue' }, weight: 10 },
    { text: '歳の割にシブい打撃が印象的', tokuno: { name: 'いぶし銀', type: 'blue' }, weight: 10 },
    { text: '流し方向にも強い打球', tokuno: { name: '広角打法', type: 'blue' }, weight: 10 },
    { text: 'バントの技術が高い', tokuno: { name: 'バント○', type: 'blue' }, weight: 10 },
    { text: '低めの球に強い', tokuno: { name: 'ローボールヒッター', type: 'blue' }, weight: 10 },
    { text: '左投手を苦にしない', tokuno: { name: '対左投手B', type: 'blue' }, altTokuno: { name: '対左投手A', type: 'blue' }, weight: 10 },
    { text: '引っ張り方向に強い打球', tokuno: { name: 'プルヒッター', type: 'blue' }, weight: 10 },
    { text: '変化球への対応力は見事', tokuno: { name: '対変化球○', type: 'blue' }, weight: 10 },
    { text: '負けていても最後まであきらめない', tokuno: { name: '逆境○', type: 'blue' }, weight: 10 },
    { text: '満塁の場面に強い打撃見せる', tokuno: { name: '満塁男', type: 'blue' }, weight: 10 },
    { text: '見事な内角さばきが好印象', tokuno: { name: 'インコースヒッター', type: 'blue' }, weight: 10 },
    { text: '矢のような送球見せる', tokuno: { name: 'レーザービーム', type: 'blue' }, weight: 10 },
    { text: 'ライナー性の強い打球が打てる', tokuno: { name: 'ラインドライブ', type: 'blue' }, weight: 10 },
    { text: '塁上で存在感を見せる', tokuno: { name: 'かく乱', type: 'blue' }, weight: 10 },
    { text: 'バランスの取れた好選手', altTokuno: { name: '逆境○', type: 'blue' }, weight: 76 }
];

const PERSONALITIES = ['ごくふつう', '熱血漢', 'クール', 'やんちゃ', 'お調子者', '内気', 'したたか'];
