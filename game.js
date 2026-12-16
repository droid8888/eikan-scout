/* ==========================================================================
 *  栄冠スカウトシミュレーター：ゲームの処理
 *  （設定とデータは data.js、地図の形は map-data.js にあります）
 *    3. 状態と共通処理
 *    4. 選手の生成
 *    5. 画面・ダイアログ・効果音
 *    6. スタート画面
 *    7. ゲーム進行（ターン管理）
 *    8. 行き先選択画面
 *    9. 選手選択画面とスカウト交渉
 *   10. 入学式・結果発表
 *   11. キーボード操作
 * ========================================================================== */

/* ==========================================================================
 *  修正ログ（新しいものを上に追記。日時は依頼を受けた時刻）
 *  2026-12-15 21:49  Xに投稿する機能を追加（postToX・buildTweetText・countTweetLength。投稿文にゲームのURLを付加し、280字を超えるときは短い版にする）。コピーは navigator.clipboard 優先に変更
 *  2026-12-16 13:04  「結果をコピー」を削除（copyShareResult）。postToX はリンクのクリックで開く方式に変更し、タブが2つ開く不具合を修正。
 *                    行き先選択画面に「終了する」を追加（confirmQuit）。resetToStart で進行状態もすべてクリア
 *  2026-12-11 10:22  各関数の直前に、はたらきの説明コメントを追加（コメントのみ。動作は変更なし）
 *  2026-12-15 19:30  北海道・東京の2分割に対応（最初のカーソル位置を北北海道に、MENUの県名表記 menuName を「県府都」で終わる名前だけ省略する形に変更）
 *  2026-12-12 14:18  createLegend のコメントを整理（LEGEND_POOL から personality を削除したため）
 *  2026-12-12 14:13  createLegend：レジェンドの性格を LEGEND_POOL の固定値ではなく、createPersonality でランダムに決めるよう変更
 *  2026-12-11 10:46  能力値の調整：createSpeed（球速）、boostOneStat（一般選手のAランク能力）を追加。createStat/revealStats で
 *                    転生選手の能力を CONFIG.legendStats の範囲で決めるよう変更。選手カードの「球速○○km/h以上」も新しい式に合わせた
 *  2026-12-11 10:16  修正ログ欄を追加
 *  2026-12-11 10:10  null を使わない形に整理（getBlockReason は空文字、createLegend は何も返さない、
 *                    currentRegionId=''、results=[]、roulette.timer=0、SoundFX.ctx=undefined）。動作は変更なし
 *  2026-12-11 10:08  createLegend：レジェンドをゆかりの県（legendId）にだけ出現させる
 *                    （他県にランダムで出ていた不具合の修正）
 *  2026-12-10 22:53  scoutSelected：好感触の確率に CONFIG.strongBonus を加算（成功率は変更なし）
 * ========================================================================== */

// ==========================================================================
// 3. 状態と共通処理
// ==========================================================================
const gameState = {
    mode: 'solo',              // 'solo' | 'versus'
    playerCount: 2,
    names: ['', '', '', ''],   // 名前入力欄の内容
    participants: [],          // スカウト順に並んだプレイヤー
    turn: 0,                   // participants の何番目の番か
    regions: [],
    currentRegionId: '',       // 視察中の県（なければ空）
    selectedRegionId: 'kita_hokkaido', // 行き先選択でカーソルがある県
    selectedCandidateIndex: 0,
    filterTrend: 'ALL',
    filterVisited: false,
    usedNames: new Set(),      // 同姓同名を防ぐ
    results: [],               // 結果発表の内容（入学式の前は空）
    resultTab: 0
};

// HTMLの要素をIDで取り出す短縮形
const $ = id => document.getElementById(id);
// 対戦モードかどうか
const isVersus = () => gameState.mode === 'versus';
// 今ターンのプレイヤー
const currentPlayer = () => gameState.participants[gameState.turn];
// 今視察している県
const currentRegion = () => gameState.regions.find(r => r.id === gameState.currentRegionId);

// HTMLに埋め込む文字列の無害化（プレイヤー名に使う）
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// min以上max以下の整数をランダムに返す
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
// 配列からランダムに1つ選ぶ
const pickOne = list => list[randInt(0, list.length - 1)];

// weight の大きいものほど選ばれやすい抽選
function weightedRandom(items) {
    let random = Math.random() * items.reduce((sum, item) => sum + item.weight, 0);
    for (const item of items) {
        if (random < item.weight) return item;
        random -= item.weight;
    }
    return items[0];
}

// プレイヤー1人分のデータ（残り回数・有望リストなど）を作る
function createParticipant(name) {
    return {
        name,
        remaining: CONFIG.maxActions,
        roster: new Map(),   // 選手ID → { player, status, attempts }
        lost: [],            // 他プレイヤーに好感触を取られた選手
        visited: new Set(),  // 視察した県ID
        done: false          // スカウト終了
    };
}

// そのプレイヤーから見た、その選手との交渉状況（status と声をかけた回数）を返す
function getNegotiation(candidate, pt = currentPlayer()) {
    return pt.roster.get(candidate.id) || { status: 'none', attempts: 0 };
}

// 他のプレイヤーが好感触を得ていれば、そのプレイヤーを返す（いなければ何も返さない）
function findLockOwner(candidate, pt = currentPlayer()) {
    return gameState.participants.find(o => o !== pt && o.roster.get(candidate.id)?.status === 'strong');
}

// 声をかけられない理由を返す。'taken'=他の人が好感触、'done'=自分がすでに好感触。かけられる場合は空文字
function getBlockReason(candidate, pt = currentPlayer()) {
    if (findLockOwner(candidate, pt)) return 'taken';
    if (getNegotiation(candidate, pt).status === 'strong') return 'done';
    return '';
}

// 有望リストを入部対象の順位に並べる：好感触 → まずまず → 反応薄い（同じ状況なら声をかけた順）
function rankRoster(pt) {
    return [...pt.roster.values()].sort((a, b) => STATUS[b.status].priority - STATUS[a.status].priority);
}

// その県に、そのプレイヤーが声をかけられる選手が1人でもいるか
const hasScoutable = (region, pt = currentPlayer()) => region.candidates.some(c => !getBlockReason(c, pt));
// 今のプレイヤーが、その県で交渉した選手の人数
const countNegotiations = region => region.candidates.filter(c => currentPlayer().roster.has(c.id)).length;
// レジェンドか「天才」の寸評の選手か（県に入った時の効果音に使う）
const isSpecial = candidate => candidate.isLegend || candidate.isGeniusComment;

// ==========================================================================
// 4. 選手の生成
// ==========================================================================
// 同姓同名が出ないように、ランダムな選手名を作る（100回試して無理なら番号付きの名前）
function createUniqueName() {
    for (let i = 0; i < 100; i++) {
        const name = `${pickOne(LAST_NAMES)} ${pickOne(FIRST_NAMES)}`;
        if (!gameState.usedNames.has(name)) {
            gameState.usedNames.add(name);
            return name;
        }
    }
    return '山田 太郎' + randInt(1, 99);
}

// ポジションに合った寸評の一覧を返す（投手・捕手・野手）
const commentPool = pos => pos === '投手' ? COMMENTS_PITCHER : pos === '捕手' ? COMMENTS_CATCHER : COMMENTS_FIELDER;
// 前評価バーの項目名を返す（投手：球速・制球・スタミナ・変化球／野手：巧打・長打・走塁・守備）
const barLabels = pos => pos === '投手' ? ['球速', '制球', 'スタミナ', '変化球'] : ['巧打', '長打', '走塁', '守備'];

// 偏差値（30.0〜70.0）を作る。表示のみで、能力や査定には影響しない
const createDeviation = () => randInt(60, 140) / 2;

// 転生レジェンドを作る。その県にゆかりのレジェンドだけが出る。ゆかりがない県・すでに出ている場合は何も返さない（undefined）
function createLegend(region, index) {
    // レジェンドは、ゆかりの県（legendId）にだけ出現する。ゆかりの県がない県には出ない
    const legend = LEGEND_POOL.find(l => l.id === region.legendId);
    if (!legend || gameState.usedNames.has(legend.name)) return;
    gameState.usedNames.add(legend.name);

    return {
        id: `${region.id}-${index}`,
        regionName: region.name,
        name: legend.name,
        pos: legend.pos,
        record: legend.record,
        isLegend: true,
        isGeniusComment: true,
        isTrueGenius: true,
        bars: barLabels(legend.pos).map(label => ({ label, lv: randInt(4, 5) })),
        comment: legend.comment,
        deviation: createDeviation(),
        tokuno: [...legend.tokuno],
        personality: createPersonality(false)   // 性格はランダム
    };
}

// 能力レベルを1〜5の整数に収める
const clampLv = value => Math.max(1, Math.min(5, Math.round(value)));

// 前評価バー（1〜5）を作る。戦績が低くても高いバーが出ることがある。県の特徴（投手・打撃・守備・バランス・一芸）で偏り方が変わる
function createBars(pos, record, trend) {
    const { bonus, shape } = TRENDS[trend];
    const rollBar = (extra = 0) => clampLv(record.baseStat + extra + (Math.random() * 2.2 - 1.1));
    const extras = pos === '投手'
        ? [bonus.pitch, bonus.pitch, (bonus.pitch || 0) * 0.8, bonus.pitch]
        : [bonus.hit, bonus.hit, bonus.run, bonus.defense];
    let levels = extras.map(extra => rollBar(extra));
    if (shape === 'balanced') levels = balancedLevels(record);
    if (shape === 'specialist' && Math.random() < CONFIG.specialistRate) levels = specialistLevels();
    return barLabels(pos).map((label, i) => ({ label, lv: levels[i] }));
}

// バランス型の能力：4項目の差は最大1。まれに全能力が高い（4〜5）
function balancedLevels(record) {
    const isStar = Math.random() < CONFIG.balancedStarRate;
    const base = isStar ? 4 : Math.min(3, clampLv(record.baseStat + (Math.random() * 1.6 - 0.8)));
    const levels = [0, 1, 2, 3].map(() => base + randInt(0, 1));
    // 全能力4以上は balancedStarRate で当たった選手だけにする
    if (!isStar && levels.every(lv => lv >= 4)) levels[randInt(0, 3)] = 3;
    return levels;
}

// 一芸型の能力：1つだけ4〜5で、残りは1〜2
function specialistLevels() {
    const best = randInt(0, 3);
    return [0, 1, 2, 3].map(i => i === best ? randInt(4, 5) : randInt(1, 2));
}

// 寸評と、身につく特殊能力を決める。「天才」の寸評の場合は専用の文言になる
function createComment(pos, isGeniusComment, isTrueGenius) {
    const pool = commentPool(pos);
    const tokuno = [];
    if (isGeniusComment) {
        if (isTrueGenius && Math.random() < CONFIG.geniusTokunoRate) {
            const extra = pool[randInt(0, pool.length - 2)]; // 末尾の「素材型」は除く
            if (extra.tokuno) tokuno.push(extra.tokuno);
        }
        return { comment: '彼は「天才」なのかもしれない', tokuno };
    }
    const chosen = weightedRandom(pool);
    if (chosen.tokuno) {
        const roll = Math.random();
        if (roll < CONFIG.tokunoUpgradeRate && chosen.altTokuno) tokuno.push(chosen.altTokuno);
        else if (roll < CONFIG.tokunoGetRate) tokuno.push(chosen.tokuno);
    }
    return { comment: chosen.text, tokuno };
}

// 性格を決める。本物の天才は天才肌固定。内気は少しレアになるよう調整
function createPersonality(isTrueGenius) {
    const personality = pickOne(PERSONALITIES);
    if (isTrueGenius) return '天才肌';
    if (personality === '内気' && Math.random() < 0.4) return 'ごくふつう'; // 内気は少しレア
    return personality;
}

// 候補選手を1人作る。確率でレジェンドになり、そうでなければ県の特徴に沿ったポジション・戦績・能力・寸評・性格を抽選する
function createCandidate(region, index) {
    if (Math.random() < CONFIG.legendRate) {
        const legend = createLegend(region, index);
        if (legend) return legend;
    }

    const pos = pickOne(TRENDS[region.trend].positions);
    const record = weightedRandom(RECORDS);
    const bars = createBars(pos, record, region.trend);

    const isGeniusComment = Math.random() < CONFIG.geniusRate;
    const isTrueGenius = isGeniusComment &&
        Math.random() < CONFIG.trueGeniusRate[record.national ? 'national' : 'other'];
    const isBalanced = TRENDS[region.trend].shape === 'balanced';
    if (isTrueGenius) {
        if (isBalanced) {
            // バランスを崩さないよう、全能力をまとめて引き上げる
            const lift = Math.max(0, 3 - Math.min(...bars.map(b => b.lv)));
            bars.forEach(b => b.lv = Math.min(5, b.lv + lift));
        } else {
            bars.forEach(b => b.lv = Math.max(b.lv, randInt(3, 5)));
        }
    }

    const { comment, tokuno } = createComment(pos, isGeniusComment, isTrueGenius);
    const personality = createPersonality(isTrueGenius);

    return {
        id: `${region.id}-${index}`,
        regionName: region.name,
        name: createUniqueName(),
        deviation: createDeviation(),
        pos,
        record: record.name,
        isLegend: false,
        isGeniusComment,
        isTrueGenius,
        isBalanced,
        bars,
        comment,
        tokuno,
        personality
    };
}

// 49地区（47都道府県のうち、北海道と東京を2地区に分割）の特徴をランダムに割り当て、各県の候補選手を作る。候補は投手→捕手→内野手→外野手の順に並べる
function createRegions() {
    gameState.usedNames.clear();
    return REGIONS_MASTER.map(master => {
        const region = { ...master, trend: pickOne(Object.keys(TRENDS)) };
        region.candidates = Array.from({ length: CONFIG.candidatesPerRegion }, (_, i) => createCandidate(region, i))
            .sort((a, b) => POSITIONS[a.pos].order - POSITIONS[b.pos].order);
        return region;
    });
}

// ==========================================================================
// 5. 画面・ダイアログ・効果音
// ==========================================================================
const SoundFX = {
    ctx: undefined,            // 最初の効果音で作る
    enabled: true,
    init() {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!this.ctx && AudioContext) this.ctx = new AudioContext();
        if (this.ctx?.state === 'suspended') this.ctx.resume();
    },
    // notes: [周波数, 開始までの秒数, 長さ（秒）] の配列
    play(type, volume, notes) {
        if (!this.enabled) return;
        this.init();
        if (!this.ctx) return;
        notes.forEach(([freq, delay, duration]) => {
            const start = this.ctx.currentTime + delay;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, start);
            gain.gain.setValueAtTime(volume, start);
            gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(start);
            osc.stop(start + duration);
        });
    },
    click()   { this.play('sine', 0.1, [[660, 0, 0.08]]); },
    success() { this.play('triangle', 0.15, [[523.25, 0, 0.12], [659.25, 0.09, 0.12], [783.99, 0.18, 0.12], [1046.5, 0.27, 0.35]]); },
    neutral() { this.play('sine', 0.12, [[440, 0, 0.15], [554.37, 0.12, 0.25]]); },
    fail()    { this.play('sawtooth', 0.08, [[311.13, 0, 0.18], [277.18, 0.15, 0.3]]); },
    rare()    { this.play('sine', 0.12, [587.33, 739.99, 880, 1174.66, 1479.98].map((f, i) => [f, i * 0.06, 0.25])); }
};

// 効果音のON/OFFを切り替える
function toggleSound() {
    SoundFX.enabled = !SoundFX.enabled;
    document.querySelectorAll('.sound-btn').forEach(b => b.textContent = SoundFX.enabled ? '♪ ON' : '♪ OFF');
    SoundFX.click();
}

// フルスクリーンの切り替え（非対応の端末ではボタンを隠す）
const canFullscreen = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
const getFullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement;

// フルスクリーンの切り替え（非対応の端末ではボタンを隠す）
function toggleFullscreen() {
    SoundFX.click();
    const root = document.documentElement;
    if (getFullscreenElement()) {
        (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } else {
        const request = root.requestFullscreen || root.webkitRequestFullscreen;
        Promise.resolve(request.call(root)).catch(() => showToast('フルスクリーンにできませんでした'));
    }
}

// フルスクリーンボタンの表示（全画面／全画面を終了）を今の状態に合わせる
function updateFullscreenButtons() {
    const label = getFullscreenElement() ? '⛶ 全画面を終了' : '⛶ 全画面';
    document.querySelectorAll('.fullscreen-btn').forEach(b => {
        b.textContent = label;
        b.classList.toggle('hidden', !canFullscreen);
    });
}
document.addEventListener('fullscreenchange', updateFullscreenButtons);
document.addEventListener('webkitfullscreenchange', updateFullscreenButtons);
updateFullscreenButtons();

// 指定した画面だけを表示し、ほかの画面を隠す
function switchScreen(screenId) {
    document.querySelectorAll('.screen').forEach(el => el.classList.toggle('hidden', el.id !== screenId));
    window.scrollTo(0, 0);
}

// 表示中の画面をふわっと表示する
function fadeIn(screenId) {
    const screen = $(screenId);
    screen.classList.remove('fade-in');
    void screen.offsetWidth; // アニメーションを最初からやり直す
    screen.classList.add('fade-in');
}

// ダイアログが開いているか
const isModalOpen = () => !$('modal').classList.contains('hidden');

// ダイアログを表示する。buttons: [{ label, primary, onClick }]。ボタンを押すと閉じてから onClick を実行する
function showModal({ title, body, buttons }) {
    $('modal-title').textContent = title;
    $('modal-body').innerHTML = body;
    const box = $('modal-buttons');
    box.innerHTML = '';
    buttons.forEach(({ label, primary, onClick }) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = primary ? 'btn btn-primary' : 'btn';
        button.textContent = label;
        button.onclick = () => {
            $('modal').classList.add('hidden');
            SoundFX.click();
            onClick?.();
        };
        box.appendChild(button);
    });
    $('modal').classList.remove('hidden');
    (box.querySelector('.btn-primary') || box.firstChild).focus({ preventScroll: true });
}

// OKボタンだけの通知ダイアログを表示する
function showNotice(title, text) {
    showModal({ title, body: `<p>${text}</p>`, buttons: [{ label: 'OK', primary: true }] });
}

// 「はい」「いいえ」の確認ダイアログを表示する。はいを左、いいえを右に並べ、はいを押すと onYes を実行する
function showYesNo(title, text, onYes) {
    showModal({ title, body: `<p>${text}</p>`, buttons: [{ label: 'はい', primary: true, onClick: onYes }, { label: 'いいえ' }] });
}

// 画面を一瞬白くフラッシュさせる演出
function triggerFlash() {
    const overlay = $('flash-overlay');
    overlay.classList.remove('flash');
    void overlay.offsetWidth; // アニメーションを最初からやり直す
    overlay.classList.add('flash');
}

// 画面下に短いメッセージを2.5秒だけ表示する
function showToast(message) {
    const toast = $('toast');
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2500);
}

// ポジションのバッジ（色分けされた略称または正式名）のHTMLを作る
const posBadge = (pos, wide = false) =>
    `<span class="pos pos-${POSITIONS[pos].group}">${wide ? pos : POSITIONS[pos].short}</span>`;

// ==========================================================================
// 6. スタート画面（モード → 人数 → 名前 → 順番）
// ==========================================================================
const SETUP_MESSAGES = {
    mode: 'モードを選んでください。',
    count: '対戦するプレイ人数を選んで「決定」を押してください。',
    names: 'それぞれの名前を入力してください。空欄の場合は「プレイヤー1」のようになります。',
    order: '「ストップ」を押すと、全員のスカウト順が決まります。'
};

// スタート画面の段階（mode→count→names→order）を切り替え、その段階の案内文や入力欄を表示する
function showSetup(step) {
    stopRoulette();
    document.querySelectorAll('.setup-step').forEach(el => el.classList.toggle('hidden', el.dataset.step !== step));
    $('setup-info').textContent = SETUP_MESSAGES[step];
    if (step === 'count') {
        document.querySelectorAll('[data-count]').forEach(b => b.classList.toggle('is-selected', Number(b.dataset.count) === gameState.playerCount));
    }
    if (step === 'names') {
        $('name-fields').innerHTML = Array.from({ length: gameState.playerCount }, (_, i) =>
            `<label class="name-field"><span>${i + 1}人目</span><input type="text" maxlength="${CONFIG.maxNameLength}" value="${escapeHtml(gameState.names[i])}" placeholder="プレイヤー${i + 1}" oninput="gameState.names[${i}] = this.value"></label>`
        ).join('');
    }
}

// ひとりプレイか対戦かを選ぶ。ひとりならすぐ開始、対戦なら人数選択へ進む
function chooseMode(mode) {
    SoundFX.click();
    gameState.mode = mode;
    if (mode === 'solo') {
        gameState.participants = [createParticipant('自校')];
        startGame();
    } else {
        showSetup('count');
    }
}

// 対戦の人数（2〜4人）を選ぶ
function setPlayerCount(count) {
    SoundFX.click();
    gameState.playerCount = count;
    showSetup('count');
}

// 名前を確定し、スカウト順をランダムに決める
// 名前を確定し、スカウト順をルーレットで決める
// （順番は先に抽選済み。「ストップ」を1回押すと、全員の順番が一括で止まる）
const roulette = { order: [], busy: false, timer: 0 };

// 名前を確定し（空欄は「プレイヤー1」、同名は番号付き）、スカウト順を抽選して、ルーレットを回し始める
function decideOrder() {
    SoundFX.success();
    const used = new Set();
    const names = Array.from({ length: gameState.playerCount }, (_, i) => {
        const base = gameState.names[i].trim() || `プレイヤー${i + 1}`;
        let name = base;
        for (let n = 2; used.has(name); n++) name = `${base}(${n})`;
        used.add(name);
        return name;
    });
    gameState.participants = shuffle(names).map(createParticipant);
    roulette.order = gameState.participants.map(p => p.name);

    $('order-list').innerHTML = names.map((_, i) =>
        `<li class="is-spinning"><b>${i + 1}番目</b><span class="slot"></span></li>`).join('');
    showSetup('order');
    $('roulette-btn').textContent = 'ストップ';
    $('roulette-btn').disabled = false;
    $('roulette-start').classList.add('hidden');
    startRoulette();
}

// 配列をランダムに並べ替えたコピーを返す
function shuffle(list) {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = randInt(0, i);
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

// ルーレットの全員の枠を、重複しない並びでいっせいに切り替える
function showShuffledSlots() {
    const names = shuffle(roulette.order);
    document.querySelectorAll('#order-list .slot').forEach((el, i) => el.textContent = names[i]);
}

// ルーレットを回し始める（80ミリ秒ごとに枠を切り替える）
function startRoulette() {
    stopRoulette();
    showShuffledSlots();
    roulette.timer = setInterval(() => {
        showShuffledSlots();
        SoundFX.play('sine', 0.04, [[880, 0, 0.03]]);
    }, 80);
}

// ルーレットの回転を止める（画面を離れるときにも呼ぶ）
function stopRoulette() {
    clearInterval(roulette.timer);
    roulette.timer = 0;
    roulette.busy = false;
}

// 「ストップ」：全員の枠が減速して、先に決めてあった順番で止まる。止まると「スカウト開始」が出る
function stopSlots() {
    if (roulette.busy || !roulette.timer) return;
    clearInterval(roulette.timer);
    roulette.timer = 0;
    roulette.busy = true;
    $('roulette-btn').disabled = true;
    const delays = [100, 140, 200, 280, 400, 560];
    let step = 0;
    const next = () => {
        if (!roulette.busy) return; // 途中で画面を離れた
        if (step < delays.length) {
            showShuffledSlots();
            SoundFX.play('sine', 0.06, [[660, 0, 0.05]]);
            setTimeout(next, delays[step++]);
            return;
        }
        roulette.busy = false;
        document.querySelectorAll('#order-list .slot').forEach((el, i) => el.textContent = roulette.order[i]);
        document.querySelectorAll('#order-list li').forEach(li => li.classList.replace('is-spinning', 'is-fixed'));
        SoundFX.success();
        $('roulette-btn').textContent = '決定！';
        $('roulette-start').classList.remove('hidden');
        $('setup-info').textContent = 'スカウト順が決まりました。この順番でターンを進めます。';
    };
    next();
}

// スタート画面に戻り、対戦モードで入力した名前などをクリアする
function resetToStart() {
    SoundFX.click();
    // 対戦モードで入力した内容と、ゲームの進行状態をすべてクリア
    gameState.names = ['', '', '', ''];
    gameState.playerCount = 2;
    gameState.participants = [];
    gameState.turn = 0;
    gameState.regions = [];
    gameState.results = [];
    gameState.selectedRegionId = 'kita_hokkaido';
    gameState.currentRegionId = '';
    gameState.filterTrend = 'ALL';
    gameState.filterVisited = false;
    showSetup('mode');
    switchScreen('screen-start');
}

// 行き先選択画面の「終了する」：確認のあと、すべてリセットしてスタート画面に戻る
function confirmQuit() {
    SoundFX.click();
    showYesNo('終了する', 'ゲームを終了して、スタート画面に戻ります。これまでの内容はすべてリセットされます。よろしいですか？', resetToStart);
}

// ==========================================================================
// 7. ゲーム進行（ターン管理）
// ==========================================================================
// ゲームを始める。県の特徴と選手を作り直し、最初のターンを始める
function startGame() {
    SoundFX.init();
    SoundFX.success();
    gameState.turn = 0;
    gameState.selectedRegionId = 'kita_hokkaido';
    gameState.filterTrend = 'ALL';
    gameState.filterVisited = false;
    gameState.results = [];
    gameState.regions = createRegions();
    beginTurn();
}

// 行き先選択画面を表示する（戻ってきた直後は、1回押しで特徴を確認できる状態にする）
function showRegionScreen() {
    regionPicked = false; // 戻ってきた直後は、1回押しで特徴を確認できるようにする
    switchScreen('screen-regions');
    updateStatusBar();
    renderRegions();
}

// ターンを始める。行き先選択画面を出し、対戦なら「ターン交代」ダイアログで誰の番かを知らせる
function beginTurn() {
    showRegionScreen();
    if (!isVersus()) return;
    const pt = currentPlayer();
    showModal({
        title: 'ターン交代',
        body: `<p class="turn-name">${escapeHtml(pt.name)} さんの番です</p><p>残りスカウト ${pt.remaining}回</p>`,
        buttons: [{ label: 'スカウトを始める', primary: true }]
    });
}

// スカウト・見送り・終了のあとに呼び、次の画面を決める。終了条件（回数切れ・好感触が上限人数・声をかけられる選手なし）を判定し、次の人のターンか、全員終了なら終了告知へ進む
function endAction() {
    const pt = currentPlayer();
    const strongCount = [...pt.roster.values()].filter(e => e.status === 'strong').length;
    if (pt.remaining <= 0 || strongCount >= CONFIG.maxRoster) pt.done = true;

    if (!isVersus()) {
        if (pt.done) announceCeremony();
        else showRegionScreen();
        return;
    }

    // 声をかけられる選手がいないプレイヤーは終了扱い
    gameState.participants.forEach(p => {
        if (!gameState.regions.some(r => hasScoutable(r, p))) p.done = true;
    });
    // 次の未終了プレイヤーへ
    const count = gameState.participants.length;
    for (let i = 1; i <= count; i++) {
        const next = (gameState.turn + i) % count;
        if (!gameState.participants[next].done) {
            gameState.turn = next;
            beginTurn();
            return;
        }
    }
    announceCeremony();
}

// 上部の残り回数・有望人数と、対戦時の順番表示を更新する
function updateStatusBar() {
    const pt = currentPlayer();
    const status = `${isVersus() ? `<span class="pill pill-turn">${escapeHtml(pt.name)} の番</span>` : ''}
        <span class="pill">残り <b>${pt.remaining}</b>/${CONFIG.maxActions}回</span>
        <span class="pill">有望 <b>${pt.roster.size}</b>名</span>`;
    document.querySelectorAll('.status').forEach(el => el.innerHTML = status);

    const order = isVersus() ? gameState.participants.map((p, i) =>
        `<span class="order-chip${i === gameState.turn ? ' is-turn' : ''}${p.done ? ' is-done' : ''}">${i + 1}. ${escapeHtml(p.name)}<small>${p.done ? '終了' : `残り${p.remaining}`}</small></span>`
    ).join('') : '';
    document.querySelectorAll('.order-bar').forEach(el => el.innerHTML = order);
}

// 「入学式へ」ボタン：確認のあと、そのプレイヤーのスカウトを終了する
function confirmFinishEarly() {
    const pt = currentPlayer();
    SoundFX.click();
    const text = isVersus()
        ? `${escapeHtml(pt.name)} さんのスカウトを終了します。残り${pt.remaining}回は使えなくなります。よろしいですか？<br>（全員が終了すると結果発表です）`
        : `残り回数が ${pt.remaining} 回あります。スカウトを終了して入学式へ進みますか？`;
    showYesNo('入学式へ', text, () => {
        pt.done = true;
        if (isVersus()) endAction();
        else announceCeremony();
    });
}

// スカウト済選手の一覧を表示する。好感触の順に並べ、入部対象の上限を超える選手には「圏外」を付ける
function showRoster() {
    SoundFX.click();
    const pt = currentPlayer();
    const rows = rankRoster(pt).map(({ player, status, attempts }, i) => `
        <li${i >= CONFIG.maxRoster ? ' class="is-out"' : ''}>${posBadge(player.pos)}
            <span class="cand-name">${player.name}<small>${player.regionName}「${player.comment}」</small></span>
            <span class="react react-${status}">${i >= CONFIG.maxRoster ? '圏外・' : ''}${STATUS[status].label}<small> ${attempts}回</small></span></li>`).join('');
    showModal({
        title: `スカウト済選手（${pt.roster.size}名）`,
        body: rows ? `<p class="roster-note">入学式で入部対象になるのは、好感触の順に最大${CONFIG.maxRoster}名です。</p><ul class="roster">${rows}</ul>` : '<p>まだ声をかけた選手はいません。</p>',
        buttons: [{ label: '閉じる', primary: true }]
    });
}

// ==========================================================================
// 8. 行き先選択画面（日本地図＋MENUリスト）
// ==========================================================================
// その県が、凡例の絞り込み（特徴・視察済のみ）に合っているか
function matchesFilter(region) {
    if (gameState.filterTrend !== 'ALL' && region.trend !== gameState.filterTrend) return false;
    if (gameState.filterVisited && !currentPlayer().visited.has(region.id) && !countNegotiations(region)) return false;
    return true;
}

// 「青　森」のようなMENU用の表記を作る
function menuName(name) {
    const short = /[県府都]$/.test(name) ? name.slice(0, -1) : name;   // 北北海道・東東京などは、そのまま表示
    return short.length === 2 ? `${short[0]}　${short[1]}` : short;
}

// 地図の県の形を作る。最初の1回だけ作り、以後は色などを更新する
function buildMap() {
    const layer = $('dest-prefs');
    if (layer.childElementCount) return;
    const createSvg = tag => document.createElementNS('http://www.w3.org/2000/svg', tag);
    REGIONS_MASTER.forEach(region => {
        const path = createSvg('path');
        path.setAttribute('d', MAP_SHAPES[region.id].d);
        path.dataset.id = region.id;
        path.onclick = () => chooseRegion(region.id);
        path.appendChild(createSvg('title'));
        layer.appendChild(path);
    });
}

// 県の特徴に合わせて地図の色と吹き出しを塗り直す
function paintMap() {
    gameState.regions.forEach(region => {
        const path = document.querySelector(`#dest-prefs path[data-id="${region.id}"]`);
        path.setAttribute('fill', TRENDS[region.trend].color);
        path.querySelector('title').textContent = `${region.name}（${region.trend}）`;
    });
}

// 行き先選択画面全体（地図・MENU・凡例・説明）を描き直す
function renderRegions() {
    buildMap();
    paintMap();
    const visible = gameState.regions.filter(matchesFilter);
    if (visible.length && !visible.some(r => r.id === gameState.selectedRegionId)) {
        gameState.selectedRegionId = visible[0].id;
    }
    renderRegionList(visible);
    renderMapMarkers();
    renderLegend();
    updateRegionSelection();
}

// 左側のMENUリスト（県の一覧と「交渉n」「視察済」の表示）を描く
function renderRegionList(regions) {
    const list = $('dest-list');
    const scroll = list.scrollTop;
    list.innerHTML = regions.length ? regions.map(r => {
        const count = countNegotiations(r);
        const state = count ? `<span class="dest-state nego">交渉${count}</span>`
            : currentPlayer().visited.has(r.id) ? '<span class="dest-state">視察済</span>' : '';
        return `<button type="button" class="dest-item" data-id="${r.id}" onclick="chooseRegion('${r.id}')"><span class="dest-chip" style="background:${TRENDS[r.trend].color}"></span>${menuName(r.name)}${state}</button>`;
    }).join('') : '<p class="dest-empty">該当する県はありません。</p>';
    list.scrollTop = scroll;
}

// 地図上の「視察済」「交渉人数」の丸印を描く
function renderMapMarkers() {
    $('dest-markers').innerHTML = gameState.regions.map(r => {
        const count = countNegotiations(r);
        if (!count && !currentPlayer().visited.has(r.id)) return '';
        const [x, y] = MAP_SHAPES[r.id].c;
        return `<circle cx="${x}" cy="${y}" r="9" fill="${count ? '#059669' : '#1e293b'}" stroke="#fff" stroke-width="2"/>
            <text x="${x}" y="${y + 4}" text-anchor="middle" font-size="12" font-weight="900" fill="#fff">${count || '✓'}</text>`;
    }).join('');
}

// 凡例（押すと絞り込み）を描く
function renderLegend() {
    const button = (active, onclick, content) =>
        `<button type="button" class="${active ? 'is-active' : ''}" aria-pressed="${active}" onclick="${onclick}">${content}</button>`;
    const trends = Object.entries(TRENDS).map(([trend, t]) =>
        button(gameState.filterTrend === trend, `toggleTrendFilter('${trend}')`, `<i style="background:${t.color}"></i>${trend}`)
    ).join('');
    $('dest-legend').innerHTML = trends + button(gameState.filterVisited, 'toggleVisitedFilter()', '✓ 視察済のみ');
}

// カーソル位置を地図・リスト・地区ラベル・下部の説明（ポジション別の人数と県の特徴）に反映する
function updateRegionSelection() {
    const selected = gameState.regions.find(r => r.id === gameState.selectedRegionId);
    const hasMatch = gameState.regions.some(matchesFilter);

    gameState.regions.forEach(r => {
        const path = document.querySelector(`#dest-prefs path[data-id="${r.id}"]`);
        path.setAttribute('class', `dest-pref${matchesFilter(r) ? '' : ' is-dim'}${hasMatch && r === selected ? ' is-selected' : ''}`);
        if (r === selected) path.parentNode.appendChild(path); // 枠線が隠れないよう最前面へ
    });
    document.querySelectorAll('.dest-label').forEach(el => {
        el.classList.toggle('is-selected', hasMatch && el.dataset.area === selected.area);
    });

    const list = $('dest-list');
    list.querySelectorAll('.dest-item').forEach(el => {
        const isOn = el.dataset.id === selected.id;
        el.classList.toggle('is-selected', isOn);
        if (!isOn) return;
        // ページ全体は動かさず、リスト内だけスクロール
        const bottom = el.offsetTop + el.offsetHeight;
        if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop - 3;
        else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 3;
    });

    const count = group => selected.candidates.filter(c => POSITIONS[c.pos].group === group).length;
    $('dest-info').innerHTML = hasMatch ? `
        <span class="name">${selected.name}</span>
        <span>投手 ${count(0)}人</span>
        <span>捕手 ${count(1)}人</span>
        <span>内野手 ${count(2)}人</span>
        <span>外野手 ${count(3)}人</span>
        <span class="desc">【${selected.trend}】${TRENDS[selected.trend].desc}</span>
    ` : '<span>条件に一致する都道府県がありません。凡例の絞り込みを解除してください。</span>';
}

// 画面を開いたあとに、プレイヤーが県を選んだか（選んだ県をもう一度押すと行き先確認になる）
let regionPicked = false;

// カーソルを指定した県に移し、特徴を表示する（確認ダイアログは出さない）
function moveCursor(regionId) {
    SoundFX.click();
    regionPicked = true;
    gameState.selectedRegionId = regionId;
    updateRegionSelection();
}

// 県を押したときの処理。1回押すと特徴を表示し、同じ県をもう一度押すと行き先確認を出す
function chooseRegion(regionId) {
    const region = gameState.regions.find(r => r.id === regionId);
    if (isModalOpen() || !matchesFilter(region)) return;
    if (!(regionPicked && gameState.selectedRegionId === regionId)) {
        moveCursor(regionId);
        return;
    }
    confirmRegion(region);
}

// スカウトに行くか確認する。声をかけられる選手がいない県は、案内を出して止める。「はい」で選手選択画面へ
function confirmRegion(region) {
    const regionId = region.id;
    if (!hasScoutable(region)) {
        showNotice('行き先選択', `${region.name}には、声をかけられる選手がいません。別の県を選んでください。`);
        return;
    }
    showYesNo('行き先確認', `${region.name}にスカウトに行きます。よろしいですか？`, () => {
        openRegion(regionId);
        fadeIn('screen-candidates');
    });
}

// 「決定」ボタン・Enterキー：カーソル中の県の行き先確認を出す
function decideRegion() {
    const region = gameState.regions.find(r => r.id === gameState.selectedRegionId);
    if (!isModalOpen() && matchesFilter(region)) confirmRegion(region);
}

// 地区ラベルを押したとき、その地区の最初の県にカーソルを移す
function jumpToArea(area) {
    const region = gameState.regions.find(r => r.area === area && matchesFilter(r));
    if (region) moveCursor(region.id);
}

// 県の特徴での絞り込みを切り替える（同じ特徴をもう一度押すと解除）
function toggleTrendFilter(trend) {
    SoundFX.click();
    gameState.filterTrend = gameState.filterTrend === trend ? 'ALL' : trend;
    renderRegions();
}

// 「視察済のみ」の絞り込みを切り替える
function toggleVisitedFilter() {
    SoundFX.click();
    gameState.filterVisited = !gameState.filterVisited;
    renderRegions();
}

// ==========================================================================
// 9. 選手選択画面とスカウト交渉
//    県を決めた後は、声をかけるか見送るまで行き先選択に戻れない
// ==========================================================================
// 県を決めて選手選択画面を開く。視察済にし、最初に声をかけられる選手にカーソルを合わせる。県を決めたら、声をかけるか見送るまで行き先選択には戻れない
function openRegion(regionId) {
    gameState.currentRegionId = regionId;
    const region = currentRegion();
    // 最初に声をかけられる選手にカーソルを合わせる
    gameState.selectedCandidateIndex = Math.max(0, region.candidates.findIndex(c => !getBlockReason(c)));
    currentPlayer().visited.add(regionId);
    if (region.candidates.some(isSpecial)) SoundFX.rare();

    switchScreen('screen-candidates');
    updateStatusBar();
    renderCandidates();
}

// 選手選択画面（候補の一覧と下部の操作バー）を描き直す
function renderCandidates() {
    const region = currentRegion();
    $('cand-region').textContent = `${region.name}（${region.trend}）`;
    $('cand-list').innerHTML = region.candidates.map(candidateCard).join('');
    renderCandidateAction(region.candidates[gameState.selectedCandidateIndex]);
}

// 選手の似顔絵の代わりに使う、簡単な帽子と肩のアイコン
const PLAYER_ICON = `<svg viewBox="0 0 64 64" aria-hidden="true">
    <path d="M12 64c2-14 10-19 20-19s18 5 20 19z" fill="#475569"/>
    <circle cx="32" cy="31" r="14" fill="#cbd5e1"/>
    <path d="M18 27c0-10 6-15 14-15s14 5 14 15z" fill="#1e3a5f"/>
    <rect x="16" y="26" width="32" height="4" rx="2" fill="#0f172a"/>
</svg>`;
const MOODS = { strong: '😊', moderate: '🙂', weak: '😐' };

// 前評価バー1本のHTMLを作る。投手の球速は目安の km/h で表示する（入学後はこの値以上になる）
function cardBar(bar) {
    if (bar.label === '球速') {
        const speed = Math.floor((CONFIG.speed.base + bar.lv * CONFIG.speed.perLv - CONFIG.speed.noise) / 5) * 5;
        return `<div class="speed">球速<b>${speed}</b>km/h以上</div>`;
    }
    return `<div class="card-bar"><span>${bar.label}</span><span class="bar-track"><span class="bar-fill lv-${bar.lv}"></span></span></div>`;
}

// 候補選手1人分のカード（顔・名前・ポジション・偏差値・戦績・寸評・能力バー・交渉状況）のHTMLを作る
function candidateCard(c, index) {
    const { status, attempts } = getNegotiation(c);
    const owner = findLockOwner(c);
    const tone = POSITIONS[c.pos].group;
    const isNational = RECORDS.find(r => r.name === c.record).national;
    const classes = ['scout-card',
        index === gameState.selectedCandidateIndex && 'is-selected',
        owner && 'is-taken'].filter(Boolean).join(' ');
    const note = owner ? `<span class="card-note">${escapeHtml(owner.name)}が好感触</span>`
        : attempts ? `<span class="card-note${status === 'strong' ? ' strong' : ''}">${STATUS[status].label}（${attempts}回）</span>` : '';

    return `<button type="button" class="${classes}" aria-pressed="${index === gameState.selectedCandidateIndex}" onclick="selectCandidate(${index})">
        <span class="face">${PLAYER_ICON}${MOODS[status] ? `<span class="mood">${MOODS[status]}</span>` : ''}</span>
        <span class="card-main">
            <span class="card-head">
                <span class="name-box tone-${tone}">${c.name}</span>
                <span class="pos-box tone-${tone}">${POSITIONS[c.pos].short}</span>
                <span class="deviation">偏差値<b>${c.deviation.toFixed(1)}</b></span>
                ${c.isLegend ? '<span class="legend-tag">★ 転生</span>' : ''}
                ${note}
            </span>
            <span class="card-table">
                <span>戦績</span><span class="${isNational ? 'record-national' : ''}">${c.record}</span>
                <span>寸評</span><span>${c.comment}</span>
            </span>
        </span>
        <span class="card-bars">${c.bars.map(cardBar).join('')}</span>
    </button>`;
}

// 画面下部の操作バー（声をかける／再スカウト／見送る）を描く。声をかけられない選手のときはボタンを押せなくする
function renderCandidateAction(c) {
    const { attempts } = getNegotiation(c);
    const reason = getBlockReason(c);
    const label = reason === 'taken' ? 'スカウトできません'
        : reason === 'done' ? '入部内定レベル（交渉完了）'
        : attempts ? `${c.name} を再スカウトする（${attempts + 1}回目・成功率UP）`
        : `${c.name} に声をかける`;
    $('cand-action').innerHTML = `
        <p>声をかけるか「見送る」まで、行き先選択には戻れません。</p>
        <button type="button" class="btn btn-scout" onclick="scoutSelected()" ${reason ? 'disabled' : ''}>${label}</button>
        <button type="button" class="btn" onclick="passRegion()">見送る（1回消費）</button>`;
}

// 選手カードを選ぶ（カーソルを移す）
function selectCandidate(index) {
    SoundFX.click();
    gameState.selectedCandidateIndex = index;
    renderCandidates();
}

// 声をかけずに1回消費する（確認のあと、行き先選択か次の人のターンへ）
function passRegion() {
    const pt = currentPlayer();
    if (isModalOpen() || pt.done || pt.remaining <= 0) return;
    SoundFX.click();
    const next = isVersus() ? '次のプレイヤーの番になります' : '行き先選択に戻ります';
    showYesNo('見送る', `スカウト回数を1回消費して、${next}。よろしいですか？`, () => {
        SoundFX.fail();
        pt.remaining--;
        endAction();
    });
}

// 勧誘の成功率を計算する。戦績ごとの基本値から、レジェンドは下げ、再スカウトの回数ぶん上げる（上限あり）
function calcSuccessRate(player, attempts) {
    let rate = RECORDS.find(r => r.name === player.record).successRate;
    if (player.isLegend) rate -= CONFIG.legendPenalty;
    return Math.min(CONFIG.maxSuccessRate, rate + (attempts - 1) * CONFIG.retryBonus);
}

// 交渉結果の表示内容
const NEGOTIATION_RESULTS = {
    strong: {
        badge: 'かなり手応えあり！',
        quote: '「ぜひ貴校で甲子園を目指したいです！」',
        message: name => `${name}選手と保護者から非常に前向きな返事をもらった！入学式での入部がほぼ確実となった。`
    },
    moderate: {
        badge: 'まずまずの反応',
        quote: '「興味はあります。前向きに検討させてください」',
        message: () => '感触は悪くない。このままでも入部する可能性はあるが、再度声をかければ確実になるだろう。'
    },
    weak: {
        badge: '反応が薄い…',
        quote: '「他にも誘われている高校があって…」',
        message: () => 'まだ迷っているようだ。しかし顔は覚えてもらえたため、もう一度声をかければ反応が変わるかもしれない！'
    }
};

// 「声をかける」：成功率で結果（好感触・まずまず・反応薄い）を抽選し、回数を1つ消費して有望リストを更新する。好感触になった選手は、他のプレイヤーの有望リストから外れる。まず「結果は…」を見せる
function scoutSelected() {
    const player = currentRegion()?.candidates[gameState.selectedCandidateIndex];
    const pt = currentPlayer();
    if (!player || isModalOpen() || pt.done || pt.remaining <= 0 || getBlockReason(player)) return;

    const previous = getNegotiation(player);
    const attempts = previous.attempts + 1;
    const successRate = calcSuccessRate(player, attempts);
    const roll = Math.random();
    const strongRate = Math.min(successRate, successRate * CONFIG.strongShare + CONFIG.strongBonus);
    const outcome = roll < strongRate ? 'strong' : roll < successRate ? 'moderate' : 'weak';
    // 「反応が薄い」場合は、前回の良い状況を下げない
    const status = outcome === 'weak' && previous.status !== 'none' ? previous.status : outcome;

    pt.remaining--;
    pt.roster.set(player.id, { player, status, attempts });
    // 好感触になった選手は、他プレイヤーの有望リストから外れる
    if (status === 'strong') {
        gameState.participants.forEach(o => {
            if (o !== pt && o.roster.delete(player.id)) o.lost.push(player);
        });
    }

    // 「結果は…」を見せてから、次の操作で結果を表示する
    showModal({
        title: 'スカウト',
        body: `<p class="turn-name">${player.name}をスカウトした。</p><p>結果は．．．</p>`,
        buttons: [{ label: '次に進む', primary: true, onClick: () => revealNegotiation(player, outcome) }]
    });
}

// 交渉結果を画面に反映して表示する（効果音と、好感触のときのフラッシュ付き）
function revealNegotiation(player, outcome) {
    if (outcome === 'strong') { SoundFX.success(); triggerFlash(); }
    else if (outcome === 'moderate') SoundFX.neutral();
    else SoundFX.fail();

    updateStatusBar();
    renderCandidates();
    showNegotiationResult(player, outcome);
}

// スカウト交渉結果のダイアログを表示する。「次へ進む」で endAction に進む
function showNegotiationResult(player, outcome) {
    const { badge, quote, message } = NEGOTIATION_RESULTS[outcome];
    // 実在の選手（レジェンド）には架空の発言をさせない
    const text = (player.isLegend ? '' : quote) + message(player.name);
    showModal({
        title: 'スカウト交渉結果',
        body: `<p class="turn-name">${player.name}<small>（${player.pos}・${player.regionName}）</small></p>
            <p><span class="result result-${outcome}">${badge}</span></p><p>${text}</p>`,
        buttons: [{ label: '次へ進む', primary: true, onClick: endAction }]
    });
}

// ==========================================================================
// 10. 入学式・結果発表
// ==========================================================================
// 入学時の能力1項目を作る（能力レベルから数値を出して、ランクG〜Aに変換する）
function createStat(label, lv, player, legendRange) {
    let value = lv * 14 + randInt(-4, 7);
    if (player.isTrueGenius) value += 16;
    if (player.isLegend) value = randInt(...legendRange); // 転生選手は CONFIG.legendStats の範囲で決める
    const rank = STAT_RANKS.find(([min]) => value >= min)?.[1] || 'G';
    return { label, value: rank, raw: value };
}

// 入学時の球速（投手）。転生選手は legendSpeed の範囲、それ以外はバーの高さで決まる
function createSpeed(p, speedLv) {
    const { base, perLv, noise, geniusBonus, max } = CONFIG.speed;
    if (p.isLegend) return randInt(...CONFIG.legendSpeed);
    return Math.min(max, base + speedLv * perLv + randInt(-noise, noise) + (p.isTrueGenius ? geniusBonus : 0));
}

// 一般選手のうち一部は、転生選手より上（Aランク）の能力を1つ持つ。いちばん高いバーの能力を引き上げる
function boostOneStat(stats, levels) {
    if (Math.random() >= CONFIG.overLegendRate) return stats;
    const best = levels.reduce((bi, lv, i) => lv > levels[bi] ? i : bi, 0);
    stats[best] = { ...stats[best], value: 'A', raw: Math.max(stats[best].raw, randInt(82, 90)) };
    return stats;
}

// 入学時に判明する能力を作る。raw は査定に使う数値、plain はランク色を付けない項目
function revealStats(p) {
    if (p.pos === '投手') {
        const [speedLv, controlLv, staminaLv, breakLv] = p.bars.map(b => b.lv);
        const speed = createSpeed(p, speedLv);
        const breaking = breakLv * 2 + randInt(0, 3) + (p.isTrueGenius ? 3 : 0);
        const range = CONFIG.legendStats.pitcher;
        const stats = [
            { label: '球速', value: `${speed}km/h`, plain: true, raw: (speed - 120) * 2.5 },
            createStat('コントロール', controlLv, p, range),
            createStat('スタミナ', staminaLv, p, range),
            { label: '総変化量', value: `${breaking}`, plain: true, raw: breaking * 6 }
        ];
        if (!p.isLegend) { // 球速・総変化量は除き、制球とスタミナだけを対象にする
            const boosted = boostOneStat([stats[1], stats[2]], [controlLv, staminaLv]);
            stats[1] = boosted[0];
            stats[2] = boosted[1];
        }
        return stats;
    }
    const [contact, power, run, defense] = p.bars.map(b => b.lv);
    const range = CONFIG.legendStats.fielder;
    const stats = [
        ['ミート', contact],
        ['パワー', power],
        ['走力', run],
        ['肩力', Math.round((power + defense) / 2)],
        ['守備力', defense],
        ['捕球', defense + (p.isBalanced ? 0 : randInt(-1, 1))] // バランス型はぶれない
    ].map(([label, lv]) => createStat(label, lv, p, range));
    return p.isLegend ? stats : boostOneStat(stats, [contact, power, run, Math.round((power + defense) / 2), defense, defense]);
}

// 入部した選手1人の査定点を計算する（能力の平均、天才・レジェンド・特殊能力の加点）
function calcPlayerScore(p) {
    const average = p.stats.reduce((sum, s) => sum + s.raw, 0) / p.stats.length;
    let score = Math.round(average * SCORE.statMultiplier);
    if (p.isTrueGenius) score += SCORE.genius;
    if (p.isLegend) score += SCORE.legend;
    p.tokuno.forEach(t => {
        if (t.type === 'gold') score += SCORE.goldTokuno;
        else if (SCORE.keyTokunoNames.includes(t.name)) score += SCORE.keyTokuno;
        else score += SCORE.normalTokuno;
    });
    return score;
}

// 合計点から総合評価（ランクとコメント）を返す
const evaluate = score => EVALUATIONS.find(e => score >= e.min);

// 入学式で誰がどの学校に入部するかを決める。1人の選手が入部するのは1校だけ。好感触の学校があればそちらが優先で、なければまずまず→反応薄いの順に判定する。各プレイヤーの対象は好感触の順に上位8名まで
function resolveJoins() {
    const offers = new Map(); // 選手ID → 声をかけたプレイヤーの一覧
    // 入部対象は、各プレイヤーの上位 maxRoster 名だけ（好感触の順）
    gameState.participants.forEach((pt, index) => rankRoster(pt).slice(0, CONFIG.maxRoster).forEach(entry => {
        const id = entry.player.id;
        if (!offers.has(id)) offers.set(id, []);
        offers.get(id).push({ index, ...entry, tie: Math.random() });
    }));
    const joined = gameState.participants.map(() => []);
    offers.forEach(list => {
        list.sort((a, b) => STATUS[b.status].priority - STATUS[a.status].priority || a.tie - b.tie);
        const winner = list.find(o => Math.random() < JOIN_RATE[o.status]);
        if (winner) joined[winner.index].push(winner.player);
    });
    return joined;
}

// 全員の入部結果を作る。入部者の能力を判明させ、点数を合計し、高い順に並べる（同点は同順位）。声をかけたが入部しなかった選手も記録する
function createResults() {
    const joinedLists = resolveJoins();
    const results = gameState.participants.map((pt, i) => {
        const joined = joinedLists[i];
        joined.forEach(p => p.stats = revealStats(p));
        const approached = [...[...pt.roster.values()].map(e => e.player), ...pt.lost];
        return {
            name: pt.name,
            joined,
            missed: [...new Set(approached)].filter(p => !joined.includes(p)),
            score: joined.reduce((sum, p) => sum + calcPlayerScore(p), 0)
        };
    }).sort((a, b) => b.score - a.score);
    // 同点は同順位
    results.forEach((r, i) => r.place = i && results[i - 1].score === r.score ? results[i - 1].place : i + 1);
    return results;
}

// スカウト終了の告知ダイアログ。「次へ進む」で結果画面へ移る
function announceCeremony() {
    updateStatusBar();
    showModal({
        title: 'スカウト終了',
        body: '<p class="turn-name">スカウト活動終了です！</p><p>入学式が始まります...</p>',
        buttons: [{ label: '次へ進む', primary: true, onClick: startCeremony }]
    });
}

// 結果を作って、入学式・結果発表画面を表示する
function startCeremony() {
    SoundFX.success();
    triggerFlash();
    gameState.results = createResults();
    gameState.resultTab = 0;
    switchScreen('screen-ceremony');
    renderCeremony();
}

// 結果画面で、見るプレイヤーを切り替える（対戦のとき）
function showResultTab(index) {
    SoundFX.click();
    gameState.resultTab = index;
    renderCeremony();
}

// 入部した選手1人分のカード（能力・特殊能力・性格）のHTMLを作る
const playerCard = p => `
    <article class="card${p.isTrueGenius || p.isLegend ? ' is-special' : ''}">
        <header>${posBadge(p.pos, true)}
            <div><h4>${p.name}</h4><small>${p.regionName}出身 / ${p.record}</small></div>
            <span class="personality">性格: ${p.personality}</span></header>
        <div class="stats">${p.stats.map(s => `<div><small>${s.label}</small><b class="${s.plain ? '' : 'rank-' + s.value}">${s.value}</b></div>`).join('')}</div>
        <footer>特能：${p.tokuno.length ? p.tokuno.map(t => `<span class="tokuno${t.type === 'gold' ? ' gold' : ''}">${t.name}</span>`).join('') : 'なし'}</footer>
    </article>`;

// 入学式・結果発表画面を描く。対戦なら順位表つき、ひとりなら総合評価のみ
function renderCeremony() {
    const results = gameState.results;
    const result = results[gameState.resultTab];
    const { rank, comment } = evaluate(result.score);

    $('ceremony-title').textContent = isVersus() ? '結果発表' : '入学式';
    $('ceremony-menu').classList.toggle('hidden', !isVersus());
    $('ceremony-body').classList.toggle('has-menu', isVersus());
    $('ranking').innerHTML = isVersus() ? results.map((r, i) => `
        <button type="button" class="rank-item${i === gameState.resultTab ? ' is-selected' : ''}" onclick="showResultTab(${i})">
            <b>${r.place}位</b><span>${escapeHtml(r.name)}<small>${r.score.toLocaleString()}pts・入部${r.joined.length}名</small></span>
        </button>`).join('') : '';

    $('result-detail').innerHTML = `
        <div class="score-box">
            <div class="score-rank rank-${rank[0]}">${rank}</div>
            <div><h3>${isVersus() ? `${escapeHtml(result.name)} さん（${result.place}位）` : '総合スカウト評価'}</h3>
                <p>査定スコア <b>${result.score.toLocaleString()}</b> pts ／ 入部 <b>${result.joined.length}</b>名</p><p>${comment}</p></div>
        </div>
        <h3 class="section-title">入部決定メンバー</h3>
        <div class="cards">${result.joined.map(playerCard).join('') || '<p class="card">スカウト経由での入部者は0名でした…</p>'}</div>
        ${result.missed.length ? `<h3 class="section-title">他校へ進学した選手</h3>
            <ul class="missed">${result.missed.map(p => `<li>${p.name}（${p.pos}・${p.regionName}）</li>`).join('')}</ul>` : ''}`;

    const winners = results.filter(r => r.place === 1).map(r => escapeHtml(r.name)).join('・');
    $('ceremony-info').innerHTML = isVersus()
        ? `<span class="name">優勝：${winners}</span><span class="desc">名前を選ぶと、そのプレイヤーの入部メンバーを確認できます。</span>`
        : `<span class="name">新入部員 ${result.joined.length}名が入部決定！</span>`;
}

// 共有用テキストを作る。level 0＝詳しい版、1＝短い版（Xの文字数に収まらないとき用）。末尾にゲームのURLを付ける
function buildShareText(level = 0) {
    const results = gameState.results;
    let body;
    if (isVersus()) {
        body = results.map(r => {
            const joined = level === 0 ? `（入部${r.joined.length}名）` : '';
            return `${r.place}位 ${r.name}：${r.score.toLocaleString()}pts${joined}`;
        }).join('\n');
    } else {
        const [r] = results;
        body = `総合スカウト評価：ランク【${evaluate(r.score).rank}】（${r.score.toLocaleString()}pts）\n入部決定：${r.joined.length}名`;
        if (level === 0) {
            const highlights = r.joined.slice(0, 3).map(p => `${p.name}(${p.pos})`).join('、') || 'なし';
            body += `\n注目新入生：${highlights}`;
        }
    }
    return `【栄冠スカウトシミュレーター2026】\n${body}\n#栄冠ナイン #栄冠スカウトシミュレーター\n${CONFIG.siteUrl}`;
}

// Xの文字数を数える（全角などは2、半角は1、URLは一律23。上限は280）
function countTweetLength(text) {
    const noUrl = text.replace(/https?:\/\/\S+/g, '');
    const urlCount = (text.match(/https?:\/\/\S+/g) || []).length;
    let n = urlCount * 23;
    for (const ch of noUrl) {
        const code = ch.codePointAt(0);
        n += (code <= 0x10FF || (code >= 0x2000 && code <= 0x200D) || (code >= 0x2010 && code <= 0x201F) || (code >= 0x2032 && code <= 0x2037)) ? 1 : 2;
    }
    return n;
}

// Xに投稿する文章を作る。長すぎるときは短い版にする
function buildTweetText() {
    const full = buildShareText(0);
    if (countTweetLength(full) <= CONFIG.tweetMaxLength) return full;
    return buildShareText(1);
}

// Xの投稿画面を新しいタブだけで開く（リンクのクリックとして開くので、元のタブは動かない）
function postToX() {
    SoundFX.click();
    if (!gameState.results.length) return;
    const link = document.createElement('a');
    link.href = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(buildTweetText());
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
}

// ==========================================================================
// 11. キーボード操作（行き先選択：↑↓で移動、Enterで決定）
// ==========================================================================
// 押しっぱなしのEnterで確認ダイアログが進まないようにする
document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.repeat) e.preventDefault();
}, true);

document.addEventListener('keydown', e => {
    if (!['ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) return;
    if ($('screen-regions').classList.contains('hidden') || isModalOpen()) return;
    // リスト以外のボタンにフォーカス中のEnterは、そのボタンの操作を優先
    const button = e.target.closest('button');
    if (e.key === 'Enter' && button && !button.classList.contains('dest-item')) return;
    e.preventDefault();
    if (e.key === 'Enter') return decideRegion();

    const visible = gameState.regions.filter(matchesFilter);
    if (!visible.length) return;
    const index = visible.findIndex(r => r.id === gameState.selectedRegionId);
    const step = e.key === 'ArrowDown' ? 1 : -1;
    button?.blur();
    moveCursor(visible[(index + step + visible.length) % visible.length].id);
});
