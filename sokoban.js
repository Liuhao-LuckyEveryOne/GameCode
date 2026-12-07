/* ======================================================================
 * 推箱子 (SOKOBAN) —— 像素街机厅游戏逻辑
 * 9×11 棋盘区（48px 格）· 42 个内置关卡（开工热身 → 极地终运，由易到难；
 *          第 37~42 关为"极寒冰仓"新机制包：'~'冰面=箱子推入后沿原方向滑行，
 *          '<' '>' '^' 'v'单向地板=须按箭头方向走入、逆行被挡；玩家不受冰面影响）
 * 核心机制：方向键/WASD 控制仓库管理员上下左右移动，走向箱子即把它往前推一格；
 *          箱子只能推不能拉，被推进墙角或两箱相抵即卡死，全部箱子推上目标点
 *          即通关；每次推动计 1 步（空手行走不计步）；撤销栈按"推箱前棋面"
 *          逐步回退；三档难度随时可切（棋面保留不重开，切档即时生效）：
 *          新手=无限提示+可撤销 / 进阶=每局 3 次提示 / 大师=禁提示禁撤销
 * 求解架构：推步最优 BFS 求解器运行于 Blob 内联 Web Worker（主线程零阻塞）——
 *          状态 = 箱子位置集合 + 玩家连通域最小格代表（同连通域姿态等价，
 *          剪掉可达姿态爆炸），辅以静态死格剪枝（推入即永不可达目标点的格子
 *          不入队，只加速不减最优性），超 HINT_SEARCH_LIMIT 状态数即放弃；
 *          开局后台求最优推数作评级基准，H 键提示逐步给出"推哪个箱子往哪个方向"；
 *          请求按 id 路由、局面编码 + 局代次双校验丢弃过期结果，同一初始局面
 *          解缓存复用 + 在途请求合并，Worker 不可用时永久降级为拒绝求解，不卡游戏
 * 演示回放：侧栏「演示最佳解」按钮随时可用——重开当前关并后台求 BFS 最优解，
 *          逐推演出全部推步（推箱前先 BFS 寻路走到推箱站位，全部箱子视作障碍），
 *          复用 tryMove 驱动，动画/音效/粒子全套演出照常；演示通关不落纪录/评级/
 *          成就/每日成绩，结算面板标注"最佳解复现"；演示中玩家输入被屏蔽，
 *          换关/重开可随时中断，演示中再点按钮或再按 P 亦可停止；P 键随时开关演示
 * 评级系统：通关按 推数/BFS最优推数 的比率评 S/A/B/C（RANK_TIERS：比率 ≤1.15 得 S、
 *          ≤1.4 得 A、≤1.8 得 B、其余 C），使用 H 提示会封顶等级
 *          （RANK_HINT_CAPS：1~2 次最高 A、3 次及以上最高 B）；最少推数与最佳评级
 *          按 难度+关卡序号 分键持久化，各难度纪录互不掺水
 * 每日一题：本地日期经 FNV-1a 哈希对关卡池取模，确定性选出当日关卡（同一天必同一题、
 *          跨日自动换题）；侧栏按钮「今」角标提示，今日未完成时进页自动选中当日关卡，
 *          当日通关即记入当日成绩（重复通关取更优推数），推数 ≤ 该关最优+2 额外点亮
 *          当日「完美线」✦ 标记（结算面板/开始遮罩/侧栏角标三处展示，只亮不灭）
 * 操作方式：方向键 / WASD 移动（支持按住连发）· 鼠标点击玩家相邻格 / 触屏滑动 ≥24px 单步移动 ·
 *          U 撤销 · Shift+U 重做 · [ ] 上一关/下一关 · R 重开 · H 提示 · P 演示最佳解 · 空格暂停
 * 进度镜像：收到 arcade:save 消息（父页返回游戏厅前下发）/ 页面卸载时保存本局快照
 *          （arcade_save_sokoban），刷新或关闭页面后自动校验并摆好局面续玩，
 *          通关 / 重开 / 换关清除快照
 * 死格预警：箱子被推入静态死格（开局按「反向拉箱 BFS」标记的永无法归位的格子）
 *          即箱体红光警示 + 飘字提醒，只提示失误不阻断操作，三档难度统一生效
 * 箱子皮肤：木箱 / 冰块 / 西瓜三套纯外观皮肤，侧栏切换并持久化，不影响任何判定
 * 全 S 挑战：侧栏实时统计当前难度全部关卡的 S 级收集进度，集齐全部 S 触发专属
 *          成就与金光演出，激励三档难度的完美主义玩法
 * 视觉特效：棋盘入场错峰浮现 / 推动·行走补间 + 箱子挤压回弹 / 推箱扬起尘土粒子 /
 *          目标点呼吸微光 / 箱子入点金色迸发 / 连推里程碑飘字 / 开局"开工"金字 /
 *          舞台浮尘粒子 / 撞墙画面轻震 / 步数数字跳动反馈 / 通关金纸屑 + FX 烟花 /
 *          通关延迟弹出结算面板
 * 音效体系：走路轻点 / 推箱木质摩擦滑音 / 箱子入点咔哒 / 撞墙闷响 / 撤销回溯音 /
 *          提示灵感音 / 关卡切换翻动音 / 连推里程碑递升音 / 逼近纪录心跳音 /
 *          通关琶音 + 新纪录接力琶音 + S 级评级专属揭晓音
 * 暂停体系：空格手动暂停 + 窗口失焦自动暂停；推箱子虽是回合制，但用时统计（elapsed）
 *          参与成就判定，两种暂停均冻结计时，保证切窗/挂机不虚增用时
 * 渲染架构：requestAnimationFrame 单循环驱动计时、动画与全部绘制
 *          （rAF 在后台标签页暂停，离开窗口时计时自然停止）
 * 依赖：audio.js 全局音效库 SFX / audio-sokoban.js 推箱子音效分册 /
 *          fx.js 公共特效库 FX（画布适配/粒子池/烟花/时长统计/键帽高亮）
 * ==================================================================== */

/* ===================== 棋盘与布局常量 ===================== */

/** 棋盘区列数（横向 9 格）：容纳最大 9 宽关卡并承担左右留白 */
const COLS = 9;
/** 棋盘区行数（纵向 11 格）：容纳最大 9 高关卡并承担上下留白 */
const ROWS = 11;
/** 单格边长（像素）：48 使棋盘区总高 528 + 信息条 53 与右侧说明栏自然高度上下大体对齐 */
const CELL = 48;
/** 棋盘区像素宽度 */
const BOARD_W = COLS * CELL;
/** 棋盘区像素高度 */
const BOARD_H = ROWS * CELL;
/** 棋盘距画布边缘的内边距（像素） */
const PAD = 12;
/** 棋盘下方信息条高度（像素）：12 + 528 + 53 + 12 = 605，与右侧说明栏自然高度上下大体对齐 */
const INFO_H = 53;
/** 无法移动时画面震动初始强度（秒） */
const SHAKE_TIME = 0.18;
/** 走路/推箱的单格补间动画时长（秒）：落格干脆利落，保持仓库调度的明快节奏 */
const MOVE_DUR = 0.09;
/** 箱子入点挤压回弹动画时长（秒） */
const SQUASH_DUR = 0.18;

/**
 * localStorage 存档键集中定义（单点维护）：键名与游戏厅大厅及历史存档约定一致，
 * 改名即弃档，勿随意变动；全部键名字面量仅在此处出现
 */
const KEYS = {
    layout: 'sokobanLevel', // 关卡选择，页面加载时恢复上一次选择
    daily: 'sokobanDaily', // 每日一题前缀：完整键 = daily + '_' + 当日日期，存当日完成推数
    save: 'arcade_save_sokoban', // 进度快照（与其它街机游戏同一契约）：保存关卡/难度/箱子与人的位置/推数/已用时
    difficulty: 'sokobanDifficulty', // 难度选择，页面加载时恢复上一次选择
    bestPrefix: 'sokobanBest_', // 最少推数纪录前缀：完整键 = bestPrefix + 难度id + '_' + 关卡序号(1~42)
    rankPrefix: 'sokobanRank_', // 最佳评级前缀：完整键 = rankPrefix + 难度id + '_' + 关卡序号(1~42)
    skin: 'sokobanSkin', // 箱子皮肤选择（wood 木箱 / ice 冰块 / melon 西瓜），纯外观不影响判定
    ach: 'arcade_ach_sokoban' // 成就存档键（跨局累计），与其它游戏的成就互不干扰
};
/** 关卡选择存档键（字面量统一收口于上方 KEYS） */
const LAYOUT_KEY = KEYS.layout;
/** 每日一题存档键前缀（字面量统一收口于上方 KEYS）：完整键 = 前缀 + '_' + 当日日期 */
const DAILY_KEY = KEYS.daily;
/** 进度快照存档键（字面量统一收口于上方 KEYS） */
const SAVE_KEY = KEYS.save;
/** 难度选择存档键（字面量统一收口于上方 KEYS） */
const DIFF_KEY = KEYS.difficulty;
/** 撤销栈长度上限：超限从队头丢弃最旧记录。推箱子撤销按"推箱前棋面"记一步，
 *  长局推数可达数百；单条记录极小，256 条已远超正常解题长度的有效回退需求，仅杜绝无界增长 */
const UNDO_STACK_MAX = 256;
/** 重做栈长度上限：与撤销栈共用同一封顶策略（超限从队头丢弃最旧记录） */
const REDO_STACK_MAX = UNDO_STACK_MAX;
/** 死格预警红光展示时长（秒）：推入死格后箱体红光渐灭的持续时间 */
const DEAD_GLOW_DUR = 3;
/** 死格预警飘字文案（单点定义，触发与测试共用） */
const DEAD_CELL_TEXT = '此箱已无法归位';
/** 僵局（无解）预警飘字文案（单点定义，触发与测试共用） */
const STUCK_TEXT = '已无解，按 R 重开';
/**
 * 箱子皮肤表：id 与存档值对应，name 用于侧栏按钮文案；外观差异只改绘制，
 * 不触碰任何判定逻辑（推箱/入点/评级与皮肤无关）
 */
const SKIN_DEFS = [
    { id: 'wood', name: '木箱' },
    { id: 'ice', name: '冰块' },
    { id: 'melon', name: '西瓜' }
];
/** 三套皮肤的箱体渐变与描边配色（drawBox 按当前皮肤取色） */
const SKIN_STYLES = {
    wood: { top: '#c99a58', bottom: '#8a5e30', edge: '#5c3d1c' },
    ice: { top: '#d8f3ff', bottom: '#7ec3ea', edge: '#3d7fa6' },
    melon: { top: '#9ade62', bottom: '#48963a', edge: '#2c6b22' }
};
/** 入点镀金态配色：三套皮肤统一镀金，保持「箱子就位」的视觉语义一致 */
const GOAL_STYLE = { top: '#eec36a', bottom: '#a8781f', edge: '#8a5f16' };

/**
 * 难度 id 列表（下标即难度序号，不设"无敌"档）：
 * easy=新手（可撤销，H 提示无限次）
 * normal=进阶（标准规则，可撤销，H 提示每局限 3 次）
 * hard=大师（无提示且禁用撤销与 H 提示）
 * 三档的通关条件与计步规则完全一致，差异仅在辅助手段
 */
const DIFF_IDS = ['easy', 'normal', 'hard'];

/** 进阶难度每局可用的 H 键提示次数 */
const NORMAL_HINT_QUOTA = 3;
/** H 键提示的高亮展示时长（秒），到时自动熄灭 */
const HINT_DUR = 2.6;
/** BFS 求解的状态数上限（防极端局面长时间占用 Worker，超限放弃求解） */
const HINT_SEARCH_LIMIT = 500000;
/** 求解缓存容量上限：同一初始局面的最优解缓存条数（超出不再新增，防内存无界增长） */
const SOLVE_CACHE_LIMIT = 64;
/** 每日完美线判定容差：当日通关推数 ≤ 该关 BFS 最优推数 + 此值 即点亮当日「完美线」标记 */
const DAILY_PERFECT_MARGIN = 2;

/** 通关评级阈值表：推数 / BFS 最优推数的比率逐档判定（先命中先得） */
const RANK_TIERS = [
    { rank: 'S', ratio: 1.15 }, // 近乎最优解
    { rank: 'A', ratio: 1.4 },
    { rank: 'B', ratio: 1.8 },
    { rank: 'C', ratio: Infinity }
];
/** 评级封顶规则：使用 H 提示会限制本次通关最高可获评级 */
const RANK_HINT_CAPS = [
    { maxHints: 0, cap: 'S' }, // 未用提示：不封顶
    { maxHints: 2, cap: 'A' }, // 用 1~2 次：最高 A
    { maxHints: Infinity, cap: 'B' } // 用 3 次及以上：最高 B
];
/** 评级优先级序（下标越小越优），用于封顶与最佳评级比较 */
const RANK_ORDER = ['S', 'A', 'B', 'C'];

/** 连击判定窗口（秒）：两次推箱间隔不超过该值才延续连推 */
const COMBO_WINDOW = 2.5;
/** 连推里程碑档位：连续推箱数恰好命中这些值时触发飘字与音效 */
const COMBO_STEPS = [3, 6, 9];
/** 演示回放的单步节拍（秒）：每拍执行一次走位或推箱，两步共用同一节奏 */
const DEMO_STEP_INTERVAL = 0.14;

/**
 * 内置关卡定义：rows 为文本地图行（'#'墙 / ' '地板 / '.'目标点 / '$'箱子 /
 * '*'箱子在目标点上 / '@'管理员 / '+'管理员在目标点上），由 buildGrid 解析后
 * 居中摆进 9×11 棋盘区；全部关卡均经 BFS 验证可解，optimal 为最优推数
 */
const LAYOUTS = [
    {
        id: 'warmup', name: '开工热身', desc: '两箱入门', optimal: 4,
        rows: [
            '#######',
            '#..   #',
            '# $$  #',
            '#  @  #',
            '#     #',
            '#######'
        ]
    },
    {
        id: 'alley', name: '货巷初探', desc: '窄巷推运', optimal: 6,
        rows: [
            '########',
            '#      #',
            '#  ..  #',
            '#      #',
            '# $$   #',
            '#  @   #',
            '#      #',
            '########'
        ]
    },
    {
        id: 'row', name: '直线排货', desc: '一字排开', optimal: 6,
        rows: [
            '#########',
            '#       #',
            '# ...   #',
            '#       #',
            '# $$$   #',
            '#  @    #',
            '#       #',
            '#########'
        ]
    },
    {
        id: 'triad', name: '三点分送', desc: '三向分发', optimal: 8,
        rows: [
            '#########',
            '#       #',
            '# . . . #',
            '#       #',
            '#  $$$  #',
            '#   @   #',
            '#       #',
            '#########'
        ]
    },
    {
        id: 'quartet', name: '四箱归位', desc: '四箱两组', optimal: 10,
        rows: [
            '#########',
            '#       #',
            '# ..    #',
            '#       #',
            '# $$$$  #',
            '#    @  #',
            '#  ..   #',
            '#########'
        ]
    },
    {
        id: 'fork', name: '岔路分拣', desc: '纵横调度', optimal: 10,
        rows: [
            '#########',
            '#  .    #',
            '#  .    #',
            '# $$$$  #',
            '#       #',
            '#    .. #',
            '#    @  #',
            '#########'
        ]
    },
    {
        id: 'pillar', name: '中柱绕行', desc: '绕柱推箱', optimal: 10,
        rows: [
            '########',
            '#      #',
            '# .##. #',
            '#      #',
            '# $  $ #',
            '# $$@  #',
            '# .  . #',
            '########'
        ]
    },
    {
        id: 'compact', name: '密仓挤装', desc: '高密度仓', optimal: 13,
        rows: [
            '########',
            '#  ... #',
            '#  . . #',
            '#  $$$ #',
            '# $  $ #',
            '#   @  #',
            '########'
        ]
    },
    {
        id: 'atrium', name: '中庭调度', desc: '中枢绕行', optimal: 7,
        rows: [
            '#########',
            '# .   . #',
            '#   #   #',
            '# $...$ #',
            '#  $$$  #',
            '#       #',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'awning', name: '雨棚下方', desc: '棚下作业', optimal: 11,
        rows: [
            '########',
            '#      #',
            '# ###  #',
            '# ..   #',
            '# $$$$ #',
            '# $    #',
            '# ...  #',
            '#  @   #',
            '########'
        ]
    },
    {
        id: 'crosspit', name: '十字货坑', desc: '十字坑位', optimal: 10,
        rows: [
            '########',
            '# .  . #',
            '#  ##  #',
            '# $..$ #',
            '#  $$$ #',
            '# .  @ #',
            '########'
        ]
    },
    {
        id: 'grandhall', name: '大厅总装', desc: '压轴大厅', optimal: 20,
        rows: [
            '#########',
            '# . . . #',
            '#  $$$  #',
            '###   ###',
            '#  $$$  #',
            '# . . . #',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'turning', name: '转角入位', desc: '绕角归仓', optimal: 6,
        rows: [
            '########',
            '#  ..  #',
            '#      #',
            '# $  $ #',
            '#  ##  #',
            '#      #',
            '#  @   #',
            '########'
        ]
    },
    {
        id: 'corridor', name: '长廊三送', desc: '廊道连推', optimal: 6,
        rows: [
            '#########',
            '#   #   #',
            '# . # . #',
            '# $ # $ #',
            '#   #   #',
            '# $   . #',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'dock', name: '内仓吊装', desc: '深仓作业', optimal: 8,
        rows: [
            '########',
            '#      #',
            '# #### #',
            '# #..# #',
            '# #  # #',
            '# #  # #',
            '# $  $ #',
            '#  @   #',
            '########'
        ]
    },
    {
        id: 'triwall', name: '三墙中转', desc: '隔墙转运', optimal: 8,
        rows: [
            '########',
            '#  .   #',
            '# ###  #',
            '#  $   #',
            '# $.$  #',
            '# .    #',
            '#  @   #',
            '########'
        ]
    },
    {
        id: 'twinlane', name: '双巷对穿', desc: '双巷并行', optimal: 8,
        rows: [
            '#########',
            '#.  #  .#',
            '# $ # $ #',
            '#   #   #',
            '# $   $ #',
            '#.  #  .#',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'deepstore', name: '深仓入库', desc: '纵深堆栈', optimal: 9,
        rows: [
            '#########',
            '# . . . #',
            '#       #',
            '# $$$$  #',
            '# .     #',
            '#  @    #',
            '#########'
        ]
    },
    {
        id: 'zigzag', name: '人字货线', desc: '人字折线', optimal: 11,
        rows: [
            '#########',
            '#. .#  .#',
            '#       #',
            '#  $$$  #',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'windmill', name: '风车房', desc: '绕臂调度', optimal: 11,
        rows: [
            '#########',
            '#   .   #',
            '# . # . #',
            '#  $$$  #',
            '# $ #   #',
            '# . #   #',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'grouping', name: '编组站', desc: '分组编队', optimal: 11,
        rows: [
            '#########',
            '# . . . #',
            '#  ###  #',
            '# $ $ $ #',
            '#   @   #',
            '# $     #',
            '# .     #',
            '#########'
        ]
    },
    {
        id: 'stagger', name: '错层装货', desc: '错层码放', optimal: 12,
        rows: [
            '#########',
            '#   .   #',
            '# .$.$  #',
            '#  ###  #',
            '#  $ $  #',
            '#   .   #',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'arena', name: '中央仓台', desc: '中枢环岛', optimal: 12,
        rows: [
            '#########',
            '# .   . #',
            '#  $$$  #',
            '#   #   #',
            '#  $.$  #',
            '# . @ . #',
            '#########'
        ]
    },
    {
        id: 'warehouse', name: '三层货栈', desc: '三层压轴', optimal: 19,
        rows: [
            '#########',
            '# . .   #',
            '#  $$   #',
            '###   ###',
            '#  $$$  #',
            '###   ###',
            '# . . . #',
            '#   @   #',
            '#########'
        ]
    },
    /* —— 深夜加班关卡包（第 25~36 关）：夜色仓储主题，最优推数 12~27 递增，
     *    全部经 BFS 求解器验证可解且 optimal 与求解结果一致 —— */
    {
        id: 'nightin', name: '夜班打卡', desc: '夜班首单', optimal: 12,
        rows: [
            '#########',
            '# .   . #',
            '#  ###  #',
            '#   $   #',
            '# $ # $ #',
            '#   $   #',
            '# .   . #',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'lasttruck', name: '末班装车', desc: '夹层回运', optimal: 13,
        rows: [
            '#########',
            '# . . . #',
            '#  $$$  #',
            '###   ###',
            '#  $ $  #',
            '#  . .  #',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'stocktake', name: '深夜盘点', desc: '边角入账', optimal: 14,
        rows: [
            '#########',
            '#.     .#',
            '#   .   #',
            '#  $$$  #',
            '#   @   #',
            '#  $    #',
            '#      .#',
            '#########'
        ]
    },
    {
        id: 'lightsout', name: '熄灯点货', desc: '中柱隔挡', optimal: 15,
        rows: [
            '#########',
            '#.    . #',
            '#   #   #',
            '#  $$$  #',
            '#   @   #',
            '#  $    #',
            '#.    . #',
            '#########'
        ]
    },
    {
        id: 'nightpatrol', name: '夜巡调度', desc: '五箱长横', optimal: 17,
        rows: [
            '#########',
            '# . .   #',
            '#   #   #',
            '# $$$$$ #',
            '#   #   #',
            '#       #',
            '# . . . #',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'moonload', name: '月光装卸', desc: '环廊对运', optimal: 18,
        rows: [
            '#########',
            '#.     .#',
            '#  ###  #',
            '#   $   #',
            '# $ # $ #',
            '#   $   #',
            '#  ###  #',
            '#. @   .#',
            '#########'
        ]
    },
    {
        id: 'napwake', name: '打盹醒神', desc: '下舱分拣', optimal: 20,
        rows: [
            '#########',
            '# . .   #',
            '#  $$   #',
            '###   ###',
            '#  $$$  #',
            '#   #   #',
            '#.  . . #',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'strongtea', name: '浓茶续命', desc: '下舱三连', optimal: 21,
        rows: [
            '#########',
            '# . .   #',
            '#  $$   #',
            '###   ###',
            '#  $$$  #',
            '#   #   #',
            '# . . . #',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'quietdock', name: '静默码头', desc: '宽舱六箱', optimal: 22,
        rows: [
            '#########',
            '# . . . #',
            '#  $$$  #',
            '###   ###',
            '#  $$$  #',
            '#.  .  .#',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'dawnclear', name: '破晓清仓', desc: '错位六箱', optimal: 24,
        rows: [
            '#########',
            '# . . . #',
            '#  $$$  #',
            '###   ###',
            '# $ $$  #',
            '#   #   #',
            '# . . . #',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'nightaudit', name: '夜账核对', desc: '窄口对送', optimal: 26,
        rows: [
            '#########',
            '# . . . #',
            '#  $$$  #',
            '###   ###',
            '#  $$$  #',
            '#   #   #',
            '# . ..  #',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'overnight', name: '通宵压轴', desc: '夜航终站', optimal: 27,
        rows: [
            '#########',
            '# . . . #',
            '#  $$$  #',
            '###   ###',
            '#  $$$  #',
            '#   #   #',
            '# .  . .#',
            '#   @   #',
            '#########'
        ]
    },
    /* ---- 第 37~42 关 · 极寒冰仓包：新机制关卡（'~' 冰面=箱子推入后沿原方向滑行，
     *      撞墙/撞箱/出冰面/被单向地板拦下即停；'<' '>' '^' 'v'=单向地板，
     *      玩家与箱子须按箭头方向走入、逆行被挡；玩家行走不受冰面影响；
     *      含新机制的关卡跳过静态死格预警与求解剪枝，求解器按同规则建模） ---- */
    {
        id: 'frostlane', name: '冰道初送', desc: '冰面滑行', optimal: 3,
        rows: [
            '########',
            '#      #',
            '# @ $~~#',
            '#      #',
            '#     .#',
            '########'
        ]
    },
    {
        id: 'gategate', name: '单向门禁', desc: '顺箭而行', optimal: 2,
        rows: [
            '#########',
            '#       #',
            '# @$>>  #',
            '#   .   #',
            '#       #',
            '#########'
        ]
    },
    {
        id: 'coldchute', name: '寒槽落货', desc: '顺槽下行', optimal: 8,
        rows: [
            '#########',
            '#       #',
            '# $ $ $ #',
            '#  vvv  #',
            '#  ...  #',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'glacialhaul', name: '冰川转运', desc: '冰道接力', optimal: 6,
        rows: [
            '#########',
            '#       #',
            '# @$~~> #',
            '#      .#',
            '# $ >.  #',
            '#       #',
            '#########'
        ]
    },
    {
        id: 'iciclepass', name: '冰棱走廊', desc: '箭向分流', optimal: 8,
        rows: [
            '#########',
            '#       #',
            '# $ $ $ #',
            '#  >v<  #',
            '#  ...  #',
            '#   @   #',
            '#########'
        ]
    },
    {
        id: 'polarfinal', name: '极地终运', desc: '寒窖总决战', optimal: 9,
        rows: [
            '#########',
            '#  ...  #',
            '#  v^v  #',
            '# $ ~ $ #',
            '#       #',
            '#   $   #',
            '#   @   #',
            '#########'
        ]
    }
];

/* ===================== 游戏状态 ===================== */

/** 当前关卡序号（localStorage 持久化，页面加载时恢复） */
let layoutIndex = 0;
/** 本局归属的每日一题日期串：开局（装载关卡）时缓存，通关判定与落盘以开局时刻为准（跨零点不误记新一天） */
let dailySessionKey = '';
/** 本局归属的每日一题关卡序号（由 dailySessionKey 哈希派生，与通关判定比对用） */
let dailySessionIndex = -1;
/** 当前难度序号（localStorage 持久化，页面加载时恢复；默认进阶，下标 1） */
let diffIndex = 1;
/** 当前关卡的文本地图宽度（列数，含边墙），用于居中摆放与越界判定 */
let levelW = 0;
/** 当前关卡的文本地图高度（行数，含边墙），用于居中摆放与越界判定 */
let levelH = 0;
/** 关卡在棋盘区内的水平居中偏移（格）：offsetX = floor((COLS - 关卡宽) / 2) */
let levelOffsetX = 0;
/** 关卡在棋盘区内的垂直居中偏移（格）：offsetY = floor((ROWS - 关卡高) / 2) */
let levelOffsetY = 0;
/** 墙体格集合（键为 'x,y'，已含居中偏移的棋盘区坐标）：越界外圈一律视作墙 */
let wallSet = new Set();
/** 冰面格集合（键为 'x,y'，已含居中偏移）：箱子被推入后沿原方向继续滑行，玩家行走不受影响 */
let tileIce = new Set();
/** 单向地板表（键为 'x,y' → 允许的移动方向 [dx, dy]，已含居中偏移）：玩家/箱子须按箭头方向才能走入 */
let tileArrow = new Map();
/** 目标点数组 [{ x, y }, ...]：全部箱子入点即通关 */
let goals = [];
/** 箱子数组（含运行时字段 anim / squash / enter），推进目标点时触发入点演出 */
let boxes = [];
/** 管理员（玩家）状态 { x, y, faceX, faceY, anim, squash, enter }：face 记录最后移动朝向供绘制 */
let player = null;
/** 本局剩余提示次数（新手=Infinity / 进阶=NORMAL_HINT_QUOTA / 大师=0），随难度即时切换 */
let hintLeft = 0;
/** 缓存的最优解推步序列（棋面变动即失效）：["bx,by,dx,dy", ...] 推步字符串数组 */
let hintPath = null;
/** BFS 求解是否在途（H 键提示请求已发出、回调未归）：在途重复按键静默等待 */
let hintPending = false;
/** 当前展示的 H 键提示：{ box, dx, dy, t }（box 为目标箱引用，t 为已展示秒数），null 表示无提示 */
let hint = null;
/** 本关卡 BFS 最优推数（loadLayout 时求解缓存，0 表示求解失败），通关评级基准 */
let optimalPushes = 0;
/** 本局已使用的 H 提示次数（评级封顶依据，刷新展示不计数） */
let hintsUsed = 0;
/** 本次通关评级（win 时计算，结算面板展示），空表示尚未通关 */
let currentRank = '';
/** 当前难度+关卡的历史最佳评级（localStorage 持久化，空表示尚无纪录） */
let bestRank = '';
/** 本次通关新解锁的成就 id 列表（win 时检查，结算面板展示用；空数组表示无新成就） */
let freshAchievements = [];
/** 已推动的步数（每次把箱子推一格计 1 步，空手行走不计） */
let pushes = 0;
/** 本局是否使用过撤销（sb_no_undo 成就判定：全程不撤销通关） */
let undoUsed = false;
/** 本局累计用时（秒），仅 playing 状态在 rAF 中累加 */
let elapsed = 0;
/** 上次写入时间显示的整秒数（避免每帧重复改 DOM 文本） */
let lastShownSec = -1;
/** 游戏阶段：ready=开始遮罩中 / playing=进行中 / won=已通关 */
let state = 'ready';
/**
 * 暂停标记（空格手动暂停与窗口失焦自动暂停共用）：
 * 推箱子虽是回合制，但有用时统计（elapsed）且参与成就判定，
 * 暂停期间必须冻结计时，否则切窗/挂机会虚增用时
 */
let isPaused = false;
/** 撤销栈：每次实际推箱前压入 { boxes, player } 棋面快照（pop 即回退一次推箱并扣减推数） */
const undoStack = [];
/** 重做栈：撤销时压入撤销前棋面快照（Shift+U 逐条恢复），任何新的推箱/走步/换局即清空 */
const redoStack = [];
/** 当前关卡静态死格集合（键 'x,y' 棋盘区坐标）：箱子推入即永无法到达任何目标点 */
let deadCellSet = new Set();
/** 当前箱子皮肤 id（wood/ice/melon）：侧栏切换并持久化，纯外观不影响判定 */
let skinId = SKIN_DEFS[0].id;
/** 当前难度+关卡的最少推数纪录（0 表示尚无纪录，显示为 —） */
let bestPushes = 0;
/** 本局是否刷新了最少推数纪录（结算面板据此显示"新纪录"提示） */
let isNewRecord = false;
/** 画面震动剩余时间（秒），推不动时触发 */
let shake = 0;
/** 胜利结算面板延迟显示的倒计时（秒），给纸屑演出留时间 */
let winRevealTimer = 0;
/** 上次写入推数显示的数值（比对变化后触发数字跳动反馈） */
let lastPushesShown = 0;
/** 上次写入提示次数显示的字符串（比对变化后才写 DOM，避免每帧重复改文本） */
let lastHintShown = '';
/** 上次写入最佳评级显示的字符串（比对变化后才写 DOM） */
let lastRankShown = '';

/* ===================== 特效状态 ===================== */

/** 移动补间动画由实体（箱子/管理员）的 anim 字段承载：{ fx, fy, t }（起点格坐标 + 进度秒） */
/** 通关金纸屑数组 { x, y, vx, vy, rot, vr, w, h, color, sway } */
const confetti = [];
/** 纸屑下落重力加速度（像素/秒²），落速缓慢营造飘落感 */
const CONFETTI_GRAVITY = 60;
/** 纸屑最大下落速度（像素/秒），封顶防止加速过猛 */
const CONFETTI_MAX_SPEED = 130;
/** 通关纸屑总数量 */
const CONFETTI_COUNT = 90;
/** 通关纸屑配色池（金红为主，点缀街机四色） */
const CONFETTI_COLORS = ['#ffd23e', '#ff5540', '#39ff6a', '#35e0ff', '#ff3ea5', '#eef1ff'];
/** 入场动画单枚时长（秒）：实体从缩放 0.55 → 1 的浮现过渡 */
const ENTER_DUR = 0.24;
/** 入场错峰间隔（秒）：按实体序号依次延迟登场 */
const ENTER_STAGGER = 0.03;
/** 尘土粒子单粒基准寿命（秒），实际寿命在此基础上下随机浮动 */
const DUST_LIFE = 0.42;
/** 每次推箱迸出的尘土粒子数量 */
const DUST_COUNT = 7;
/** 尘土粒子重力加速度（像素/秒²），微微上抛后坠回消散 */
const DUST_GRAVITY = 260;
/** 尘土粒子对象池：{ x, y, vx, vy, r, life }（像素坐标 + 速度 + 半径 + 剩余寿命），满员自动征用最旧粒子 */
const dustPool = new FX.Pool(96, () => ({ x: 0, y: 0, vx: 0, vy: 0, r: 2, life: 0 }));
/** 当前连击（连推）计数（窗口内连续推箱 +1，超窗或撤销清零） */
let comboCount = 0;
/** 连击窗口倒计时（秒），归零即连推断链 */
let comboTimer = 0;
/** 飘字队列：{ text, x, y, t, dur, color }（连推里程碑等提示文字上浮渐隐） */
const floaters = [];
/** 开工字幕时长（秒）：开局"开 工"金字的弹性缩放展示 */
const GO_DUR = 1.0;
/** 开工字幕状态：{ t }（进度秒），null 表示未在展示 */
let goText = null;
/** 舞台浮尘粒子数量：厅内空气微尘的规模（轻量，不影响性能） */
const AMBIENT_DUST_COUNT = 12;
/** 舞台浮尘粒子队列：{ x, y, r, spd, phase }（上浮 + 正弦横摆 + 顶部回绕） */
const ambientDust = [];
/** 浮尘初始化标记：首帧惰性生成，避免脚本加载期访问画布尺寸 */
let ambientDustReady = false;
/** 逼近纪录紧张音触发标志：每区间只响一次，回退到安全推数后重置 */
let tenseFired = false;
/** 演示回放进行中标志：true 时玩家输入被屏蔽、通关不落任何成绩 */
let demoActive = false;
/** 演示回放待执行步队列：tryMove 方向数组 [{ dx, dy }...]（推箱前已展开全部走位步），null 表示求解中 */
let demoQueue = null;
/** 演示回放倒计时（秒）：归零执行下一步并重置为 DEMO_STEP_INTERVAL */
let demoTimer = 0;
/** 本次通关是否为演示复现：结算面板按此标注"最佳解复现"且不落任何成绩 */
let demoWin = false;
/* ===================== DOM 引用 ===================== */

/** 游戏画布 */
const canvas = document.getElementById('game');
/** 2D 绘图上下文（setupCanvas 内部会重设 transform 为 dpr 缩放基准，绘制一律使用逻辑坐标） */
const ctx = canvas.getContext('2d');
/** 画布逻辑宽度（CSS 像素）：DPR 适配后所有布局/边界计算一律以此为准 */
let viewW = BOARD_W + 2 * PAD;
/** 画布逻辑高度（CSS 像素）：DPR 适配后所有布局/边界计算一律以此为准 */
let viewH = BOARD_H + 2 * PAD + INFO_H;

/**
 * 应用 DPR 适配：调用共享库 FX.setupCanvas 将画布物理分辨率按 devicePixelRatio
 * 放大（上限 2），并把绘制坐标系锁定为 CSS 逻辑尺寸；进入页面与窗口尺寸变化时调用
 */
function applyDprFit() {
    const v = FX.setupCanvas(canvas, 2);
    viewW = v.w;
    viewH = v.h;
}
applyDprFit();
// 窗口尺寸/全屏切换导致画布 clientWidth 变化时重放 DPR 适配，保持高清渲染
window.addEventListener('resize', applyDprFit);
/** 推数显示元素 */
const moveElement = document.getElementById('moveVal');
/** 用时显示元素 */
const timeElement = document.getElementById('timeVal');
/** 最少推数纪录显示元素 */
const bestElement = document.getElementById('bestVal');
/** 侧栏撤销按钮（大师难度下置灰禁用） */
const undoBtnElement = document.getElementById('undoBtn');
/** 侧栏提示次数显示元素 */
const hintElement = document.getElementById('hintVal');
/** 侧栏最佳评级显示元素 */
const rankElement = document.getElementById('rankVal');
/** 结算面板评级徽章元素 */
const winRankElement = document.getElementById('winRank');
/** 结算面板评级说明元素（推数/最优/提示次数） */
const winRankDescElement = document.getElementById('winRankDesc');
/** 开始遮罩 */
const startScreenElement = document.getElementById('startScreen');
/** 通关结算遮罩 */
const winScreenElement = document.getElementById('winScreen');
/** 暂停遮罩（与开始/胜利遮罩同款面板形态，空格手动暂停与失焦自动暂停共用） */
const pauseScreenElement = document.getElementById('pauseScreen');
/** 结算面板推数元素 */
const finalMovesElement = document.getElementById('finalMoves');
/** 结算面板用时元素 */
const finalTimeElement = document.getElementById('finalTime');
const winWasteElement = document.getElementById('winWaste'); // 结算面板"浪费推数"行（推数−BFS最优的差值，求解降级时隐藏）
/** "新纪录"提示元素 */
const newRecordElement = document.getElementById('newRecord');
/** 开始遮罩每日一题信息行元素（今日题目名 + 完成状态） */
const dailyLineElement = document.getElementById('dailyLine');
/** 结算面板"今日一题完成"标记元素 */
const dailyDoneElement = document.getElementById('dailyDone');
/** 结算面板"成就解锁"提示行元素（本次通关有新成就时绿色展示成就名） */
const achUnlockedElement = document.getElementById('achUnlocked');
/** 侧栏关卡选择容器（42 枚关卡按钮共用一个处理函数，事件委托到容器统一分发） */
const layoutSelectElement = document.getElementById('layoutSelect');
/** 开始遮罩"开始游戏"按钮 */
const startBtnElement = document.getElementById('startBtn');
/** 通关遮罩"再来一局"按钮 */
const againBtnElement = document.getElementById('againBtn');
const nextBtnElement = document.getElementById('nextBtn'); // 结算面板"下一关"按钮（末关通关后禁用）
/** 侧栏"重开"按钮 */
const restartBtnElement = document.getElementById('restartBtn');
/** 侧栏"演示最佳解"按钮：随时可点，演示中再点即中断 */
const demoBtnElement = document.getElementById('demoBtn');
const skinSelectElement = document.getElementById('skinSelect'); // 箱子皮肤按钮容器（wood/ice/melon 三枚）
const allSLineElement = document.getElementById('allSLine'); // 全 S 挑战进度行（当前难度 S 级收集进度）
/* ===================== 核心逻辑 ===================== */

/**
 * 解析文本地图为网格数据：'#'墙 / ' '地板 / '.'目标 / '$'箱 / '*'箱在目标 / '@'人 / '+'人在目标，
 * 另支持特殊地板：'~'冰面（箱子推入后沿原方向滑行，玩家行走不受影响）/
 * '<' '>' '^' 'v'单向地板（玩家与箱子须按箭头方向走入，逆行被挡；特殊地板与目标点互斥）。
 * 行宽不齐时短行右侧按空地补齐；返回的坐标均为关卡自身坐标系（装载时再统一加居中偏移）
 * @param {string[]} rows 文本地图行数组
 * @returns {{w: number, h: number, walls: Set<string>, goals: object[], boxes: object[], player: object, ice: object[], arrows: object[]}}
 *          宽高 / 墙体键集（'x,y'）/ 目标点 / 箱子 / 管理员初始格 / 冰面格 / 单向地板格（含方向向量）
 */
function buildGrid(rows) {
    let w = 0;
    for (const r of rows) if (r.length > w) w = r.length;
    const h = rows.length;
    const walls = new Set();
    const goalList = [];
    const boxList = [];
    const iceList = []; // 冰面格：箱子推入后沿原方向滑行（'~'）
    const arrowList = []; // 单向地板格：仅箭头方向可走入（'<>' '^' 'v'）
    let pl = null;
    for (let y = 0; y < h; y++) {
        const line = rows[y];
        for (let x = 0; x < w; x++) {
            const c = x < line.length ? line[x] : ' '; // 短行右侧按空地补齐
            if (c === '#') walls.add(x + ',' + y);
            else if (c === '.' || c === '*' || c === '+') goalList.push({ x, y }); // 三种字符都含目标点
            if (c === '$' || c === '*') boxList.push({ x, y }); // 两种字符都含箱子
            if (c === '@' || c === '+') pl = { x, y }; // 两种字符都含管理员
            // 特殊地板（非复合字符，与目标点互斥——带新机制的关卡不叠加 '.'）：
            if (c === '~') iceList.push({ x, y }); // 冰面
            else if (c === '<') arrowList.push({ x, y, dx: -1, dy: 0 }); // 仅可向左走入
            else if (c === '>') arrowList.push({ x, y, dx: 1, dy: 0 }); // 仅可向右走入
            else if (c === '^') arrowList.push({ x, y, dx: 0, dy: -1 }); // 仅可向上走入
            else if (c === 'v') arrowList.push({ x, y, dx: 0, dy: 1 }); // 仅可向下走入
        }
    }
    if (!pl) pl = { x: 0, y: 0 }; // 地图缺管理员时兜底左上角（内置关卡不会发生）
    return { w, h, walls, goals: goalList, boxes: boxList, player: pl, ice: iceList, arrows: arrowList };
}

/**
 * 判定能否把箱子沿方向推一格（纯规则函数，不触碰对局状态）：
 * 箱子去向格（box+方向）与推箱人站位格（box-方向）都必须既非墙也无其它箱子；
 * 不做棋盘越界检查——所有关卡由完整边墙包络，越界外圈在语义上等同墙
 * @param {object} box 待推的箱子 { x, y }
 * @param {number} dx 推动方向水平分量
 * @param {number} dy 推动方向垂直分量
 * @param {{walls: Set<string>, boxes: object[]}} [grid] 自定义网格（缺省用当前对局墙集与箱子数组，供求解器/测试复用）
 * @returns {boolean} 是否可推
 */
function canPush(box, dx, dy, grid) {
    const walls = grid ? grid.walls : wallSet;
    const boxList = grid ? grid.boxes : boxes;
    const tx = box.x + dx, ty = box.y + dy; // 箱子去向格
    if (walls.has(tx + ',' + ty)) return false;
    // 去向格是单向地板时箱子同样须按箭头方向被推入（与走入同规则）
    if (grid) {
        if (!gridEnterOk(grid, tx, ty, dx, dy)) return false;
    } else if (!enterAllowed(tx, ty, dx, dy)) {
        return false;
    }
    for (const b of boxList) {
        if (b !== box && b.x === tx && b.y === ty) return false;
    }
    const px = box.x - dx, py = box.y - dy; // 推箱人站位格
    if (walls.has(px + ',' + py)) return false;
    for (const b of boxList) {
        if (b !== box && b.x === px && b.y === py) return false;
    }
    return true;
}

/**
 * 判定走入指定格是否合法（单向地板约束）：普通地板/目标点/冰面恒可入，
 * 单向地板格仅当移动方向与箭头方向一致才可入（玩家走入与箱子被推入同规则）
 * @param {number} x 格坐标 x
 * @param {number} y 格坐标 y
 * @param {number} dx 移动方向 x 分量（-1/0/1）
 * @param {number} dy 移动方向 y 分量（-1/0/1）
 * @returns {boolean} 是否允许以该方向走入该格
 */
function enterAllowed(x, y, dx, dy) {
    const arr = tileArrow.get(x + ',' + y);
    if (!arr) return true; // 非单向地板：恒可入
    return arr[0] === dx && arr[1] === dy;
}

/**
 * enterAllowed 的 grid 形态（求解编码与关卡校验路径用）：在离线 grid 数据上做同一判定
 * @param {object} grid buildGrid 返回的关卡数据
 * @param {number} x 格坐标 x
 * @param {number} y 格坐标 y
 * @param {number} dx 移动方向 x 分量
 * @param {number} dy 移动方向 y 分量
 * @returns {boolean} 是否允许以该方向走入该格
 */
function gridEnterOk(grid, x, y, dx, dy) {
    for (const a of grid.arrows || []) { // 自造网格（求解器/测试）可缺 arrows 字段，视作无单向地板
        if (a.x === x && a.y === y) return a.dx === dx && a.dy === dy;
    }
    return true;
}

/**
 * 本关是否含新机制格（冰面/单向地板）：真时跳过静态死格剪枝——
 * 箱子落冰面会继续滑行、单向地板反向拉箱不成立，经典"反推可达"剪枝模型失真，
 * 直接放行全部地板格（剪枝只加速不减最优性，跳过即安全）
 * @returns {boolean} 当前关卡是否含冰面或单向地板
 */
function hasSpecialTiles() {
    return tileIce.size > 0 || tileArrow.size > 0;
}

/**
 * 箱子落冰面后的滑行模拟：从落格起沿推动方向逐格前进——
 * 下一格是墙/箱 → 停在当前格；下一格是冰面 → 继续滑；
 * 下一格是单向地板 → 箭头匹配才进入并停（不匹配停在当前冰格）；
 * 下一格是普通地板/目标点 → 进入并停。玩家行走不受冰面影响。
 * @param {number} sx 落格 x（首块冰面格）
 * @param {number} sy 落格 y
 * @param {number} dx 滑行方向 x 分量
 * @param {number} dy 滑行方向 y 分量
 * @returns {{x: number, y: number}} 最终停驻格
 */
function simulateSlide(sx, sy, dx, dy) {
    let cx = sx;
    let cy = sy;
    while (tileIce.has(cx + ',' + cy)) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (wallSet.has(nx + ',' + ny) || boxAt(nx, ny)) break; // 前方墙/箱：停在当前冰格
        if (!enterAllowed(nx, ny, dx, dy)) break; // 前方单向地板方向不匹配：停在当前冰格
        cx = nx;
        cy = ny;
        if (!tileIce.has(cx + ',' + cy)) break; // 滑入非冰地板/目标/单向格：进入并停
    }
    return { x: cx, y: cy };
}

/**
 * 查找指定格上的箱子
 * @param {number} x 格坐标 x
 * @param {number} y 格坐标 y
 * @returns {object|null} 命中的箱子；无箱子返回 null
 */
function boxAt(x, y) {
    for (const b of boxes) {
        if (b.x === x && b.y === y) return b;
    }
    return null;
}

/**
 * 判定指定格是否为目标点
 * @param {number} x 格坐标 x
 * @param {number} y 格坐标 y
 * @returns {boolean} 是否目标点
 */
function isGoal(x, y) {
    for (const g of goals) {
        if (g.x === x && g.y === y) return true;
    }
    return false;
}

/**
 * 为实体（箱子/管理员）启动一次补间动画：记录位移前的格坐标作为插值起点
 * @param {object} e 即将发生逻辑位移的实体
 */
function startAnim(e) {
    e.anim = { fx: e.x, fy: e.y, t: 0 };
}

/**
 * 管理员走一格（方向键/WASD 路径）：目标是墙则撞墙反馈；目标是箱子则按推箱规则
 * 尝试推动（计步 + 撤销快照 + 演出 + 通关检查）；空地则普通行走（不计步）。
 * 支持按住连发——本函数无输入节流，连发节奏由键盘重复事件驱动
 * @param {number} dx 移动方向水平分量
 * @param {number} dy 移动方向垂直分量
 * @returns {boolean} 是否产生了实际位移
 */
function tryMove(dx, dy) {
    if (state !== 'playing' || isPaused) return false; // 非进行中/暂停冻结走子
    player.faceX = dx; // 记录朝向供绘制眼睛与帽檐
    player.faceY = dy;
    const nx = player.x + dx;
    const ny = player.y + dy;
    if (wallSet.has(nx + ',' + ny)) {
        SFX.sbBlock(); // 撞墙：闷响 + 轻震
        shake = SHAKE_TIME;
        return false;
    }
    if (!enterAllowed(nx, ny, dx, dy)) {
        SFX.sbBlock(); // 单向地板方向不匹配：视作阻挡（闷响 + 轻震）
        shake = SHAKE_TIME;
        return false;
    }
    const box = boxAt(nx, ny);
    if (box) {
        if (!canPush(box, dx, dy)) {
            SFX.sbBlock(); // 箱子抵死：同样闷响 + 轻震
            shake = SHAKE_TIME;
            return false;
        }
        pushUndo(); // 推箱前棋面入撤销栈
        redoStack.length = 0; // 新推箱使重做分支失效：清空重做栈
        startAnim(player);
        startAnim(box);
        box.squash = 1; // 入点挤压回弹动画启动
        const wasDead = box.deadGlow > 0; // 推前是否已陷死格（已在死格内滑动不重复飘字）
        player.x = nx;
        player.y = ny;
        // 箱子推入冰面则沿原方向继续滑行至最终停驻格（普通地板/单向格直接入格停驻）；
        // 补间动画按起点→终格线性插值，多格滑行与单格推动共用同一节奏。
        // 注意从推入的新格 (nx+dx, ny+dy) 起滑——nx/ny 是箱子原位（非冰面时直接停原格）
        const landing = simulateSlide(nx + dx, ny + dy, dx, dy);
        box.x = landing.x;
        box.y = landing.y;
        pushes++; // 计步口径：只有推动箱子才计 1 步，空手行走不计
        checkDeadCell(box, wasDead); // 死格预警：推入静态死格即红光 + 飘字（目标点不算）
        checkStuck(); // 僵局预警：全部箱子均无合法推法且未全入位即飘字提示重开
        invalidateHint(); // 棋面已变：提示展示与解路径缓存作废
        spawnDust(box.x, box.y); // 推箱扬起尘土粒子
        if (isGoal(box.x, box.y)) SFX.sbSnap(); // 箱子入点位：吸附咔哒
        else SFX.sbPush(); // 普通推箱：木质摩擦滑音
        registerCombo(); // 连推推进：窗口内连续推箱，命中里程碑触发飘字音效
        checkTense(); // 逼近纪录检查：临门两推内的心跳提示
        updateHud();
        checkWin();
        return true;
    }
    startAnim(player);
    player.x = nx;
    player.y = ny;
    redoStack.length = 0; // 空手走步同样使重做分支失效：清空重做栈
    SFX.sbWalk(); // 空地行走：轻巧脚步声（不计步）
    return true;
}

/**
 * 压入撤销快照（推箱前调用）并在超限时丢弃队头最旧一条：
 * 箱子存纯坐标拷贝、管理员存坐标，回退时按快照重建实体；
 * 栈深封顶于 UNDO_STACK_MAX，撤销 pop 最近记录，丢头不影响撤销行为
 */
function pushUndo() {
    undoStack.push({
        boxes: boxes.map(b => ({ x: b.x, y: b.y })),
        player: { x: player.x, y: player.y }
    });
    if (undoStack.length > UNDO_STACK_MAX) undoStack.shift();
}

/**
 * 撤销上一次推箱（仅进行中可用；大师难度禁用）：弹出撤销栈按快照重建棋面，
 * 推数 -1 并打断连击；撤销前棋面压入重做栈（Shift+U 可重做恢复）
 */
function undoMove() {
    if (state !== 'playing' || isPaused) return; // 非对局/暂停中：静默忽略（与走子/提示同一准入口径）
    if (demoActive) return; // 演示回放中：撤销会打乱已展开的演示队列，静默忽略（键盘 U 已同步屏蔽）
    if (undoStack.length === 0) {
        SFX.sbBlock(); // 对局中无可撤销：钝响反馈
        return;
    }
    if (currentDiffId() === 'hard') {
        SFX.sbBlock(); // 大师难度禁用撤销：钝响 + 轻震反馈
        shake = SHAKE_TIME;
        return;
    }
    const u = undoStack.pop();
    // 撤销前棋面入重做栈（Shift+U 可逐条恢复；连续撤销累积的重做链按后进先出回放）
    redoStack.push({
        boxes: boxes.map(b => ({ x: b.x, y: b.y })),
        player: { x: player.x, y: player.y }
    });
    if (redoStack.length > REDO_STACK_MAX) redoStack.shift();
    boxes = u.boxes.map(b => ({ x: b.x, y: b.y, anim: null, squash: 0, enter: 0 }));
    // 管理员按快照重建（保留当前朝向，视觉上不突变）
    player = { x: u.player.x, y: u.player.y, faceX: player.faceX, faceY: player.faceY, anim: null, squash: 0, enter: 0 };
    pushes -= 1; // 回退一次推箱：推数同步 -1
    undoUsed = true; // 本局已用撤销：sb_no_undo 成就不再达成
    comboCount = 0; // 撤销视为连击断链：清零计数，打断流畅判定
    comboTimer = 0;
    SFX.sbUndo();
    invalidateHint(); // 棋面已回退：提示展示与解路径缓存作废
    checkTense(); // 推数已回退：同步紧张音状态（退回安全推数后复位 tenseFired，允许下次逼近再触发）
    updateHud();
}

/**
 * 重做上一次被撤销的推箱（仅进行中可用；大师难度禁用，与撤销同一准入口径）：
 * 弹出重做栈按快照重建棋面并把当前棋面压回撤销栈（重做后仍可撤销回退），
 * 推数 +1 并打断连击；任何新的推箱/走步（tryMove）会清空重做栈
 */
function redoMove() {
    if (state !== 'playing' || isPaused) return; // 非对局/暂停中：静默忽略
    if (demoActive) return; // 演示回放中：静默忽略（与撤销同一屏蔽口径）
    if (currentDiffId() === 'hard') {
        SFX.sbBlock(); // 大师难度禁用重做：钝响 + 轻震反馈
        shake = SHAKE_TIME;
        return;
    }
    if (redoStack.length === 0) {
        SFX.sbBlock(); // 无可重做：钝响反馈
        return;
    }
    const r = redoStack.pop();
    // 当前棋面回退入撤销栈：重做后再按 U 仍可撤销回重做前棋面
    undoStack.push({
        boxes: boxes.map(b => ({ x: b.x, y: b.y })),
        player: { x: player.x, y: player.y }
    });
    if (undoStack.length > UNDO_STACK_MAX) undoStack.shift();
    boxes = r.boxes.map(b => ({ x: b.x, y: b.y, anim: null, squash: 0, enter: 0 }));
    // 管理员按快照重建（保留当前朝向，视觉上不突变）
    player = { x: r.player.x, y: r.player.y, faceX: player.faceX, faceY: player.faceY, anim: null, squash: 0, enter: 0 };
    pushes += 1; // 重做恢复一次推箱：推数同步 +1
    undoUsed = true; // 撤销过即视为用过撤销：sb_no_undo 不因重做回满而复得
    comboCount = 0; // 重做与撤销同口径打断连击
    comboTimer = 0;
    SFX.sbUndo(); // 复用撤销回溯音（时间轴回放的同款提示音）
    invalidateHint(); // 棋面已变：提示展示与解路径缓存作废
    checkTense(); // 推数已变：同步紧张音状态
    updateHud();
}

/**
 * 检查当前关卡的静态死格集合（loadLayout 装载后调用一次）：
 * 从每个目标点反向「拉箱」BFS——箱子在 c 可被反向拉到 n=c-d 的条件是
 * n 与 n-d（拉箱人站位）均非墙；从全部目标点可达的格子即「活格」，
 * 其余地板格均为死格（推入后永无法再到达任何目标点）。
 * 与 Worker 求解器内嵌的死格剪枝同一算法，独立实现于主线程供预警使用；
 * 含冰面/单向地板的关卡直接返回空集——滑行与方向约束使"反推可达"模型失真，
 * 错误剪枝会把可归位格误标死格（预警误报），宁可不预警也不误导
 * @returns {Set<string>} 死格键集合（'x,y' 棋盘区坐标）
 */
function computeDeadCells() {
    if (hasSpecialTiles()) return new Set(); // 新机制关卡：跳过死格预警（Worker 侧同步跳过剪枝）
    const alive = new Set();
    let frontier = [];
    for (const g of goals) {
        const k = g.x + ',' + g.y;
        alive.add(k);
        frontier.push(k);
    }
    const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (frontier.length) {
        const next = [];
        for (const k of frontier) {
            const parts = k.split(',');
            const x = parseInt(parts[0], 10);
            const y = parseInt(parts[1], 10);
            for (const d of DIRS) {
                const bx = x - d[0], by = y - d[1]; // 箱子被拉回的格子
                const px = bx - d[0], py = by - d[1]; // 拉箱人站位格
                if (wallSet.has(bx + ',' + by) || wallSet.has(px + ',' + py)) continue;
                const bk = bx + ',' + by;
                if (!alive.has(bk)) {
                    alive.add(bk);
                    next.push(bk);
                }
            }
        }
        frontier = next;
    }
    const dead = new Set();
    // 遍历关卡包围盒内全部非墙格子：不在活格集合即死格
    for (let y = levelOffsetY; y < levelOffsetY + levelH; y++) {
        for (let x = levelOffsetX; x < levelOffsetX + levelW; x++) {
            if (wallSet.has(x + ',' + y)) continue;
            if (!alive.has(x + ',' + y)) dead.add(x + ',' + y);
        }
    }
    return dead;
}

/**
 * 死格预警检查（每次推箱位移后调用）：箱子被推入静态死格（computeDeadCells
 * 标记的永无法归位的格子，目标点不算）时箱体挂红色警示光并弹飘字提醒；
 * 推离死格红光自动熄灭。只提示失误不阻断操作，三档难度统一生效；
 * 演示回放中不弹飘字不打扰观演（红光标记照常，最佳解不会推入死格）
 * @param {object} box 刚完成位移的箱子
 * @param {boolean} wasDead 位移前箱子是否已陷死格（死格内继续滑动不重复提醒）
 */
function checkDeadCell(box, wasDead) {
    const inDead = !isGoal(box.x, box.y) && deadCellSet.has(box.x + ',' + box.y);
    box.deadGlow = inDead ? DEAD_GLOW_DUR : 0;
    if (inDead && !wasDead && !demoActive) {
        floaters.push({
            text: DEAD_CELL_TEXT,
            x: PAD + (box.x + 0.5) * CELL,
            y: PAD + box.y * CELL - 6,
            t: 0,
            dur: 1.3,
            color: '#ff5540'
        });
    }
}

/**
 * 登记一次有效推箱并推进连推：窗口内连续推箱累计计数，
 * 命中里程碑（3/6/9）时在棋盘上方弹出连推飘字并播放递升音效
 */
function registerCombo() {
    if (demoActive) return; // 演示回放中：连推里程碑飘字/音效不干扰观演（推箱基础音效不受影响）
    comboCount++;
    comboTimer = COMBO_WINDOW; // 刷新连击窗口
    const idx = COMBO_STEPS.indexOf(comboCount);
    if (idx >= 0) {
        // 命中里程碑：绿色 → 金色 → 橙红逐档升格的飘字 + 音高递增音效
        floaters.push({
            text: '连推 ×' + comboCount,
            x: PAD + BOARD_W / 2,
            y: PAD + BOARD_H * 0.32,
            t: 0,
            dur: 1.1,
            color: ['#7dff8a', '#ffd23e', '#ff8866'][Math.min(idx, 2)]
        });
        SFX.sbCombo(idx);
        if (comboCount === 9) Ach.unlock('sb_combo_9'); // 风驰电掣：连推里程碑满档即解锁
    }
}

/**
 * 检查"逼近纪录"状态：当前推数距历史最少推数只差 2 步以内且尚未通关时，
 * 播放一次心跳紧张音（每区间只触发一次）；退回安全推数后重置允许再次触发
 */
function checkTense() {
    if (demoActive) return; // 演示回放中：紧张音不干扰观演，tenseFired 保持复位供真人局使用
    if (bestPushes > 0 && pushes >= bestPushes - 2 && pushes < bestPushes) {
        if (!tenseFired) {
            tenseFired = true;
            SFX.sbTense(); // 低音心跳：破纪录前的紧张感
        }
    } else if (pushes < bestPushes - 2) {
        tenseFired = false; // 退回安全区：允许下次逼近再触发
    }
}

/**
 * 僵局（无解）检测：存在合法推法的定义 = 该箱子沿某方向 canPush（去向格/推站位
 * 非墙非箱）且推站位格在玩家可达集合内；全部箱子均无合法推法且尚未全部入位，
 * 即局面再无推进可能 → 飘字提示按 R 重开（只提示不阻断，撤销仍可回退）。
 * 每次推箱位移后调用；玩家可达集合一次 BFS 算完再逐箱逐向查表，81 格开销可忽略；
 * 演示回放中不飘字（最佳解必含合法推法，本检测在演示中恒不触发，仍作防御短路）
 */
function checkStuck() {
    if (state !== 'playing' || demoActive) return; // 非对局/演示观演不提示
    let allOnGoal = true;
    for (const b of boxes) {
        if (!isGoal(b.x, b.y)) { allOnGoal = false; break; }
    }
    if (allOnGoal) return; // 全部入位即通关（checkWin 紧随其后处理），不算无解
    const reach = playerReachSet(); // 玩家可达格集合（箱子视作障碍），一次 BFS 复用于全部推站位
    for (const b of boxes) {
        const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const d of DIRS) {
            if (!canPush(b, d[0], d[1])) continue;
            if (!reach.has((b.x - d[0]) + ',' + (b.y - d[1]))) continue; // 推站位玩家到不了：不算合法推法
            return; // 存在合法推法：未成僵局
        }
    }
    floaters.push({
        text: STUCK_TEXT,
        x: PAD + BOARD_W / 2,
        y: PAD + BOARD_H * 0.32,
        t: 0,
        dur: 2.2,
        color: '#ff5540'
    });
}

/**
 * 玩家可达格集合：从管理员当前格 BFS，墙体与箱子视作障碍；
 * 与演示寻路 findWalkPath 同口径（无向连通域），供僵局检测判定推站位可达性
 * @returns {Set<string>} 可达格键集合（'x,y'，含管理员所在格）
 */
function playerReachSet() {
    const seen = new Set([player.x + ',' + player.y]);
    let frontier = [[player.x, player.y]];
    const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (frontier.length) {
        const next = [];
        for (const c of frontier) {
            for (const d of DIRS) {
                const nx = c[0] + d[0];
                const ny = c[1] + d[1];
                const nk = nx + ',' + ny;
                if (seen.has(nk) || wallSet.has(nk) || boxAt(nx, ny)) continue;
                if (!enterAllowed(nx, ny, d[0], d[1])) continue; // 单向地板方向不匹配：该边不可走
                seen.add(nk);
                next.push([nx, ny]);
            }
        }
        frontier = next;
    }
    return seen;
}

/**
 * 通关判定：全部目标点上都停着箱子即胜利
 */
function checkWin() {
    for (const g of goals) {
        let hit = false;
        for (const b of boxes) {
            if (b.x === g.x && b.y === g.y) { hit = true; break; }
        }
        if (!hit) return;
    }
    win();
}

/**
 * 通关结算：切换 won 状态 → 停 BGM / 清快照 / 通关音效 + 金纸屑庆祝 →
 * 判定并持久化最少推数纪录 → 评级 S/A/B/C 并持久化最佳评级 →
 * 成就检查 → 每日一题落盘 → 延迟约 1.15 秒（winRevealTimer 倒计时）弹出结算面板；
 * 演示复现的通关仅保留庆祝演出，不落任何成绩
 */
function win() {
    state = 'won';
    SFX.bgm.stop(); // 对局结束：停 BGM，让位给通关/新纪录音效
    clearSnapshot(); // 已通关：快照完成使命，予以清除（"再来一局"将重新开局）
    SFX.sbWin();
    spawnConfetti(); // 金纸屑飘落演出（结算面板延迟弹出，先看庆祝）
    const num = layoutIndex + 1; // 关卡序号（1 起），纪录键以序号分键
    const diffId = currentDiffId();
    if (demoActive) {
        // 演示复现通关：观演性质，纪录/评级/成就/每日成绩全部不落（demoWin 供结算面板标注）
        demoActive = false;
        demoQueue = null;
        demoWin = true;
        isNewRecord = false;
        currentRank = '';
        freshAchievements = [];
        updateHud();
        winRevealTimer = 1.15; // 同款延迟弹出结算面板（面板按 demoWin 标注"最佳解复现"）
        nextBtnElement.disabled = layoutIndex >= LAYOUTS.length - 1;
        return;
    }
    // 纪录判定：推数少于当前难度+关卡的历史最少（或首次通关）即新纪录
    const prev = readBest(diffId, num);
    isNewRecord = prev === 0 || pushes < prev;
    bestPushes = isNewRecord ? pushes : prev;
    if (isNewRecord) {
        Arcade.saveRaw(bestKey(diffId, num), String(pushes)); // 隐私模式写失败静默，不影响通关结算演出
        SFX.sbRecord(); // 新纪录：高音区琶音延迟接力，与通关琶音错峰形成两段式庆祝
        FX.recordBurst(); // 新纪录金色烟花：全屏覆盖层演出（系统减弱动态效果时自动跳过）
    }
    // 通关评级：推数比率定基础等级、提示次数封顶；优于历史最佳则落盘
    currentRank = computeRank();
    const prevRank = readRank(diffId, num);
    if (!prevRank || RANK_ORDER.indexOf(currentRank) < RANK_ORDER.indexOf(prevRank)) {
        Arcade.saveRaw(rankKey(diffId, num), currentRank); // 隐私模式写失败静默
    }
    bestRank = readRank(diffId, num);
    // 成就检查：须在纪录与评级落盘后判定，全通判定才能读到含本次通关的最新纪录
    freshAchievements = checkAchievements(currentRank);
    // 每日一题：当日关卡的玩家通关即记入当日成绩（重复通关取更优推数）；
    // 判定与落盘均用开局缓存的归属键（快照跨天续玩昨日局落昨日键），不在 win 时刻现取当日；
    // 推数 ≤ 该关最优+2 另点亮当日完美线（✦，只亮不灭），随成绩一并落档并同步侧栏角标
    if (layoutIndex === dailySessionIndex) {
        const prevDaily = readDailyRecord(dailySessionKey);
        if (!prevDaily.p || pushes < prevDaily.p || (isDailyPerfect(pushes, layoutIndex) && !prevDaily.x)) {
            writeDailyRecord(dailySessionKey, pushes, layoutIndex);
            refreshDailyBadge(); // 今日完美线新点亮时「今」角标升级为「✦」完美态
        }
    }
    // 全 S 挑战演出：本次 S 级落盘后若当前难度全部关卡集齐 S 级，金色烟花 + 飘字庆祝；
    // 与常规新纪录烟花叠成两段式庆祝（评级揭晓音延迟接力，错峰不抢新纪录琶音）
    if (currentRank === 'S') {
        let allS = true;
        for (let i = 0; i < LAYOUTS.length && allS; i++) {
            if (readRank(diffId, i + 1) !== 'S') allS = false;
        }
        if (allS) {
            FX.recordBurst(); // 金色烟花复用（全屏覆盖层演出，系统减弱动态效果时自动跳过）
            floaters.push({
                text: '全 S 达成！' + LAYOUTS.length + ' 关全部 S 级',
                x: PAD + BOARD_W / 2,
                y: PAD + CELL * 2,
                t: 0,
                dur: 2.2,
                color: '#ffd23e'
            });
            SFX.sbRankS(); // S 级揭晓音作全 S 专属音效（比通关琶音更隆重）
        }
    }
    refreshLayoutBadges(); // 本次通关可能刷新最少推数/评级：同步关卡按钮角标
    refreshAllSLine(); // 本次 S 级落盘后同步全 S 挑战进度行
    updateHud();
    winRevealTimer = 1.15; // 延长结算延迟：纸屑先行片刻再弹结算面板
    nextBtnElement.disabled = layoutIndex >= LAYOUTS.length - 1; // 末关通关无下一关：禁用按钮（函数守卫兜底见 gotoNextLevel）
}

/* ===================== 演示最佳解 ===================== */

/**
 * BFS 玩家走位寻路：从起点格走到终点格的方向步序列，blocked 集合中的格视作障碍。
 * 仅在演示展开阶段使用（真人走位由玩家自行控制），棋盘规模恒定，BFS 开销可忽略
 * @param {number} sx 起点列
 * @param {number} sy 起点行
 * @param {number} tx 终点列
 * @param {number} ty 终点行
 * @param {Set<string>} blocked 障碍格键集（'x,y'：墙体 + 全部箱子）
 * @returns {Array<{dx: number, dy: number}>|null} 方向步序列（依次执行即到达终点）；起点即终点返回空数组；不可达返回 null
 */
function findWalkPath(sx, sy, tx, ty, blocked) {
    if (sx === tx && sy === ty) return [];
    // prev 记录 格键 → [前驱格坐标, 迈向本格的方向]，兼作已访问标记
    const prev = new Map();
    prev.set(sx + ',' + sy, null);
    const WALK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    let frontier = [[sx, sy]];
    while (frontier.length) {
        const next = [];
        for (const c of frontier) {
            for (const d of WALK_DIRS) {
                const nx = c[0] + d[0];
                const ny = c[1] + d[1];
                const nk = nx + ',' + ny;
                if (blocked.has(nk) || prev.has(nk)) continue;
                if (!enterAllowed(nx, ny, d[0], d[1])) continue; // 单向地板方向不匹配：该边不可走（与 tryMove 同规则）
                prev.set(nk, [c, d]);
                if (nx === tx && ny === ty) {
                    // 命中终点：回溯前驱链拼接方向步序列（队头为起点的第一步）
                    const steps = [];
                    let cur = nk;
                    while (prev.get(cur)) {
                        const e = prev.get(cur);
                        steps.unshift({ dx: e[1][0], dy: e[1][1] });
                        cur = e[0][0] + ',' + e[0][1];
                    }
                    return steps;
                }
                next.push([nx, ny]);
            }
        }
        frontier = next;
    }
    return null;
}

/**
 * 将推步最优解展开为 tryMove 方向队列：每个推步前先寻路到推箱站位（箱子被推方向的
 * 相反侧一格），把走位步与推步按执行顺序合入队列。展开全程在虚拟棋面上推进
 * （虚拟箱子集随推步前移），不触碰真实实体
 * @param {string[]} path 推步解数组（"推前箱列,推前箱行,方向dx,方向dy"，requestSolve 约定）
 * @returns {Array<{dx: number, dy: number}>|null} tryMove 方向队列；寻路失败（理论不发生，BFS 解保证站位可达）返回 null
 */
function expandSolution(path) {
    const queue = [];
    const virtualBoxes = boxes.map(b => b.x + ',' + b.y); // 虚拟箱子键集：随推步推进
    let px = player.x;
    let py = player.y;
    for (const step of path) {
        const parts = step.split(',');
        const bx = parseInt(parts[0], 10);
        const by = parseInt(parts[1], 10);
        const dx = parseInt(parts[2], 10);
        const dy = parseInt(parts[3], 10);
        const blocked = new Set(wallSet); // 每推步重建障碍集：墙体不变 + 当前虚拟箱子位置
        for (const k of virtualBoxes) blocked.add(k);
        const walk = findWalkPath(px, py, bx - dx, by - dy, blocked);
        if (!walk) return null;
        for (const d of walk) queue.push(d); // 空手走位步（不计推数，密排节拍快速走完）
        queue.push({ dx: dx, dy: dy }); // 推箱步
        px = bx; // 推完玩家站到箱子原格
        py = by;
        const bi = virtualBoxes.indexOf(bx + ',' + by);
        // 推后箱子按冰面滑行规则推进虚拟位置（与求解器建模/tryMove 同规则；
        // 阻挡判定用虚拟箱子键集而非真实 boxAt，展开全程不触碰真实实体）——
        // 缺此步则含冰面关的解在回放展开时虚拟棋面与求解器模型错位，末段寻路失败中断演示
        let cx = bx + dx;
        let cy = by + dy;
        while (tileIce.has(cx + ',' + cy)) {
            const sx2 = cx + dx;
            const sy2 = cy + dy;
            if (wallSet.has(sx2 + ',' + sy2) || virtualBoxes.indexOf(sx2 + ',' + sy2) >= 0) break; // 前方墙/箱：停在当前冰格
            if (!enterAllowed(sx2, sy2, dx, dy)) break; // 前方单向地板方向不匹配：停在当前冰格
            cx = sx2;
            cy = sy2;
            if (!tileIce.has(cx + ',' + cy)) break; // 滑入非冰格：进入并停
        }
        virtualBoxes[bi] = cx + ',' + cy;
    }
    return queue;
}

/**
 * 启动演示最佳解：任何状态（开始遮罩/进行中/结算面板）均可点——重开当前关从头演示
 * 完整最优解；后台求 BFS 最优推步解，就绪后逐步回放（复用 tryMove 驱动，
 * 动画/音效/粒子全套演出照常）。演示中再点本按钮即中断回放
 */
function startDemo() {
    if (isPaused) return; // 暂停中不响应（先恢复再演示）
    if (demoActive) {
        stopDemo();
        return;
    }
    if (state === 'ready') {
        // ready 态（开始遮罩未关）先行入局：与 startGame 同序列转 playing 并起通用开始琶音，
        // 但跳过"开工"金字与工号子——演示语境直接开演更自然；缺此转移则下方 loadLayout
        // 对 ready 态不转 playing，遮罩已隐藏而 stepDemo 永不推进，形成无输入死局
        state = 'playing';
        SFX.start();
    }
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); // 移除按钮焦点：防空格误触
    startScreenElement.style.display = 'none';
    winScreenElement.style.display = 'none';
    clearSnapshot(); // 演示弃当前进度：清除快照避免下次进页误续玩已被废弃的棋局
    loadLayout(layoutIndex); // 重开当前关（内部复位演示态并转 playing、收起结算面板）
    SFX.bgm.start('sokoban'); // 自结算面板/开始遮罩进入需起播 BGM（同名在播则幂等续播）
    demoActive = true;
    demoQueue = null; // 先行进入"求解中"等待态，解就绪后开演
    demoTimer = 0.6; // 首步停顿：留出入场动画与棋面观察时间
    floaters.push({ // 金色飘字：明示已启动、正在求解
        text: '演示求解中…',
        x: PAD + BOARD_W / 2,
        y: PAD + BOARD_H * 0.32,
        t: 0,
        dur: 1.1,
        color: '#ffd23e'
    });
    // 后台求当前初始棋面的最优解（缓存命中/在途合并/Worker 降级均由请求管线处理）；
    // gen 在 loadLayout 之后捕获：回调经局代次 + 演示态 + 队列态三重校验，
    // 换局/重开/已中断/已在演到达的旧结果一律丢弃
    const gen = solveGen;
    requestSolve(encodeBoard(), path => {
        if (!demoActive || gen !== solveGen || demoQueue) return;
        const queue = path ? expandSolution(path) : null;
        if (!queue || queue.length === 0) {
            // 求解不可用（Worker 降级/超限/局面异常）：钝响 + 轻震并退出演示
            SFX.sbBlock();
            shake = SHAKE_TIME;
            stopDemo();
            return;
        }
        demoQueue = queue;
        floaters.push({ // 金色飘字：开演 + 本解推数
            text: '最佳解 · ' + path.length + ' 推',
            x: PAD + BOARD_W / 2,
            y: PAD + BOARD_H * 0.32,
            t: 0,
            dur: 1.3,
            color: '#ffd23e'
        });
    });
    updateHud();
}

/**
 * 中断演示回放：清空队列与标志，绿色飘字提示（换关/重开/通关路径经 loadLayout/win
 * 直接复位标志，不走本函数以免多弹一条飘字）
 */
function stopDemo() {
    if (!demoActive) return;
    demoActive = false;
    demoQueue = null;
    demoTimer = 0;
    floaters.push({
        text: '演示已中断',
        x: PAD + BOARD_W / 2,
        y: PAD + BOARD_H * 0.32,
        t: 0,
        dur: 1.1,
        color: '#7dff8a'
    });
    updateHud();
}

/**
 * 演示驱动：渲染循环每帧调用，按 DEMO_STEP_INTERVAL 节拍从队列取步执行 tryMove
 * （走位步与推步共用节奏）。暂停时冻结不推进；队列耗尽仍未通关或执行失步时
 * 中断回放（均为防御分支，正常流程解完整覆盖至通关）
 * @param {number} dt 帧间隔秒数
 */
function stepDemo(dt) {
    if (!demoActive || state !== 'playing' || isPaused) return;
    demoTimer -= dt;
    if (demoTimer > 0) return;
    if (!demoQueue) {
        demoTimer = 0.1; // 求解中：小步轮询等待开演
        return;
    }
    const d = demoQueue.shift();
    if (!d || !tryMove(d.dx, d.dy)) {
        stopDemo(); // 队列耗尽仍未通关 / 执行失步：防御性中断
        return;
    }
    demoTimer = DEMO_STEP_INTERVAL;
}

/* ===================== 存档键与难度 ===================== */

/**
 * 取当前难度 id
 * @returns {string} 难度 id（easy/normal/hard，见 DIFF_IDS）
 */
function currentDiffId() {
    return DIFF_IDS[diffIndex];
}

/**
 * 生成最少推数纪录存档键：按 难度+关卡序号 分键，各难度纪录互不掺水
 * @param {string} diffId 难度 id
 * @param {number} num 关卡序号（1~42）
 * @returns {string} localStorage 键名
 */
function bestKey(diffId, num) {
    return KEYS.bestPrefix + diffId + '_' + num;
}

/**
 * 读取指定难度+关卡的最少推数纪录
 * @param {string} diffId 难度 id
 * @param {number} num 关卡序号（1~42）
 * @returns {number} 最少推数纪录（0 表示尚无纪录）
 */
function readBest(diffId, num) {
    const v = parseInt(Arcade.loadRaw(bestKey(diffId, num)) || '0', 10);
    return Number.isNaN(v) ? 0 : v;
}

/**
 * 生成最佳评级存档键：按 难度+关卡序号 分键，与最少推数纪录同维度隔离
 * @param {string} diffId 难度 id
 * @param {number} num 关卡序号（1~42）
 * @returns {string} localStorage 键名
 */
function rankKey(diffId, num) {
    return KEYS.rankPrefix + diffId + '_' + num;
}

/**
 * 读取指定难度+关卡的历史最佳评级
 * @param {string} diffId 难度 id
 * @param {number} num 关卡序号（1~42）
 * @returns {string} 评级字符（S/A/B/C，尚无纪录时为空字符串）
 */
function readRank(diffId, num) {
    return Arcade.loadRaw(rankKey(diffId, num)) || '';
}

/* ===================== 成就系统（共享实现 ach-common.js：存档迁移/开合接线/卡片与 toast 渲染由库统一承担） ===================== */

/** 历史最佳统计初始值：best 缺项按此补齐（新增统计向后兼容旧档） */
const ACH_BEST_DEFAULTS = { wins: 0, rankS: 0, daily: 0 };
/** 成就定义表（13 条，四档稀有度 普通2/稀有3/史诗5/传说3，顺序即成就墙展示顺序）：
 *  stat+target 驱动进度条（wins=累计通关次数 / rankS=累计 S 级通关次数 / daily=累计完成每日天数，均持久化于 best）；
 *  无 stat 的事件型成就（S 级/无撤销/无提示/连推9/大师全通/全 S/全通）由 checkAchievements 与
 *  registerCombo 在对应事件瞬间判定 */
const SOKOBAN_ACHIEVEMENTS = [
    { id: 'sb_first_win', name: '开工大吉', icon: '🚩', rarity: 'common', cat: '成长', desc: '首次通关任意关卡', stat: 'wins', target: 1 },
    { id: 'sb_wins_15', name: '熟手搬运工', icon: '📦', rarity: 'rare', cat: '成长', desc: '累计通关 15 次', stat: 'wins', target: 15 },
    { id: 'sb_rank_s', name: '巧手调度', icon: '🏅', rarity: 'epic', cat: '单局', desc: '任意关卡以 S 级评级通关', target: 0 },
    { id: 'sb_no_undo', name: '一步到位', icon: '🧲', rarity: 'common', cat: '单局', desc: '全程不使用撤销通关任意关卡', target: 0 },
    { id: 'sb_no_hint', name: '心中有图', icon: '🧭', rarity: 'rare', cat: '单局', desc: '全程不使用提示通关任意关卡', target: 0 },
    { id: 'sb_combo_9', name: '风驰电掣', icon: '🚂', rarity: 'rare', cat: '单局', desc: '单次连推达到 9 箱', target: 0 },
    { id: 'sb_rank_s_6', name: '金牌仓管', icon: '⭐', rarity: 'epic', cat: '成长', desc: '累计 6 次 S 级评级通关', stat: 'rankS', target: 6 },
    { id: 'sb_rank_s_12', name: '评级收割机', icon: '🌟', rarity: 'epic', cat: '成长', desc: '累计 12 次 S 级评级通关', stat: 'rankS', target: 12 },
    { id: 'sb_daily_3', name: '日日开工', icon: '🗓️', rarity: 'epic', cat: '挑战', desc: '累计完成 3 天每日一题', stat: 'daily', target: 3 },
    { id: 'sb_daily_7', name: '全勤标兵', icon: '📅', rarity: 'epic', cat: '挑战', desc: '累计完成 7 天每日一题', stat: 'daily', target: 7 },
    { id: 'sb_hard_all', name: '大师全管', icon: '👑', rarity: 'legendary', cat: '挑战', desc: '大师难度全部 42 关均已通关', target: 0 },
    { id: 'sb_all_rank_s', name: '完美主义者', icon: '💎', rarity: 'legendary', cat: '挑战', desc: '任意难度集齐全部 42 关 S 级评级', target: 0 },
    { id: 'sb_wins_108', name: '大厅总管', icon: '🏰', rarity: 'legendary', cat: '挑战', desc: '全部 126 个难度×关卡均已通关', target: 0 }
];
/** 成就墙遮罩层（整层显隐，全屏拦截指针事件） */
const achWall = document.getElementById('achWall');
/** 成就墙卡片网格容器（按定义表动态重建） */
const achGrid = document.getElementById('achGrid');
/** 成就墙头部计数元素（数字随开墙滚动补间，「/13」中的 13 由 achTotal 提供） */
const achCountElement = document.getElementById('achCount');
/** 成就墙头部总数元素（共享库按定义表长度写入） */
const achTotalElement = document.getElementById('achTotal');
/** 成就墙头部完成度进度条填充 */
const achBarFill = document.getElementById('achBarFill');
/** 成就解锁 toast 堆叠容器（右上角） */
const achToastStack = document.getElementById('achToastStack');

// 接入共享成就引擎（ach-common.js）：V/Esc/遮罩/关闭按钮的开合接线、成就墙与 toast 渲染均在库内完成；
Ach.init({
    defs: SOKOBAN_ACHIEVEMENTS,
    storageKey: KEYS.ach, // 存档键收口于上方 KEYS.ach，与其它游戏的成就互不干扰
    bestDefaults: ACH_BEST_DEFAULTS,
    mount: { wall: achWall, grid: achGrid, count: achCountElement, total: achTotalElement, barFill: achBarFill, toasts: achToastStack },
    onToggle: () => {} // 推箱子无拖拽手势，开墙无需收尾动作
});

/**
 * 通关后检查成就（在 win 的最少推数纪录与评级落盘之后调用，
 * 全通判定读到的纪录已含本次通关）：
 * 开工大吉/熟手搬运工/金牌仓管/评级收割机/日日开工/全勤标兵（进度型随写盘自动判定）/
 * 巧手调度（S 级评级）/ 一步到位（无撤销）/ 心中有图（无提示）/
 * 大师全管（大师难度 42 关全通）/ 完美主义者（当前难度 42 关全 S）/
 * 大厅总管（126 全通）
 * @param {string} rank 本次通关评级（S/A/B/C）
 * @returns {string[]} 本次新解锁的成就 id 列表（供结算面板展示，无新成就时为空数组）
 */
function checkAchievements(rank) {
    const before = Object.keys(Ach.getStore().unlocked); // 结算前快照：用于识别「本次新增」
    // 累计通关 +1：wins 为累计型统计，借共享库 max 通道等价实现加法（旧值+1 必然破纪录）
    Ach.trackRunStat('wins', Ach.getStore().best.wins + 1);
    // 巧手调度：本次评级达 S 即解锁（历史 S 不重判，以本次为准保持即时性）并累计 S 级次数
    if (rank === 'S') {
        Ach.unlock('sb_rank_s');
        Ach.trackRunStat('rankS', Ach.getStore().best.rankS + 1);
    }
    // 一步到位：本局全程未用撤销
    if (!undoUsed) Ach.unlock('sb_no_undo');
    // 心中有图：本局全程未用提示（新手档的无限次提示同样计入 hintsUsed）
    if (hintsUsed === 0) Ach.unlock('sb_no_hint');
    // 日日开工：当日关卡的首次通关才累计天数（当日已有成绩则不重复计天）
    if (layoutIndex === dailySessionIndex && !readDailyDone(dailySessionKey)) {
        Ach.trackRunStat('daily', Ach.getStore().best.daily + 1);
    }
    // 大师全管：仅在大师难度通关时判定——大师难度全部关卡均有最少推数纪录
    if (currentDiffId() === 'hard') {
        let hardDone = true;
        for (let i = 0; i < LAYOUTS.length; i++) {
            if (readBest('hard', i + 1) <= 0) { hardDone = false; break; }
        }
        if (hardDone) Ach.unlock('sb_hard_all');
    }
    // 完美主义者：本次 S 级落盘后统计当前难度全部关卡的 S 级收集，集齐即解锁
    if (rank === 'S') {
        let allS = true;
        for (let i = 0; i < LAYOUTS.length && allS; i++) {
            if (readRank(currentDiffId(), i + 1) !== 'S') allS = false;
        }
        if (allS) Ach.unlock('sb_all_rank_s');
    }
    // 大厅总管：遍历全部难度×关卡组合，最少推数纪录均大于 0 才算全通
    let allDone = true;
    for (let d = 0; d < DIFF_IDS.length && allDone; d++) {
        for (let i = 0; i < LAYOUTS.length; i++) {
            if (readBest(DIFF_IDS[d], i + 1) <= 0) { allDone = false; break; }
        }
    }
    if (allDone) Ach.unlock('sb_wins_108');
    // 结算面板「成就解锁」行展示用：本次新增的 id 列表（保持定义表顺序）；
    // 进度型成就经共享库 track 内部解锁拿不到返回值，统一用快照差集收集（与 unlock 仅新解锁返回 true 同语义）
    const store = Ach.getStore();
    const fresh = [];
    for (let i = 0; i < SOKOBAN_ACHIEVEMENTS.length; i++) {
        const a = SOKOBAN_ACHIEVEMENTS[i];
        if (Object.prototype.hasOwnProperty.call(store.unlocked, a.id) && before.indexOf(a.id) < 0) fresh.push(a.id);
    }
    return fresh;
}

/* ===================== 每日一题 ===================== */

/**
 * 取本地日期串：每日一题的唯一标识，跨日自动切换新题
 * @returns {string} 本地日期 YYYY-MM-DD
 */
function dailyKey() {
    const d = new Date();
    return d.getFullYear() + '-' +
        String(d.getMonth() + 1).padStart(2, '0') + '-' +
        String(d.getDate()).padStart(2, '0');
}

/**
 * FNV-1a 32 位哈希：把日期串均匀散列到关卡池
 * （直接对日期数字取模会因日期的规律递增产生周期性偏置，散列后分布均匀）
 * @param {string} s 输入字符串（当日日期）
 * @returns {number} 32 位无符号散列值
 */
function hashStr(s) {
    let h = 0x811c9dc5; // FNV-1a 标准偏移基值
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 0x01000193); // FNV 质数乘法（32 位回绕）
    }
    return h >>> 0; // 转无符号，避免后续取模出现负数
}

/**
 * 计算今日一题对应的关卡序号：日期哈希对关卡数取模，同一天必同一题
 * @returns {number} 今日关卡在 LAYOUTS 中的下标
 */
function dailyIndex() {
    return hashStr(dailyKey()) % LAYOUTS.length;
}

/**
 * 读取指定归属日的每日一题存档记录（新格式 JSON {p:推数,x:完美线}；旧版纯数字
 * 字符串自动兼容为 {p:推数,x:0}；读失败/解析失败/无记录均视为未完成）
 * @param {string} dateKey 每日一题归属日期串（YYYY-MM-DD，本局归属日或当日）
 * @returns {{p: number, x: number}} 该日已完成的最少推数 p（0=未完成）与完美线标记 x
 */
function readDailyRecord(dateKey) {
    const raw = Arcade.loadRaw(DAILY_KEY + '_' + dateKey);
    try {
        const rec = JSON.parse(raw);
        if (rec && rec.p > 0) return { p: rec.p, x: rec.x ? 1 : 0 };
    } catch (e) { /* 旧版纯数字存档落下方解析 */ }
    const v = parseInt(raw || '0', 10);
    return { p: Number.isNaN(v) ? 0 : v, x: 0 };
}

/**
 * 读取指定归属日的每日一题完成推数
 * @param {string} dateKey 每日一题归属日期串（YYYY-MM-DD，本局归属日或当日）
 * @returns {number} 该日已完成的最少推数（0 表示该日尚未完成）
 */
function readDailyDone(dateKey) {
    return readDailyRecord(dateKey).p;
}

/**
 * 判定给定推数是否达成指定关卡的「完美线」（推数 ≤ 该关最优推数 + 容差）
 * @param {number} pushCount 本次通关推数
 * @param {number} layoutIdx 关卡序号（下标，取该关 BFS 最优推数作基准）
 * @returns {boolean} 达成完美线时为 true
 */
function isDailyPerfect(pushCount, layoutIdx) {
    return pushCount <= LAYOUTS[layoutIdx].optimal + DAILY_PERFECT_MARGIN;
}

/**
 * 写入指定归属日的每日一题存档记录：推数取更优（更小），完美线只亮不灭
 * （推数 ≤ 该关最优推数 + DAILY_PERFECT_MARGIN 即点亮；JSON 扩展字段落盘，
 * 隐私模式写失败静默）
 * @param {string} dateKey 每日一题归属日期串（YYYY-MM-DD）
 * @param {number} pushCount 本次通关推数
 * @param {number} layoutIdx 关卡序号（下标，取该关 BFS 最优推数作基准）
 */
function writeDailyRecord(dateKey, pushCount, layoutIdx) {
    const prev = readDailyRecord(dateKey);
    const best = prev.p > 0 ? Math.min(prev.p, pushCount) : pushCount;
    const perfect = isDailyPerfect(best, layoutIdx) || prev.x === 1;
    Arcade.saveRaw(DAILY_KEY + '_' + dateKey, JSON.stringify({ p: best, x: perfect ? 1 : 0 }));
}

/**
 * 刷新侧栏今日关卡按钮的完美线角标：当日记录点亮完美线时「今」升级为「✦」完美态
 * （进页初始化与当日完美线新点亮时调用；按钮缺失防御性跳过）
 */
function refreshDailyBadge() {
    const btn = document.querySelectorAll('.layout-btn')[dailyIndex()];
    if (btn) btn.classList.toggle('daily-perfect', readDailyRecord(dailyKey()).x === 1);
}

/**
 * 刷新开始遮罩上的每日一题信息行：今日题目名 + 完成状态 + 完美线标记
 * （开始遮罩仅在进页/重开时可见，静态刷新一次即可）
 */
function updateDailyLine() {
    const rec = readDailyRecord(dailyKey()); // 遮罩信息行固定展示当日一题状态
    const base = '今日一题 · ' + LAYOUTS[dailyIndex()].name;
    dailyLineElement.textContent = rec.p > 0
        ? base + ' · 已完成 ' + rec.p + ' 步' + (rec.x === 1 ? ' · ✦完美线' : '')
        : base;
}

/**
 * 计算本次通关评级：
 * ① 基础等级：推数 / BFS 最优推数的比率对照 RANK_TIERS 逐档判定；
 * ② 提示封顶：按本局 hintsUsed 对照 RANK_HINT_CAPS，取"原等级与封顶中更差者"
 * @returns {string} 评级字符（S/A/B/C；无最优基准时兜底 C）
 */
function computeRank() {
    if (optimalPushes <= 0) return 'C'; // 求解失败无基准：不给高分
    const ratio = pushes / optimalPushes; // 推数越接近最优解比率越小
    let rank = 'C';
    for (const tier of RANK_TIERS) {
        if (ratio <= tier.ratio) { rank = tier.rank; break; } // 先命中先得
    }
    for (const rule of RANK_HINT_CAPS) {
        if (hintsUsed <= rule.maxHints) {
            // 原等级优于封顶（下标更小）则降至封顶；本就低于封顶则不动
            if (RANK_ORDER.indexOf(rank) < RANK_ORDER.indexOf(rule.cap)) rank = rule.cap;
            break;
        }
    }
    return rank;
}

/* ===================== 难度与 HUD 刷新 ===================== */

/**
 * 应用难度相关的界面状态：大师难度下将侧栏撤销按钮置灰禁用，
 * 并按难度刷新提示次数配额（新手无限 / 进阶每局 3 次 / 大师禁用）
 */
function applyDifficultyUi() {
    undoBtnElement.disabled = currentDiffId() === 'hard';
    updateHintQuota();
    refreshLayoutBadges(); // 难度切换后关卡角标随新难度纪录刷新
    refreshAllSLine(); // 难度切换后全 S 挑战进度随新难度统计刷新
}

/**
 * 按当前难度重置本局提示配额：新手=∞ / 进阶=每局 NORMAL_HINT_QUOTA 次 / 大师=禁用（0）
 */
function updateHintQuota() {
    const id = currentDiffId();
    hintLeft = id === 'easy' ? Infinity : id === 'normal' ? NORMAL_HINT_QUOTA : 0;
}

/**
 * 更新侧栏统计显示：推数 / 用时（整秒变化时由渲染循环另行写入）/ 最少推数纪录 / 提示次数 / 最佳评级；
 * 推数变化瞬间触发数字跳动反馈（放大回弹动画）
 */
function updateHud() {
    // 推数变化时：更新文本并以 WAAPI 播放弹跳（scale 1 → 1.35 → 1）
    if (lastPushesShown !== pushes) {
        lastPushesShown = pushes;
        moveElement.textContent = pushes;
        moveElement.animate(
            [
                { transform: 'scale(1)' },
                { transform: 'scale(1.35)' },
                { transform: 'scale(1)' }
            ],
            { duration: 180, easing: 'ease-out' }
        );
    }
    bestElement.textContent = bestPushes > 0 ? bestPushes : '—';
    // 提示次数显示：大师为 —、新手为 ∞、进阶为剩余次数（变化时才写 DOM）
    const hintLabel = currentDiffId() === 'hard' ? '—'
        : currentDiffId() === 'easy' ? '∞' : String(hintLeft);
    if (lastHintShown !== hintLabel) {
        lastHintShown = hintLabel;
        hintElement.textContent = hintLabel;
    }
    // 最佳评级显示（按当前难度+关卡），尚无纪录时显示 —
    if (lastRankShown !== bestRank) {
        lastRankShown = bestRank;
        rankElement.textContent = bestRank || '—';
    }
}

/* ===================== 关卡装载 ===================== */

/**
 * 装载指定关卡（开始新局 / 重开 / 切换布局共用）：解析文本地图并把实体
 * 居中摆进 9×11 棋盘，复位全部局内状态，随后异步求解初始棋面的最优推数
 * 作为评级基准（BFS 推步口径）。
 * 注意：ready 态（开始遮罩未关）只装载不转 playing，计时与走子依旧冻结
 * @param {number} idx 关卡序号（LAYOUTS 下标）
 */
function loadLayout(idx) {
    layoutIndex = idx;
    const layout = LAYOUTS[idx];
    const grid = buildGrid(layout.rows);
    // 文本地图坐标平移进 9×11 棋盘：整体居中（宽高差的一半向下取整）
    levelW = grid.w;
    levelH = grid.h;
    levelOffsetX = Math.floor((COLS - grid.w) / 2);
    levelOffsetY = Math.floor((ROWS - grid.h) / 2);
    // 墙体键集平移到棋盘坐标（键即 'x,y'，绘制与碰撞共用）
    wallSet = new Set();
    for (const key of grid.walls) {
        const parts = key.split(',');
        wallSet.add((parseInt(parts[0], 10) + levelOffsetX) + ',' + (parseInt(parts[1], 10) + levelOffsetY));
    }
    goals = grid.goals.map(g => ({ x: g.x + levelOffsetX, y: g.y + levelOffsetY }));
    // 冰面与单向地板表平移到棋盘坐标（滑行/走入判定与绘制共用）
    tileIce = new Set();
    for (const c of grid.ice) tileIce.add((c.x + levelOffsetX) + ',' + (c.y + levelOffsetY));
    tileArrow = new Map();
    for (const a of grid.arrows) tileArrow.set((a.x + levelOffsetX) + ',' + (a.y + levelOffsetY), [a.dx, a.dy]);
    // 箱子带入场错峰浮现参数（负 t 表示尚未登场）；管理员在箱子之后压轴登场
    boxes = grid.boxes.map((b, i) => ({
        x: b.x + levelOffsetX,
        y: b.y + levelOffsetY,
        anim: null,
        squash: 0,
        enter: { t: -i * ENTER_STAGGER }
    }));
    player = {
        x: grid.player.x + levelOffsetX,
        y: grid.player.y + levelOffsetY,
        faceX: 0, // 朝向供绘制眼睛/帽檐，默认面朝下方
        faceY: 1,
        anim: null,
        squash: 0,
        enter: { t: -grid.boxes.length * ENTER_STAGGER }
    };
    pushes = 0;
    elapsed = 0;
    lastShownSec = -1;
    isPaused = false; // 新局/重开/换局复位暂停标记，避免上一局的暂停态卡住新局
    pauseScreenElement.style.display = 'none'; // 同步隐藏暂停面板（复位暂停标记时遮罩一并撤下）
    undoStack.length = 0;
    redoStack.length = 0; // 新局重做分支失效：清空重做栈
    deadCellSet = computeDeadCells(); // 新局重建静态死格集合（死格预警依据）
    confetti.length = 0;
    dustPool.clear(); // 归还全部尘土粒子（池对象保留复用）
    comboCount = 0; // 新局连击状态清零
    comboTimer = 0;
    floaters.length = 0; // 清空残留飘字
    goText = null; // 清空开工字幕（换局重开时不重复播"开工"，仅开始遮罩的启动入口播放）
    tenseFired = false; // 逼近纪录紧张音复位：新局可重新触发
    shake = 0;
    winRevealTimer = 0;
    hint = null; // 新局清空提示展示
    hintPath = null; // 新局清空解路径缓存
    hintPending = false; // 新局取消在途提示求解（回调经局代次校验自动丢弃）
    lastHintShown = '';
    lastRankShown = '';
    updateHintQuota(); // 新局按当前难度刷新提示次数配额
    hintsUsed = 0; // 新局提示使用计数归零
    undoUsed = false; // 新局撤销使用标记复位：sb_no_undo 成就重新可达成
    ambientDustReady = false; // 舞台浮尘待本局首个进行中帧重新布撒
    isNewRecord = false;
    bestPushes = readBest(currentDiffId(), idx + 1); // 纪录按 难度+关卡序号 分键读取
    bestRank = readRank(currentDiffId(), idx + 1); // 最佳评级按 难度+关卡序号 分键读取
    // 本局每日一题归属：开局时缓存当日身份，通关判定与落盘以开局时刻为准
    // （跨零点续玩不误记新一天；快照恢复路径会按存档归属覆写，见 applySokobanSnapshot）
    dailySessionKey = dailyKey();
    dailySessionIndex = dailyIndex();
    // BFS 求解初始棋面的最优推数作为评级基准（异步执行不阻塞开局渲染，
    // 回调校验局代次——换局/重开后旧结果作废）；解路径缓存保留在缓存表中，
    // 分发一律为副本（requestSolve 约定），评级基准与后续提示零延迟复用
    optimalPushes = 0; // 异步求解就绪前的兜底（0 = 未知，此间通关评级按 C）
    const gen = ++solveGen; // 捕获本局代次：回调时已换局则丢弃
    requestSolve(encodeBoard(), path => {
        if (gen !== solveGen) return; // 已换局/重开：过期结果丢弃
        optimalPushes = path ? path.length : 0;
    });
    const fromWon = state === 'won'; // 通关结算态换局需重新起播 BGM（进入 won 时已被 stop）；须在下方 state 转换前读取
    if (state !== 'ready') state = 'playing'; // 装载即入局：无论换关/重开/快照恢复均视为进行中（结算面板由本函数末尾收起）
    demoActive = false; // 换局/重开/快照恢复统一中断演示回放（若在演示中被触发）
    demoQueue = null;
    demoTimer = 0;
    demoWin = false; // 新局复位演示复现标记：结算面板回归常规成绩展示
    if (fromWon) SFX.bgm.start('sokoban'); // 新局沿用进行中 BGM，不因换局入口停留在静音态
    winScreenElement.style.display = 'none'; // 结算面板中切换关卡时同步收起结算遮罩
    refreshLayoutBadges(); // 关卡按钮角标随当前难度纪录刷新（换关/重开/初始化共用入口）
    refreshAllSLine(); // 全 S 挑战进度行随当前难度刷新
    updateHud();
}

/* ===================== 进度快照（管线 snap-common.js） ===================== */

/**
 * 组装当前局进度镜像为纯数据快照（仅含数值 / 字符串 / 数组 / 布尔，不含任何函数与 DOM
 * 引用，可安全 JSON 序列化）。仅在游戏进行中（含暂停中，state 为 playing）被管线调用。
 * 快照字段（首字段固定版本号 v，读取时不匹配立即视为无效）：
 *   v        快照格式版本，恒为 1
 *   level    关卡标识（LAYOUTS 的 id，恢复时据此切到对应关卡）
 *   diff     难度标识（DIFF_IDS 的 id，辅助规则与存档棋面绑定）
 *   boxes    全部箱子当前位置数组 [[x, y]...]（与解析顺序一一对应）
 *   player   管理员当前位置 [x, y]
 *   pushes   当前推数
 *   hints    本局提示使用计数（评级封顶依据，旧版快照无此键按 0 兜底）
 *   undo     本局是否已用撤销（sb_no_undo 成就依据，旧版快照无此键按 false 兜底）
 *   elapsed  本局已用时
 *   daily    本局每日一题归属日（跨天恢复续玩昨日局完成仍落昨日键）
 * @returns {object} 快照数据对象
 */
function buildSokobanSnapshot() {
    return {
        v: 1, // 结构版本号：读取时不匹配立即视为无效
        level: LAYOUTS[layoutIndex].id, // 关卡标识：恢复时据此切到对应关卡
        diff: currentDiffId(), // 难度标识：辅助规则不同，存档与难度绑定
        boxes: boxes.map(b => [b.x, b.y]), // 全部箱子当前位置（按解析顺序对应）
        player: [player.x, player.y], // 管理员当前位置
        pushes: pushes, // 当前推数
        hints: hintsUsed, // 本局提示使用计数：评级封顶依据，续玩接续防止刷新归零绕过封顶
        undo: undoUsed === true, // 本局是否已用撤销：成就判定依据，续玩接续防止刷新洗白
        elapsed: elapsed, // 本局已用时：续玩接续计时
        daily: dailySessionKey // 本局每日一题归属日：跨天恢复续玩昨日局完成仍落昨日键
    };
}

// 存取管线由共享库 snap-common.js 驱动：游戏进行中（含暂停中）写入镜像，
// 处于开始界面（未开始）或已通关时转为清除快照（快照只服务于未打完的局）；
// 组装意外与存储不可用（隐私模式 / 配额满）由管线整体 try/catch 静默，不影响游戏本体
const snapPipe = Snap.create({
    key: SAVE_KEY,
    canSave: () => state === 'playing',
    build: buildSokobanSnapshot,
    validate: validateSokobanSnapshot,
    apply: applySokobanSnapshot
});

/**
 * 清除进度快照存档（键 arcade_save_sokoban）：通关结算 / 手动重开 / 切换关卡时调用，
 * 避免下次进入页面误续玩一局已被废弃的棋局；存储不可用时静默跳过
 */
function clearSnapshot() {
    snapPipe.clear(); // 委托共享库管线：直写 removeRaw（存储受限时同样静默跳过）
}

/**
 * 校验进度快照逐字段（键 arcade_save_sokoban）：版本号 / 关卡与难度标识可解析 /
 * 箱子数量与该关卡一致 / 管理员与各箱子整数坐标且在棋盘界内 / 不落在墙体上 /
 * 箱子两两不重叠且管理员不与箱子重叠 / 推数为非负整数 / 用时（可选字段，旧版快照兼容）
 * 为非负有限数 / 提示计数（可选字段，旧版快照兼容）为非负整数 /
 * 撤销标记（可选字段，旧版快照兼容）为布尔。返回布尔风格：任一校验不通过返回 false，
 * 由快照管线（snap-common.js）统一清除快照并回退默认新开局流程，绝不因脏数据抛错。
 * @param {object} snap 待校验的快照对象（Arcade.loadJSON 产出，可能为任意脏数据）
 * @returns {boolean} 校验全部通过返回 true；任一不通过返回 false
 */
function validateSokobanSnapshot(snap) {
    // 版本号不符（损坏或未来格式）：立即弃用
    if (!snap || typeof snap !== 'object' || snap.v !== 1) return false;
    // 关卡标识：字符串且能在关卡表中找到对应项（恢复时据此切到该关卡）
    const li = typeof snap.level === 'string'
        ? LAYOUTS.findIndex(l => l.id === snap.level) : -1;
    if (li < 0) return false;
    // 难度标识：字符串且能在难度表中找到对应项（辅助规则与存档棋面绑定）
    const di = typeof snap.diff === 'string' ? DIFF_IDS.indexOf(snap.diff) : -1;
    if (di < 0) return false;
    // 按快照关卡重建墙体键集与期望箱数（与 loadLayout 同一套解析口径，居中偏移一致）
    const grid = buildGrid(LAYOUTS[li].rows);
    const ox = Math.floor((COLS - grid.w) / 2);
    const oy = Math.floor((ROWS - grid.h) / 2);
    const walls = new Set();
    for (const key of grid.walls) {
        const parts = key.split(',');
        walls.add((parseInt(parts[0], 10) + ox) + ',' + (parseInt(parts[1], 10) + oy));
    }
    const onWall = (x, y) => walls.has(x + ',' + y);
    // 箱子位置数组：数量必须与该关卡的箱数完全一致（按解析顺序一一对应）
    if (!Array.isArray(snap.boxes) || snap.boxes.length !== grid.boxes.length) return false;
    // 逐箱校验：整数坐标、在 9×11 界内、不落墙体、两两不重叠
    const seen = new Set();
    for (let i = 0; i < snap.boxes.length; i++) {
        const pos = snap.boxes[i];
        if (!Array.isArray(pos) || !Number.isInteger(pos[0]) || !Number.isInteger(pos[1])) return false;
        if (pos[0] < 0 || pos[1] < 0 || pos[0] >= COLS || pos[1] >= ROWS) return false;
        if (onWall(pos[0], pos[1])) return false;
        const key = pos[0] + ',' + pos[1];
        if (seen.has(key)) return false; // 两箱同格：非法棋面
        seen.add(key);
    }
    // 管理员校验：整数坐标、在界内、不落墙体、不与箱子重叠
    if (!Array.isArray(snap.player) || !Number.isInteger(snap.player[0]) || !Number.isInteger(snap.player[1])) return false;
    if (snap.player[0] < 0 || snap.player[1] < 0 || snap.player[0] >= COLS || snap.player[1] >= ROWS) return false;
    if (onWall(snap.player[0], snap.player[1])) return false;
    if (seen.has(snap.player[0] + ',' + snap.player[1])) return false;
    // 推数：非负整数
    if (!Number.isInteger(snap.pushes) || snap.pushes < 0) return false;
    // 用时：可选字段（旧版快照无此键，兼容按 0 起算），携带时必须为非负有限数
    if (snap.elapsed !== undefined && (!Number.isFinite(snap.elapsed) || snap.elapsed < 0)) return false;
    // 提示使用计数：可选字段（旧版快照无此键，兼容按 0 起算），携带时必须为非负整数
    if (snap.hints !== undefined && (!Number.isInteger(snap.hints) || snap.hints < 0)) return false;
    // 撤销使用标记：可选字段（旧版快照无此键，兼容按 false 起算），携带时必须为布尔
    if (snap.undo !== undefined && typeof snap.undo !== 'boolean') return false;
    return true;
}

/**
 * 将已通过校验的快照应用到运行状态：切到快照的关卡与难度，重新装载关卡后把
 * 箱子与管理员摆到快照局面并同步推数（关卡 / 难度切换含按钮高亮与选择持久化，
 * 与侧栏点击切换行为一致），返回 true 由调用方直接进入可玩状态。
 * @param {object} snap 已通过 validateSokobanSnapshot 校验的快照对象
 * @returns {boolean} 恒返回 true（应用成功；意外抛错由管线兜底弃档）
 */
function applySokobanSnapshot(snap) {
    // 关卡 / 难度标识已通过校验，此处按 id 重新定位（与校验期同一查找逻辑）
    const li = LAYOUTS.findIndex(l => l.id === snap.level);
    const di = DIFF_IDS.indexOf(snap.diff);
    // ---------- 切关卡 / 难度并恢复局面 ----------
    // 切到快照关卡（含按钮高亮与关卡选择持久化，与侧栏 selectLevel 行为一致）
    if (li !== layoutIndex) {
        layoutIndex = li;
        Arcade.saveRaw(LAYOUT_KEY, String(li));
        document.querySelectorAll('.layout-btn').forEach((b, i) => b.classList.toggle('active', i === li));
    }
    // 切到快照难度（含按钮高亮、难度选择持久化与辅助开关刷新；难度点击时序
    // 已收编共享库 bindDifficultyButtons，快照路径按 id 手动同步不走点击时序）
    if (di !== diffIndex) {
        diffIndex = di;
        Arcade.saveRaw(DIFF_KEY, String(di)); // 难度持久化：续玩恢复上次难度（隐私模式写失败静默，不影响本局恢复）
        document.querySelectorAll('.diff-btn').forEach((b, i) => b.classList.toggle('active', i === di));
        applyDifficultyUi(); // 大师难度：同步置灰侧栏撤销按钮
    }
    loadLayout(li); // 重新装载：复位全部局内状态并按快照关卡 / 难度刷新纪录显示
    // 把箱子与管理员摆到快照局面并同步推数（撤销栈清空：快照之前的历史不再可回退）
    for (let i = 0; i < boxes.length; i++) {
        boxes[i].x = snap.boxes[i][0];
        boxes[i].y = snap.boxes[i][1];
    }
    player.x = snap.player[0];
    player.y = snap.player[1];
    pushes = snap.pushes;
    // 恢复本局已用时（旧版快照无此键按 0 起算）：计时接续而非归零，堵住
    // "分段游玩把长局刷成短用时"的纪录漏洞
    elapsed = Number.isFinite(snap.elapsed) && snap.elapsed >= 0 ? snap.elapsed : 0;
    // 恢复本局提示使用计数（旧版快照无此键按 0 兜底）：续玩接续评级封顶依据，
    // 堵住分段游玩刷新归零配额、绕过评级封顶拿 S 的漏洞；进阶配额按恢复值重算
    hintsUsed = Number.isInteger(snap.hints) && snap.hints >= 0 ? snap.hints : 0;
    if (currentDiffId() === 'normal') hintLeft = Math.max(0, NORMAL_HINT_QUOTA - hintsUsed);
    // 恢复本局撤销使用标记（旧版快照无此键按 false 兜底）：续玩接续 sb_no_undo 判定
    undoUsed = snap.undo === true;
    // 本局每日一题归属覆写：新快照携带开局日，跨天恢复续玩昨日局完成落昨日键；
    // 旧版快照无此键（或脏数据）时不再笼统按当日归属——仅当恢复关卡恰为今日
    // 每日一题关卡（同题同局，通关落盘语义与当日直开一致）才保留 loadLayout 的
    // 当日身份，否则不按每日身份续：昨日每日局今日恢复不得误记为今日已完成
    if (typeof snap.daily === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(snap.daily)) {
        dailySessionKey = snap.daily;
        dailySessionIndex = hashStr(snap.daily) % LAYOUTS.length;
    } else if (layoutIndex !== dailyIndex()) {
        dailySessionKey = '';
        dailySessionIndex = -1; // -1 使通关落盘与结算每日标记的 layoutIndex 比对恒不命中
    }
    undoStack.length = 0;
    invalidateHint(); // 恢复的棋面与任何旧缓存无关：提示展示与解路径缓存作废
    // 按恢复后的棋面重新求解最优推数作为评级基准（loadLayout 请求的是初始棋面的解，
    // 已随棋面变动过期；旧结果经局代次校验自动丢弃）
    optimalPushes = 0;
    const gen = ++solveGen; // 捕获本局代次：恢复后再换局 / 重开则过期结果丢弃
    requestSolve(encodeBoard(), path => {
        if (gen !== solveGen) return; // 已换局 / 重开：过期结果丢弃
        optimalPushes = path ? path.length : 0;
    });
    updateHud(); // 推数等统计与恢复后的局面同步
    return true;
}

/**
 * 从 localStorage 读取进度快照并恢复续玩状态（键 arcade_save_sokoban，薄壳）：
 * 读取 → 校验 → 应用管线与失败清档兜底由共享库 snap-common.js 统一实现，
 * 快照合法并已恢复返回 true；无快照或快照非法返回 false（调用方回退默认新开局流程），
 * 绝不因脏数据抛错。
 * @returns {boolean} 快照合法并已恢复返回 true；无快照或快照非法返回 false
 */
function restoreSnapshot() {
    return snapPipe.restore();
}

/**
 * 侧栏关卡按钮点击：高亮切换、持久化选择并重开该关卡
 * @param {HTMLButtonElement} btn 被点击的关卡按钮（data-index 为关卡序号）
 */
function selectLevel(btn) {
    // 移除按钮焦点：否则游戏中误按 Enter 会再次触发换关，静默重置进行中棋局（与 startGame/restartLevel 同一防御惯例）
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    document.querySelectorAll('.layout-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    Arcade.saveRaw(LAYOUT_KEY, btn.dataset.index); // 隐私模式写失败静默，不影响本局关卡切换
    clearSnapshot(); // 切换关卡：旧关卡的进行中棋局被放弃，清除其进度快照
    SFX.sbLevel(); // 换关专属：木箱翻动摩擦双音（替代通用点击音，更具换关仪式感）
    loadLayout(parseInt(btn.dataset.index, 10));
}

/* 侧栏难度按钮收编共享库：blur→高亮→持久化（序号裸串）→点击音→onChange 统一时序，
 * 三档难度随时可切（棋面保留不重开）：辅助手段（提示配额/撤销开关）与新难度的
 * 纪录显示即时生效，不做对局锁定 */
const diffCtl = Arcade.bindDifficultyButtons({
    bar: document,
    btnSelector: '.diff-btn', // 本页难度按钮类名与库默认 .difficulty-btn 不同
    storageKey: DIFF_KEY,
    persist: 'index', // 存 DOM 序号裸串，兼容历史存档格式
    canPick(_btn, idx) { return idx !== diffIndex; }, // 复刻原实现"重复点击不响应"守卫：同档重选不发声不落盘
    onChange(_btn, idx) {
        diffIndex = idx;
        applyDifficultyUi(); // 撤销按钮置灰状态 + 提示配额按新难度即时刷新
        bestPushes = readBest(currentDiffId(), layoutIndex + 1); // 纪录随难度切换显示
        bestRank = readRank(currentDiffId(), layoutIndex + 1); // 最佳评级随难度切换显示
        updateHud();
    }
});

/* 侧栏与遮罩按钮接线：原 HTML 内联 onclick 收编为 JS 冒泡阶段监听，触发行为等价；
 * 关卡按钮 12 枚共用 selectLevel 一个入口，委托到容器按冒泡统一分发
 * （与难度按钮走共享库委托的口径一致），其余单按钮逐一绑定 */
layoutSelectElement.addEventListener('click', (e) => {
    const btn = e.target.closest('.layout-btn');
    if (btn) selectLevel(btn); // 命中按钮才走原选择流程，容器空白处点击不响应
});
startBtnElement.addEventListener('click', startGame); // 开始遮罩：进入对局
againBtnElement.addEventListener('click', restartLevel); // 结算遮罩：再来一局
nextBtnElement.addEventListener('click', gotoNextLevel); // 结算遮罩：下一关（末关通关后按钮禁用）
undoBtnElement.addEventListener('click', undoMove); // 侧栏撤销：大师难度置灰后 disabled 天然拦截点击
restartBtnElement.addEventListener('click', restartLevel); // 侧栏重开
demoBtnElement.addEventListener('click', startDemo); // 侧栏演示最佳解：随时可点，演示中再点即中断

/* 棋面指针输入（提案E+B）：click 点击相邻格移动 + 触屏滑动单步移动共用一套 Pointer Events。
 * 准入口径与键盘方向键一致：playing 且未暂停且非演示回放（demoActive 挡玩家输入）；
 * #game 样式已设 touch-action:none，触屏滑动不再触发页面滚动 */
let pointerStart = null; // 按下起点（含指针 id），抬起时按位移分流滑动/点击
canvas.addEventListener('pointerdown', e => {
    pointerStart = { x: e.clientX, y: e.clientY, id: e.pointerId };
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* 指针已释放等边缘场景：忽略，不影响移动 */ }
});
canvas.addEventListener('pointerup', e => {
    if (!pointerStart || e.pointerId !== pointerStart.id) return; // 非按下指针的抬起（多点触控第二指）：忽略
    const dx = e.clientX - pointerStart.x;
    const dy = e.clientY - pointerStart.y;
    pointerStart = null;
    if (state !== 'playing' || isPaused || demoActive) return; // 与键盘同一准入口径
    if (Math.hypot(dx, dy) >= 24) {
        // 滑动（提案B）：主轴方向单步走/推一步
        if (Math.abs(dx) >= Math.abs(dy)) tryMove(Math.sign(dx), 0);
        else tryMove(0, Math.sign(dy));
        return;
    }
    // 点击（提案E）：换算画布格子，与管理员正交相邻才移动（避免误触跨格瞬移）
    const cell = eventToCell(e);
    if (!cell) return; // 点击落在棋盘区外（信息条/画布边角）
    const cdx = cell.x - player.x;
    const cdy = cell.y - player.y;
    if (Math.abs(cdx) + Math.abs(cdy) === 1) tryMove(cdx, cdy); // 上/下/左/右相邻一格才响应
});

/**
 * 指针事件坐标 → 棋盘格坐标：#game 为 content-box（CSS 456×605 + 3px 边框），
 * getBoundingClientRect 含边框且随页尾 fitStage / 全屏等比缩放，先按显示宽/布局宽
 * 求缩放系数还原逻辑坐标再减边框与内边距，最后换算格号；越界返回 null
 * @param {PointerEvent} e 指针事件（取 clientX/clientY）
 * @returns {{x: number, y: number}|null} 棋盘内格坐标；棋盘区外为 null
 */
function eventToCell(e) {
    const rect = canvas.getBoundingClientRect();
    const scale = rect.width / canvas.offsetWidth; // 显示宽/布局宽（offsetWidth=462 含边框，与 CSS 等比缩放同步）
    const bx = (e.clientX - rect.left) / scale - 3; // 还原逻辑坐标并扣除 3px 边框 → 画布绘制坐标
    const by = (e.clientY - rect.top) / scale - 3;
    const col = Math.floor((bx - PAD) / CELL);
    const row = Math.floor((by - PAD) / CELL);
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return null;
    return { x: col, y: row };
}

/**
 * 开始游戏（开始遮罩按钮）：隐藏遮罩并进入 playing，开始计时
 */
function startGame() {
    // 移除按钮焦点，避免随后按空格/回车时误触发按钮
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    startScreenElement.style.display = 'none';
    state = 'playing';
    SFX.start();
    SFX.bgm.start('sokoban'); // 进入对局：起推箱子专属 BGM（通关时停止；中局重开时同名续播无缝衔接）
    goText = { t: 0 }; // 启动"开 工"金字开工字幕：本局的开幕仪式感
    SFX.sbGo(); // 仓库工号子三连低音：延迟起奏与通用 start 琶音错峰
}

/**
 * 重开当前关卡（结算面板"再来一局"与侧栏"重开"共用）：隐藏全部遮罩重新装载
 */
function restartLevel() {
    if (state === 'ready') return; // ready 态（开始遮罩未关）关卡已是初始态，重开无意义；若照常执行会隐藏开始遮罩，而 loadLayout 对 ready 态不转 playing，方向键/指针全被拒，形成无遮罩无提示的输入死局
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    startScreenElement.style.display = 'none';
    winScreenElement.style.display = 'none';
    clearSnapshot(); // 主动重开：放弃当前进度并清除快照
    loadLayout(layoutIndex);
    SFX.bgm.start('sokoban'); // 再来一局：起 BGM（同名在播则幂等续播，通关后的重开则从头新起）
}

/**
 * 结算面板"下一关"：跳转下一关卡重新装载（末关通关时按钮已禁用，此处守卫兜底）；
 * 复用侧栏换关流程 selectLevel：高亮迁移 / 持久化 / 清快照 / 翻关音 / loadLayout
 * （loadLayout 内自动收起结算面板，并将 won 态转为可游玩的 playing）
 */
function gotoNextLevel() {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (layoutIndex >= LAYOUTS.length - 1) return; // 末关无下一关
    const btn = document.querySelector('.layout-btn[data-index="' + (layoutIndex + 1) + '"]');
    if (btn) selectLevel(btn);
}

/**
 * 键盘快速换关（[ 上一关 / ] 下一关）：复用侧栏换关流程 selectLevel
 * （高亮迁移 / 持久化 / 清快照 / 翻关音 / loadLayout），首关按 [ / 末关按 ] 越界静默忽略
 * @param {number} delta 关卡偏移（+1 下一关 / -1 上一关）
 */
function switchLevel(delta) {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const target = layoutIndex + delta;
    if (target < 0 || target >= LAYOUTS.length) return; // 越界静默：不换关不发声
    const btn = document.querySelector('.layout-btn[data-index="' + target + '"]');
    if (btn) selectLevel(btn);
}

/* ===================== 侧栏增强件：关卡角标 / 全 S 进度行 / 箱子皮肤 ===================== */

/**
 * 刷新 42 枚关卡按钮角标：有纪录的按钮右上角展示「最佳评级·最少推数」
 * （评级色由样式表按 data-rank 接管），无纪录的按钮清除角标；
 * 按当前难度分键读取，换关/通关/难度切换后由各入口调用刷新
 */
function refreshLayoutBadges() {
    const diffId = DIFF_IDS[diffIndex];
    document.querySelectorAll('.layout-btn').forEach((btn, i) => {
        const num = i + 1;
        const best = readBest(diffId, num);
        if (best > 0) {
            const rank = readRank(diffId, num);
            btn.dataset.badge = (rank || '–') + '·' + best;
            btn.dataset.rank = rank;
        } else {
            delete btn.dataset.badge;
            delete btn.dataset.rank;
        }
    });
}

/**
 * 刷新全 S 挑战进度行：统计当前难度全部关卡中最佳评级为 S 的数量写入侧栏，
 * 集齐时追加「已集齐」尾注（专属成就与金光演出在 win 结算内另行触发）
 */
function refreshAllSLine() {
    if (!allSLineElement) return; // 元素缺失防御性跳过（保持旧版 HTML 兼容）
    const diffId = DIFF_IDS[diffIndex];
    let count = 0;
    for (let n = 1; n <= LAYOUTS.length; n++) {
        if (readRank(diffId, n) === 'S') count++;
    }
    allSLineElement.textContent = '全 S 挑战：' + count + ' / ' + LAYOUTS.length +
        (count === LAYOUTS.length ? ' · 已集齐！' : '');
}

/**
 * 恢复持久化的箱子皮肤选择（默认木箱）：存档值不在皮肤表内时兜底回默认，
 * 并同步按钮高亮态
 */
function loadSkin() {
    const saved = Arcade.loadRaw(KEYS.skin);
    if (SKIN_DEFS.some(s => s.id === saved)) skinId = saved;
    syncSkinUi();
}

/**
 * 同步皮肤按钮高亮态：按当前 skinId 点亮对应按钮（容器缺失防御性跳过）
 */
function syncSkinUi() {
    if (!skinSelectElement) return;
    skinSelectElement.querySelectorAll('.skin-btn').forEach(b =>
        b.classList.toggle('active', b.dataset.skin === skinId));
}

/**
 * 绑定皮肤按钮点击：切换 skinId、持久化并点亮按钮（纯外观切换，配选中音效；
 * 重复点击当前皮肤直接忽略，不刷音效）
 */
function bindSkinCtl() {
    if (!skinSelectElement) return;
    skinSelectElement.querySelectorAll('.skin-btn').forEach(b => {
        b.addEventListener('click', () => {
            if (!SKIN_DEFS.some(s => s.id === b.dataset.skin)) return; // 未知皮肤值防御性忽略
            if (skinId === b.dataset.skin) return;
            skinId = b.dataset.skin;
            Arcade.saveRaw(KEYS.skin, skinId); // 隐私模式写失败静默，不影响本局皮肤切换
            syncSkinUi();
            SFX.sbSelect();
        });
    });
}

/* 暂停引擎（共享库 pause-common.js）：守卫准入 → 写标志 → 遮罩显隐 → BGM 挂起/接续
 * → 暂停/恢复音效的公共序列下沉，本文件只注入差异件——playing 准入与暂停标志写入
 * （推箱子无拖拽手势与悬停高亮，无需收尾动作） */
const pausePipe = Pause.create({
    isPaused: () => isPaused,
    canToggle: () => state === 'playing' && !Ach.isOpen(), // ready/won 阶段无计时需求不响应暂停；成就墙打开中不生效，避免失焦自动暂停/遮罩点击与墙面叠加（键盘路径已有同款守卫）
    setPaused: (paused) => {
        isPaused = paused;
    },
    overlay: pauseScreenElement,
});
// 暂停面板按下即恢复收口共享库（Pause.bindOverlayResume，overlay 模式）：面板悬浮于
// 画布之上，在面板与画布区域按下即视为继续意图（按钮与页面其余区域不受影响）
Pause.bindOverlayResume(pausePipe, { overlay: pauseScreenElement, target: 'overlay' });

/**
 * 切换暂停状态（空格手动暂停/继续）：仅进行中的棋局可暂停（守卫见 pausePipe.canToggle）；
 * 回合制也需要暂停——用时统计（elapsed）参与评级与纪录，
 * 暂停期间 elapsed 累加一并冻结，保证切窗/挂机不会虚增用时、污染纪录公平性
 */
function togglePause() {
    pausePipe.toggle();
}

/* ===================== H 键提示求解器（推步最优 BFS · Blob 内联 Worker） ===================== */

/** Worker 求解器实例（Blob 内联，主线程零阻塞）；创建失败置 solverBroken 降级 */
let solverWorker = null;
/** 求解请求自增 id：Worker 响应按 id 路由到对应回调 */
let solveSeq = 0;
/** 在途求解请求表（id → 回调），Worker 回调按 id 路由到对应请求 */
const pendingSolves = new Map();
/** 求解结果缓存（棋面编码 → 最短推箱路径）：同一局面的重复求解零计算 */
const solveCache = new Map();
/** 在途求解合并表（棋面编码 → 等待回调队列）：并发同源请求共享一次计算 */
const inflightSolves = new Map();
/** Worker 创建失败降级标志：为 true 时所有求解请求直接回调空解，不卡游戏 */
let solverBroken = false;
/** 局代次：loadLayout 时 ++，求解回调比对丢弃换局/重开前的过期结果 */
let solveGen = 0;
/** 求解器用：四个推动方向 [dx, dy]（Worker 内自实现，不引用主线程闭包） */

/**
 * 使当前提示与解路径缓存失效：棋面发生任何变化（推箱/撤销/换关）后调用，
 * 避免展示与新局面不符的过期建议
 */
function invalidateHint() {
    hintPath = null;
    hint = null;
}

/**
 * 将当前棋面编码为缓存/路由键字符串：关卡标识前缀（id+序号，隔离不同关卡的墙与目标）
 * + 排序后的箱子格串 + 管理员格（管理员位置影响推箱可达性，必须入键）。
 * 同键必同题同局面，缓存与在途合并据此判定"同一初始局面"
 * @returns {string} 棋面编码
 */
function encodeBoard() {
    const boxKeys = boxes.map(b => b.x + ',' + b.y).sort();
    return LAYOUTS[layoutIndex].id + '@' + layoutIndex + '|' + boxKeys.join(';') + '|' + player.x + ',' + player.y;
}

/**
 * 打包当前局面为 Worker 求解输入（格子转一维下标，Set/数组均为纯数据可结构化克隆）：
 * @param {number} limit 搜索状态数上限
 * @returns {object} { w, h, walls, goals, boxes, player, arrows, ice, limit }
 *          （walls/goals/boxes/ice 为一维下标数组；arrows 为方向码表，0=普通格，
 *          1上/2下/3左/4右=单向地板允许走入的方向）
 */
function packProblem(limit) {
    const toIdx = (x, y) => y * COLS + x;
    const walls = [];
    for (const key of wallSet) {
        const parts = key.split(',');
        walls.push(toIdx(parseInt(parts[0], 10), parseInt(parts[1], 10)));
    }
    const arrows = new Array(COLS * ROWS).fill(0);
    for (const [key, dir] of tileArrow) {
        const parts = key.split(',');
        const code = dir[0] === 1 ? 4 : dir[0] === -1 ? 3 : dir[1] === -1 ? 1 : 2;
        arrows[toIdx(parseInt(parts[0], 10), parseInt(parts[1], 10))] = code;
    }
    const ice = [];
    for (const key of tileIce) {
        const parts = key.split(',');
        ice.push(toIdx(parseInt(parts[0], 10), parseInt(parts[1], 10)));
    }
    return {
        w: COLS,
        h: ROWS,
        walls: walls,
        goals: goals.map(g => toIdx(g.x, g.y)),
        boxes: boxes.map(b => toIdx(b.x, b.y)),
        player: toIdx(player.x, player.y),
        arrows: arrows,
        ice: ice,
        limit: limit
    };
}

/**
 * Worker 主体（toString 后注入 Blob 运行于子线程，禁止引用外部闭包变量）：
 * 收 init 消息取主线程下发的搜索上限，收 solve 消息执行推步最优 BFS 并回传 { id, path }。
 * BFS 逻辑：状态 = 排序箱子位集 + '|' + 管理员连通域最小格代表（同箱局同连通域视为同一
 * 状态，天然消除"推箱人绕路"的等价分支）；逐层扩展"某箱沿某方向推一格"的后继
 * （推箱人须经连通域抵达箱子背后格），抵达全箱入点局面后回溯得最短推箱序列。
 * 求解前先做静态死格剪枝：自目标点反向 BFS 标出全部"可被推至目标点"的格子
 * （反推忽略玩家可达性=乐观超集），推入死格的后继直接丢弃——剪枝只加速不减最优性
 * @param {Object} ctx Worker 全局 self（提供 onmessage / postMessage）；
 *          亦可注入 mock ctx（如 node 沙盒）用于直接驱动求解逻辑做单元验证
 */
function sokobanSolverMain(ctx) {
    let LIMIT = 500000; // init 下发的搜索上限（缺省兜底同主线程常量）
    const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]]; // 四个推动方向
    const DIR_CODES = [1, 2, 3, 4]; // 方向码：上/下/左/右（与 packProblem 编码一一对应）
    /**
     * 管理员从 from 出发的连通域：墙与箱子为障碍，返回可达一维格下标集合
     * @param {Set<number>} walls 墙体下标集
     * @param {Set<number>} bset 箱子下标集
     * @param {number} w 棋盘列数
     * @param {number} h 棋盘行数
     * @param {number} from 起点一维下标
     * @returns {Set<number>} 可达格集合
     */
    function reach(walls, bset, w, h, from, arrows) {
        const seen = new Set([from]);
        const queue = [from];
        let head = 0;
        while (head < queue.length) {
            const cur = queue[head++];
            const cx = cur % w;
            const cy = (cur - cx) / w;
            for (let di = 0; di < 4; di++) {
                const d = DIRS[di];
                const nx = cx + d[0];
                const ny = cy + d[1];
                if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                const k = ny * w + nx;
                if (seen.has(k) || walls.has(k) || bset.has(k)) continue;
                if (arrows[k] && arrows[k] !== DIR_CODES[di]) continue; // 单向地板方向不匹配：该边不可走
                seen.add(k);
                queue.push(k);
            }
        }
        return seen;
    }
    /**
     * 从 BFS 访问表回溯指定状态键的完整推箱路径，并反转为"从当前局面出发"的步序
     * @param {Map} visit BFS 访问表（键=状态键，值={ prev, bx, by, dx, dy } 或根为 null）
     * @param {string} s 目标状态键（全箱入点局面）
     * @returns {string[]} 最短路径 ["bx,by,dx,dy", ...]（推前箱格 + 推动方向）
     */
    function buildPath(visit, s) {
        const path = [];
        let cur = s;
        while (visit.get(cur)) {
            const info = visit.get(cur);
            path.push(info.bx + ',' + info.by + ',' + info.dx + ',' + info.dy);
            cur = info.prev;
        }
        path.reverse();
        return path;
    }
    /**
     * BFS 求解：从 start 局面到全箱入点的最短推箱序列
     * @param {object} p { w, h, walls, goals, boxes, player, limit }（一维下标数组）
     * @returns {string[]|null} 最短路径 ["bx,by,dx,dy", ...]（推前箱格 + 方向）；
     *          超出搜索上限或搜索耗尽无解时返回 null
     */
    function solve(p) {
        const w = p.w;
        const h = p.h;
        const walls = new Set(p.walls);
        const goals = new Set(p.goals);
        const cap = p.limit || LIMIT;
        // 新机制解析（与主线程 simulateSlide/enterAllowed 同规则）：arrows=单向地板方向码表、
        // iceSet=冰面格；任一存在即视为特殊关卡，跳过静态死格剪枝（滑行/方向约束使
        // "反推可达"模型失真，剪枝只加速不减最优性，跳过即安全）
        const arrows = p.arrows || [];
        const iceSet = new Set(p.ice || []);
        const hasSpecial = arrows.some(v => v) || iceSet.size > 0;
        // 通关局面判定：全部箱子都在目标点
        const isWin = list => {
            for (const b of list) if (!goals.has(b)) return false;
            return true;
        };
        const rootBoxes = p.boxes.slice().sort((a, b) => a - b); // 箱位集恒保持排序：位集键与增量替换都依赖有序
        if (isWin(rootBoxes)) return []; // 起始局面已通关：空路径（理论不可达，防御）
        // 静态死格剪枝预计算：自目标点反向反推推动，标记全部"可被推至目标点"的格子
        // （反推忽略玩家可达性属乐观超集，只加速不减推步最优性）；箱子被推入
        // 非 live 格的后继永无全箱归位可能，直接剪掉，大幅缩减 BFS 状态空间；
        // 特殊关卡（冰面/单向地板）跳过反推，全部格子放行
        const live = new Uint8Array(w * h);
        if (!hasSpecial) {
            const liveQueue = [];
            for (const g of goals) {
                live[g] = 1;
                liveQueue.push(g);
            }
            let liveHead = 0;
            while (liveHead < liveQueue.length) {
                const c = liveQueue[liveHead++];
                const cx = c % w;
                const cy = (c - cx) / w;
                for (const d of DIRS) {
                    // 反向一次推动：箱子自 t 格沿 -d 方向被推入 c 格，推箱人须站在再往前一格
                    const tx = cx + d[0];
                    const ty = cy + d[1];
                    if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
                    const tk = ty * w + tx;
                    if (walls.has(tk) || live[tk]) continue;
                    const px = cx + d[0] * 2;
                    const py = cy + d[1] * 2;
                    if (px < 0 || py < 0 || px >= w || py >= h) continue;
                    if (walls.has(py * w + px)) continue;
                    live[tk] = 1;
                    liveQueue.push(tk);
                }
            }
        } else {
            live.fill(1);
        }
        // 状态键 = 排序箱位集 + '|' + 管理员连通域最小格代表
        const stateKey = (list, rep) => list.join(',') + '|' + rep;
        const r0 = reach(walls, new Set(rootBoxes), w, h, p.player, arrows);
        let rep0 = -1;
        for (const c of r0) if (rep0 < 0 || c < rep0) rep0 = c;
        const rootKey = stateKey(rootBoxes, rep0);
        // 访问表兼作回溯（值 = { prev, bx, by, dx, dy }，根为 null）；
        // 入队集合与访问表分离：同层后继在扩展前先经 enqueued 去重，避免同状态重复入队
        const visit = new Map([[rootKey, null]]);
        const enqueued = new Set([rootKey]);
        let frontier = [{ key: rootKey, boxes: rootBoxes, rep: rep0 }];
        let expanded = 0;
        while (frontier.length > 0) {
            const next = [];
            for (const node of frontier) {
                if (++expanded > cap) return null; // 状态数超限：放弃求解防卡死
                const bset = new Set(node.boxes);
                const reachSet = reach(walls, bset, w, h, node.rep, arrows); // 本状态管理员的可达域
                // 枚举每箱 × 四方向的合法推动：箱子去向格须空（且单向地板方向匹配），管理员须能抵达箱子背后格
                for (let bi = 0; bi < node.boxes.length; bi++) {
                    const b = node.boxes[bi];
                    const bx = b % w;
                    const by = (b - bx) / w;
                    for (let di = 0; di < 4; di++) {
                        const d = DIRS[di];
                        const tx = bx + d[0];
                        const ty = by + d[1]; // 箱子去向格
                        if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
                        const tk = ty * w + tx;
                        if (walls.has(tk) || bset.has(tk)) continue;
                        if (arrows[tk] && arrows[tk] !== DIR_CODES[di]) continue; // 单向地板方向不匹配：不可推入
                        if (!live[tk]) continue; // 静态死格剪枝：推入即永不可达目标点，剪掉该后继
                        const px = bx - d[0];
                        const py = by - d[1]; // 推箱人站位格（箱子背后）
                        if (px < 0 || py < 0 || px >= w || py >= h) continue;
                        const pk = py * w + px;
                        if (walls.has(pk) || bset.has(pk) || !reachSet.has(pk)) continue;
                        // 冰面滑行：推入 tk 后沿 d 逐格滑到最终停驻格（普通地板/单向格即 tk 本身；
                        // 前方墙/箱或单向地板方向不匹配则停在当前冰格），与主线程 simulateSlide 同规则
                        let fk = tk;
                        while (iceSet.has(fk)) {
                            const fx = fk % w;
                            const fy = (fk - fx) / w;
                            const nx2 = fx + d[0];
                            const ny2 = fy + d[1];
                            if (nx2 < 0 || ny2 < 0 || nx2 >= w || ny2 >= h) break;
                            const nk2 = ny2 * w + nx2;
                            if (walls.has(nk2) || bset.has(nk2)) break; // 前方墙/箱：停在当前冰格
                            if (arrows[nk2] && arrows[nk2] !== DIR_CODES[di]) break; // 前方单向地板不匹配：停在当前冰格
                            fk = nk2;
                            if (!iceSet.has(fk)) break; // 滑入非冰格：进入并停
                        }
                        // 推后箱位集：替换该箱为滑行终格后重新排序（位集键依赖有序）
                        const nb = node.boxes.slice();
                        nb[bi] = fk;
                        nb.sort((a, b2) => a - b2);
                        // 推完管理员站在原箱位：算新连通域代表，得到后继状态键
                        const nr = reach(walls, new Set(nb), w, h, b, arrows);
                        let nrep = -1;
                        for (const c of nr) if (nrep < 0 || c < nrep) nrep = c;
                        const key = stateKey(nb, nrep);
                        if (enqueued.has(key)) continue; // 已入队/已访问：跳过
                        enqueued.add(key);
                        visit.set(key, { prev: node.key, bx, by, dx: d[0], dy: d[1] });
                        if (isWin(nb)) return buildPath(visit, key); // 全箱入点：回溯得最短路径
                        next.push({ key, boxes: nb, rep: nrep });
                    }
                }
            }
            frontier = next;
        }
        return null; // 搜索耗尽仍无解（内置关卡均可解，此处为兜底防护）
    }
    ctx.onmessage = e => {
        const m = e.data;
        if (m.type === 'init') { LIMIT = m.limit; return; } // 主线程下发搜索上限
        if (m.type === 'solve') ctx.postMessage({ id: m.id, path: solve(m.start) });
    };
}

/**
 * 惰性创建 Blob 内联 Worker：将 sokobanSolverMain 函数源码注入 Blob 起子线程
 * （单文件自包含，file:// 协议下亦可运行），并下发 init 消息同步搜索上限；
 * 创建失败（如极端环境不支持 Worker）或运行期出错（onerror）均置 solverBroken
 * 走降级路径，不阻塞游戏
 * @returns {Worker|null} 可用的 Worker 实例；不可用时返回 null
 */
function ensureSolver() {
    if (solverWorker || solverBroken) return solverWorker;
    try {
        const blob = new Blob(['(' + sokobanSolverMain.toString() + ')(self);'], { type: 'application/javascript' });
        solverWorker = new Worker(URL.createObjectURL(blob));
        // init 下发搜索上限：Worker 侧仅此一份定义（主线程常量为单一来源）
        solverWorker.postMessage({ type: 'init', limit: HINT_SEARCH_LIMIT });
        solverWorker.onmessage = e => {
            const cb = pendingSolves.get(e.data.id);
            if (!cb) return; // 无对应请求（过期响应竞态防御）：丢弃
            pendingSolves.delete(e.data.id);
            cb(e.data.path);
        };
        // 运行期错误兜底（线程内脚本异常等）：与创建失败同样永久降级——
        // 在途请求逐个以 null 回调（包装回调会向 inflight 等待队列群发空解，
        // 评级兜底 C / 提示拒绝求解），随后清空两张请求表、复位提示
        // 在途标记（避免 H 键被永久锁死），置 broken 并释放 Worker 引用，
        // 后续求解请求直接同步回调空解，不再尝试重建
        solverWorker.onerror = () => {
            for (const cb of pendingSolves.values()) cb(null);
            pendingSolves.clear();
            inflightSolves.clear();
            hintPending = false;
            solverBroken = true; // Worker 运行期出错：求解功能降级，不阻塞游戏
            solverWorker = null;
        };
    } catch (e) {
        solverBroken = true; // Worker 不可用：求解功能降级，不阻塞游戏
    }
    return solverWorker;
}

/**
 * 异步请求一次 BFS 求解（主线程零阻塞，结果零浪费），按三态分派：
 * ① 缓存命中——同步回调既有解，零计算零等待（开局评级基准即刻可用、
 *    提示回走的中间局面顺带命中）；
 * ② 在途合并——同局面并发请求挂入等待队列，共享一次 Worker 计算；
 * ③ 未命中——发往 Worker，结果回填缓存后群发全部等待回调。
 * 仅缓存有效解（null 不缓存），保证失败后重试仍会真正求解；
 * Worker 不可用时立即以 null 回调（评级兜底 C / 提示拒绝求解）
 * @param {string} start 起始局面编码（encodeBoard 产物，缓存与在途合并的路由键）
 * @param {Function} cb 回调 (path: string[]|null)，path 为最短推箱路径或 null（失败/降级）
 */
function requestSolve(start, cb) {
    const cached = solveCache.get(start);
    if (cached) { cb(cached.slice()); return; } // 缓存命中：同步回调分发副本（提示会 shift 消费，缓存本体绝不外借引用）
    const waiting = inflightSolves.get(start);
    if (waiting) { waiting.push(cb); return; } // 在途合并：挂入队列共享既有的那次求解
    const w = ensureSolver();
    if (!w) { cb(null); return; } // 降级：直接回调空解
    inflightSolves.set(start, [cb]); // 本请求为该局面的首个求解者，建立等待队列
    const id = ++solveSeq;
    pendingSolves.set(id, path => {
        const queue = inflightSolves.get(start); // 取出全部等待方后群发同一份结果
        inflightSolves.delete(start);
        if (path && solveCache.size < SOLVE_CACHE_LIMIT) solveCache.set(start, path);
        for (const fn of queue) fn(path ? path.slice() : null); // 群发副本：各等待方各持独立引用，shift 互不影响且不改写缓存
    });
    w.postMessage({ type: 'solve', id, start: packProblem(HINT_SEARCH_LIMIT) });
}

/**
 * 请求一次 H 键提示（按难度差异化）：
 * 大师禁用或配额用尽 → 钝响 + 轻震拒绝；提示展示中重复按 → 仅刷新时长不扣次数；
 * 解缓存可用 → 同步取下一步；否则异步求解（在途重复按静默等待），
 * 回调经局代次 + 棋面编码双校验丢弃过期结果后再展示
 */
function requestHint() {
    if (state !== 'playing' || isPaused) return;
    const diff = currentDiffId();
    if (diff === 'hard' || hintLeft <= 0) {
        SFX.sbBlock(); // 大师禁用 / 配额用尽：钝响 + 轻震反馈
        shake = SHAKE_TIME;
        return;
    }
    // 当前提示仍在展示：推荐步骤尚未执行，刷新展示时长即可，不重复扣次数
    if (hint) {
        hint.t = 0;
        SFX.sbHint();
        return;
    }
    if (hintPath && hintPath.length > 0) { showHintStep(hintPath.shift(), diff); return; } // 缓存命中：同步取下一步（shift 耗尽后的空数组仍为真值，必须查长度，否则 step 为 undefined 抛 TypeError）
    if (hintPending) return; // 求解在途：重复按键静默等待回调
    const start = encodeBoard(); // 快照当前棋面：回调时比对是否已变动
    const gen = solveGen; // 捕获当前局代次：回调时已换关/重开则丢弃
    hintPending = true;
    requestSolve(start, path => {
        hintPending = false;
        if (gen !== solveGen) return; // 请求后已换关/重开：过期结果丢弃
        if (state !== 'playing' || isPaused) return;
        if (encodeBoard() !== start) return; // 棋面已变动：丢弃（可再按 H 重新求解）
        if (!path || path.length === 0) { SFX.sbBlock(); return; } // 求解失败：钝响提示
        hintPath = path;
        showHintStep(hintPath.shift(), diff);
    });
}

/**
 * 展示一步提示：按步序定位推荐箱子，高亮推动方向并扣减配额
 * （解缓存命中与异步求解回调两条路径共用的展示逻辑）
 * @param {string} step 解路径中的一步 "bx,by,dx,dy"（推前箱格 + 推动方向）
 * @param {string} diff 当前难度 id（进阶难度消耗提示配额）
 */
function showHintStep(step, diff) {
    const parts = step.split(',');
    const box = boxAt(parseInt(parts[0], 10), parseInt(parts[1], 10));
    if (!box) { hintPath = null; return; } // 缓存与棋面不同步（invalidateHint 已兜底，防御）：重建缓存
    hint = { box, dx: parseInt(parts[2], 10), dy: parseInt(parts[3], 10), t: 0 };
    hintsUsed++; // 评级封顶依据：本局已展示的新提示数（重复按 H 刷新不计数）
    if (diff === 'normal') {
        hintLeft--; // 进阶难度消耗配额并同步侧栏显示
        updateHud();
    }
    SFX.sbHint();
}

/* ===================== 特效系统 ===================== */

/**
 * 撒下通关金纸屑：从棋盘顶部一排随机位置生成 CONFETTI_COUNT 片彩色纸屑
 */
function spawnConfetti() {
    // 演出强度门控（confetti 为自绘数组，绕过 FX.Pool，须手动接档）：
    // 精简档不发纸屑（与全局"关闭全部演出"语义对齐）；标准档数量减半
    if (FX.getFxLevel() === 0) return;
    // prefers-reduced-motion：纸屑为纯装饰演出，数量减半降低动态密度
    const count = (FX.prefersReduced || FX.getFxLevel() === 1) ? Math.ceil(CONFETTI_COUNT / 2) : CONFETTI_COUNT;
    for (let i = 0; i < count; i++) {
        confetti.push({
            x: PAD + Math.random() * BOARD_W,
            y: -10 - Math.random() * 80, // 顶部上方错开出片高度，形成先后飘落
            vx: (Math.random() - 0.5) * 30,
            vy: 40 + Math.random() * 60,
            rot: Math.random() * Math.PI * 2,
            vr: (Math.random() - 0.5) * 6,
            w: 4 + Math.random() * 5,
            h: 6 + Math.random() * 8,
            color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
            sway: Math.random() * Math.PI * 2 // 左右摇摆相位
        });
    }
}

/**
 * 推箱扬尘：箱子被推动落位瞬间，从箱子底边两角左右交替迸出一撮暖灰尘土，
 * 微微上抛后被重力拉回，营造箱子挪动的重量感
 * @param {number} cx 箱子新位置的格坐标 x
 * @param {number} cy 箱子新位置的格坐标 y
 */
function spawnDust(cx, cy) {
    const px = PAD + cx * CELL;
    const bottom = PAD + cy * CELL + CELL - 4; // 底边略上，避免穿入墙体
    const left = px + 6;
    const right = px + CELL - 6;
    for (let i = 0; i < DUST_COUNT; i++) {
        const fromLeft = i % 2 === 0; // 左右交替迸出，视觉更均衡
        const d = dustPool.obtain(); // 从池中取粒子（满员自动征用最旧，演出永不断流）
        d.x = fromLeft ? left + Math.random() * 14 : right - Math.random() * 14;
        d.y = bottom - Math.random() * 6;
        d.vx = (fromLeft ? -1 : 1) * (30 + Math.random() * 60); // 向外侧抛射
        d.vy = -(20 + Math.random() * 55); // 微微上抛，随后被重力拉回
        d.r = 2 + Math.random() * 2.5;
        d.life = DUST_LIFE * (0.7 + Math.random() * 0.5);
    }
}

/**
 * 推进全部特效计时器（rAF 每帧调用，won 状态下演出仍需更新）：
 * 实体入场浮现 / 移动补间 / 落位挤压回弹 / 推箱尘土粒子 / H 键提示倒计时 /
 * 金纸屑飘落 / 画面震动 / 连击窗口倒计时 / 飘字推进 / 开工字幕推进 /
 * 舞台浮尘循环 / 用时累计 / 通关面板延迟显示
 * @param {number} dt 距上帧的秒数
 */
function updateEffects(dt) {
    // 逐实体推进三类动画：入场浮现（箱子与管理员共用）/ 移动补间 / 挤压回弹。
    // squash 为强度标量：1=刚落位满强度，随时间线性回落到 0；绘制按轴
    // （本帧位移方向）取压扁/压窄形变，天然支持撤销路径的复用
    const entities = boxes.concat([player]);
    for (const e of entities) {
        if (e.enter) {
            e.enter.t += dt;
            if (e.enter.t >= ENTER_DUR) e.enter = null;
        }
        if (e.anim) {
            e.anim.t += dt;
            if (e.anim.t >= MOVE_DUR) e.anim = null; // 补间完成：清理动画数据
        }
        if (e.squash > 0) {
            e.squash -= dt / SQUASH_DUR; // 强度随时间线性回落
            if (e.squash <= 0) e.squash = 0;
        }
        if (e.deadGlow > 0) {
            e.deadGlow = Math.max(0, e.deadGlow - dt); // 死格预警红光随时间渐灭
        }
    }
    // 尘土粒子推进：池活跃区正向遍历，重力下坠 + 水平空气阻力衰减，sweep 回收死粒零分配
    for (let i = 0; i < dustPool.n; i++) {
        const d = dustPool.items[i];
        d.life -= dt;
        d.vy += DUST_GRAVITY * dt;
        d.vx *= 1 - 2.5 * dt; // 空气阻力：水平速度指数衰减
        d.x += d.vx * dt;
        d.y += d.vy * dt;
    }
    dustPool.sweep();
    // H 键提示展示倒计时：到时自动熄灭（棋面变动会经 invalidateHint 提前清除）
    if (hint) {
        hint.t += dt;
        if (hint.t >= HINT_DUR) hint = null;
    }
    // 金纸屑：缓慢下落 + 左右摇摆 + 旋转，落出画布底部即移除
    for (let i = confetti.length - 1; i >= 0; i--) {
        const c = confetti[i];
        c.vy = Math.min(c.vy + CONFETTI_GRAVITY * dt, CONFETTI_MAX_SPEED);
        c.sway += dt * 2.2;
        c.x += (c.vx + Math.sin(c.sway) * 26) * dt;
        c.y += c.vy * dt;
        c.rot += c.vr * dt;
        if (c.y > viewH + 20) confetti.splice(i, 1);
    }
    // 画面震动衰减
    if (shake > 0) shake -= dt;
    // 连击窗口倒计时：归零断链清零计数（撤销已在 undoMove 内即时清零）
    if (comboTimer > 0) {
        comboTimer -= dt;
        if (comboTimer <= 0) {
            comboTimer = 0;
            comboCount = 0;
        }
    }
    // 飘字推进：上浮 + 寿命衰减，到时移除
    for (let i = floaters.length - 1; i >= 0; i--) {
        floaters[i].t += dt;
        if (floaters[i].t >= floaters[i].dur) floaters.splice(i, 1);
    }
    // 开工字幕推进：到时收幕移除
    if (goText) {
        goText.t += dt;
        if (goText.t >= GO_DUR) goText = null;
    }
    // 舞台浮尘：首帧惰性生成（此时画布尺寸已就绪），此后持续上浮循环；
    // prefers-reduced-motion：纯氛围微尘无功能性作用，整体跳过生成
    if (!ambientDustReady) {
        ambientDustReady = true;
        if (!FX.prefersReduced) {
            for (let i = 0; i < AMBIENT_DUST_COUNT; i++) {
                ambientDust.push({
                    x: Math.random() * viewW,
                    y: Math.random() * viewH,
                    r: 0.8 + Math.random() * 1.7, // 半径 0.8~2.5px 的微尘颗粒
                    spd: 6 + Math.random() * 10, // 上浮速度 6~16 px/s
                    phase: Math.random() * Math.PI * 2 // 横摆正弦相位
                });
            }
        }
    }
    for (const d of ambientDust) {
        d.y -= d.spd * dt; // 缓缓上浮
        d.phase += dt;
        d.x += Math.sin(d.phase * 1.3) * 6 * dt; // 轻微正弦横摆
        if (d.y < -4) {
            // 飘出顶部：回绕到底部随机位置，形成永续循环
            d.y = viewH + 4;
            d.x = Math.random() * viewW;
        }
    }
    // 用时累计（仅进行中且未暂停且成就墙未打开且非演示回放；rAF 后台暂停 + dt 封顶 + isPaused 门控，
    // 手动暂停/失焦暂停/切后台/看成就墙均不会虚增用时——推箱的计时同样要求公平；演示观演不计本人用时）
    if (state === 'playing' && !isPaused && !Ach.isOpen() && !demoActive) {
        elapsed += dt;
        const sec = Math.floor(elapsed);
        if (sec !== lastShownSec) {
            lastShownSec = sec;
            timeElement.textContent = formatTime(elapsed);
        }
    }
    // 通关面板延迟显示：倒计时结束后填充数据并弹出
    if (winRevealTimer > 0) {
        winRevealTimer -= dt;
        if (winRevealTimer <= 0) {
            winRevealTimer = 0;
            animateCountUp(finalMovesElement, pushes, v => String(v)); // 推数滚动落定
            animateCountUp(finalTimeElement, elapsed, formatTime);    // 用时滚动落定
            if (demoWin) {
                // 演示复现结算：成绩行全部不展示，徽章以金星沿用 S 级金光标注"最佳解复现"
                newRecordElement.style.display = 'none';
                dailyDoneElement.style.display = 'none';
                achUnlockedElement.style.display = 'none';
                winWasteElement.style.display = 'none'; // 演示复现不计成绩，浪费推数行一并隐藏
                winRankElement.textContent = '★';
                winRankElement.className = 'rank-badge rank-s';
                winRankDescElement.textContent = optimalPushes > 0
                    ? '最佳解复现 · ' + pushes + ' 推（BFS 最优 ' + optimalPushes + '）· 不计成绩'
                    : '最佳解复现 · 不计成绩';
            } else {
                newRecordElement.style.display = isNewRecord ? 'block' : 'none';
                // 每日一题完成标记：本局归属日关卡的玩家通关在结算面板点亮（与落盘判定同一归属）；
                // 本次推数压线完美线或当日已亮完美线时追加「✦完美线」标识
                dailyDoneElement.style.display = layoutIndex === dailySessionIndex ? 'block' : 'none';
                if (layoutIndex === dailySessionIndex) {
                    dailyDoneElement.textContent = readDailyRecord(dailySessionKey).x === 1 || isDailyPerfect(pushes, layoutIndex)
                        ? '今日一题完成 · ✦完美线'
                        : '今日一题完成';
                }
                // 成就解锁提示：本次通关有新成就时绿色展示成就名（顿号连接多个）
                if (freshAchievements.length > 0) {
                    const names = freshAchievements.map(id => {
                        const meta = SOKOBAN_ACHIEVEMENTS.find(a => a.id === id);
                        return meta ? meta.name : id;
                    }).join('、');
                    achUnlockedElement.textContent = '成就解锁：' + names;
                    achUnlockedElement.style.display = 'block';
                } else {
                    achUnlockedElement.style.display = 'none';
                }
                // 评级徽章：大字评级 + 分级配色 class；副标题展示评级依据（推数比率 + 提示封顶）
                winRankElement.textContent = currentRank;
                winRankElement.className = 'rank-badge rank-' + currentRank.toLowerCase();
                winRankDescElement.textContent = optimalPushes > 0
                    ? '推数 ' + pushes + ' / 最优 ' + optimalPushes + ' · 提示 ' + hintsUsed + ' 次'
                    : '提示 ' + hintsUsed + ' 次';
                // 浪费推数：推数与 BFS 最优推数的差值；optimalPushes=0 表示求解降级/失败无从比较，整行隐藏
                if (optimalPushes > 0) {
                    const waste = pushes - optimalPushes;
                    winWasteElement.textContent = waste === 0 ? '已达最优推数！' : '比最优多 ' + waste + ' 推';
                    winWasteElement.style.display = 'block';
                } else {
                    winWasteElement.style.display = 'none';
                }
                if (currentRank === 'S') SFX.sbRankS(); // S 级专属：评级揭晓时刻的华丽琶音
            }
            winScreenElement.style.display = 'block';
        }
    }
}

/**
 * 数字滚动动画：让数值从 0 以 ease-out 曲线滚升到目标值（结算面板推数/用时专用）
 * @param {HTMLElement} el 目标文本元素
 * @param {number} target 目标数值
 * @param {function(number): string} format 数值格式化函数（推数直接转字符串、用时格式化为 mm:ss）
 */
function animateCountUp(el, target, format) {
    const DURATION = 600; // 滚动总时长（毫秒）
    const start = performance.now();
    /**
     * 单帧滚动：按 ease-out cubic 插值刷新文本，未到终点则继续下一帧
     * @param {number} now 当前帧时间戳（毫秒）
     */
    function tick(now) {
        const k = Math.min(1, (now - start) / DURATION);
        const eased = 1 - Math.pow(1 - k, 3); // ease-out cubic：先快后慢落定
        el.textContent = format(Math.round(target * eased));
        if (k < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
}

/**
 * 将秒数格式化为 mm:ss
 * @param {number} s 总秒数
 * @returns {string} "分:秒" 两位补零字符串
 */
function formatTime(s) {
    const m = Math.floor(s / 60);
    const r = Math.floor(s % 60);
    return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
}

/* ===================== 绘制 ===================== */

/** 难度中文名（信息条副行展示用，下标对应 DIFF_IDS） */
const DIFF_NAMES = ['新手', '进阶', '大师'];

/**
 * 圆角矩形路径（只建路径不填充/描边，由调用方决定后续操作）
 * @param {number} x 左上角 x
 * @param {number} y 左上角 y
 * @param {number} w 宽
 * @param {number} h 高
 * @param {number} r 圆角半径
 */
function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

/**
 * 取实体（箱子/管理员）的当前视觉格坐标：移动补间进行中按 ease-out 插值，
 * 否则即逻辑坐标
 * @param {object} e 目标实体
 * @returns {{x: number, y: number}} 视觉格坐标（浮点）
 */
function pieceDrawPos(e) {
    if (!e.anim) return { x: e.x, y: e.y };
    const k = Math.min(e.anim.t / MOVE_DUR, 1);
    const eased = 1 - (1 - k) * (1 - k); // ease-out：起步快收尾缓
    return {
        x: e.anim.fx + (e.x - e.anim.fx) * eased,
        y: e.anim.fy + (e.y - e.anim.fy) * eased
    };
}

/**
 * 绘制棋盘层：地板双色棋盘格 / 砖墙 / 目标点琥珀菱形呼吸微光。
 * 入场浮现期间棋盘静态呈现（实体层负责各自的浮现动画）
 * @param {number} timeSec 累计时间（秒），驱动目标点呼吸相位
 */
function drawBoard(timeSec) {
    for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
            const px = PAD + x * CELL;
            const py = PAD + y * CELL;
            if (wallSet.has(x + ',' + y)) {
                // 砖墙：深褐底 + 顶部受光带 + 按 (x,y) 确定性微调亮度制造砖块错落感
                const tone = ((x * 7 + y * 13) % 3) * 0.03;
                ctx.fillStyle = 'rgb(' + Math.round(88 + tone * 255) + ',' + Math.round(66 + tone * 255) + ',' + Math.round(44 + tone * 200) + ')';
                ctx.fillRect(px, py, CELL, CELL);
                ctx.fillStyle = 'rgba(255,220,150,0.12)'; // 顶部受光带
                ctx.fillRect(px, py, CELL, 5);
                ctx.fillStyle = 'rgba(0,0,0,0.22)'; // 底部落影带
                ctx.fillRect(px, py + CELL - 4, CELL, 4);
                ctx.strokeStyle = '#171009'; // 砖缝描边
                ctx.lineWidth = 1;
                ctx.strokeRect(px + 0.5, py + 0.5, CELL - 1, CELL - 1);
            } else {
                // 地板：深褐双色棋盘格（奇偶交错），暖色仓库地坪质感
                ctx.fillStyle = (x + y) % 2 === 0 ? '#2a2016' : '#251b12';
                ctx.fillRect(px, py, CELL, CELL);
                const key = x + ',' + y;
                if (tileIce.has(key)) {
                    // 冰面：冷青底色叠加斜向高光条纹（角度固定，确定性绘制）
                    ctx.fillStyle = 'rgba(120,210,240,0.30)';
                    ctx.fillRect(px, py, CELL, CELL);
                    ctx.strokeStyle = 'rgba(216,243,255,0.35)';
                    ctx.lineWidth = 2;
                    for (let s = -1; s < 3; s++) {
                        ctx.beginPath();
                        ctx.moveTo(px + s * 16 + 4, py + CELL);
                        ctx.lineTo(px + s * 16 + 4 + CELL - 8, py);
                        ctx.stroke();
                    }
                    ctx.strokeStyle = 'rgba(216,243,255,0.55)'; // 冰面边缘薄冰棱
                    ctx.lineWidth = 1;
                    ctx.strokeRect(px + 1.5, py + 1.5, CELL - 3, CELL - 3);
                }
                const arr = tileArrow.get(key);
                if (arr) {
                    // 单向地板：磨砂垫底 + 琥珀箭头（与目标点同色系，指向唯一允许走入的方向）
                    ctx.fillStyle = 'rgba(255,168,64,0.14)';
                    ctx.fillRect(px, py, CELL, CELL);
                    const cx2 = px + CELL / 2;
                    const cy2 = py + CELL / 2;
                    ctx.strokeStyle = 'rgba(255,168,64,0.9)';
                    ctx.lineWidth = 3;
                    ctx.lineCap = 'round';
                    ctx.lineJoin = 'round';
                    ctx.beginPath();
                    if (arr[0] === -1) { // ←
                        ctx.moveTo(cx2 + 10, cy2 - 9);
                        ctx.lineTo(cx2 - 10, cy2);
                        ctx.lineTo(cx2 + 10, cy2 + 9);
                    } else if (arr[0] === 1) { // →
                        ctx.moveTo(cx2 - 10, cy2 - 9);
                        ctx.lineTo(cx2 + 10, cy2);
                        ctx.lineTo(cx2 - 10, cy2 + 9);
                    } else if (arr[1] === -1) { // ↑
                        ctx.moveTo(cx2 - 9, cy2 + 10);
                        ctx.lineTo(cx2, cy2 - 10);
                        ctx.lineTo(cx2 + 9, cy2 + 10);
                    } else { // ↓
                        ctx.moveTo(cx2 - 9, cy2 - 10);
                        ctx.lineTo(cx2, cy2 + 10);
                        ctx.lineTo(cx2 + 9, cy2 - 10);
                    }
                    ctx.stroke();
                    ctx.lineCap = 'butt';
                }
            }
        }
    }
    // 目标点：琥珀菱形标记 + 呼吸微光（光晕强度随正弦呼吸起伏）
    for (const g of goals) {
        const px = PAD + g.x * CELL + CELL / 2;
        const py = PAD + g.y * CELL + CELL / 2;
        const pulse = 0.5 + 0.5 * Math.sin(timeSec * 2.4);
        // 呼吸微光：两层半透明圆由内向外减弱
        ctx.fillStyle = 'rgba(255,210,62,' + (0.10 + 0.10 * pulse).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(px, py, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,210,62,' + (0.16 + 0.14 * pulse).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(px, py, 11, 0, Math.PI * 2);
        ctx.fill();
        // 菱形标记：细线描边 + 中心小点
        ctx.strokeStyle = 'rgba(255,210,62,0.85)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(px, py - 8);
        ctx.lineTo(px + 8, py);
        ctx.lineTo(px, py + 8);
        ctx.lineTo(px - 8, py);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,210,62,' + (0.5 + 0.3 * pulse).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(px, py, 2.2, 0, Math.PI * 2);
        ctx.fill();
    }
}

/**
 * 绘制木箱：木色渐变箱体 + 横板缝 + 交叉斜撑 + 四角铆钉；
 * 停在目标点时整体镀金并带柔光；移动补间 / 挤压回弹 / 入场浮现全部生效
 * @param {object} b 目标箱子
 */
function drawBox(b) {
    const pos = pieceDrawPos(b);
    let alpha = 1;
    let rise = 0;
    if (b.enter) {
        if (b.enter.t < 0) return; // 错峰等待：尚未登场
        alpha = Math.min(b.enter.t / ENTER_DUR, 1);
        rise = (1 - alpha) * 10; // 浮现：自下方 10px 升起
    }
    const onGoal = isGoal(b.x, b.y);
    const cx = PAD + pos.x * CELL + CELL / 2;
    const cy = PAD + pos.y * CELL + CELL / 2 + rise;
    // 挤压形变：沿本帧位移轴压缩、垂直轴微膨（反弹质感）
    const axis = b.anim && b.anim.fy !== b.y ? 'y' : 'x';
    const q = b.squash;
    const sx = axis === 'x' ? 1 - 0.12 * q : 1 + 0.10 * q;
    const sy = axis === 'y' ? 1 - 0.12 * q : 1 + 0.10 * q;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.scale(sx, sy);
    // 箱体渐变：入点统一镀金（保持「箱子就位」视觉语义），其余按当前皮肤取色
    const st = onGoal ? GOAL_STYLE : SKIN_STYLES[skinId];
    const grad = ctx.createLinearGradient(0, -19, 0, 19);
    grad.addColorStop(0, st.top);
    grad.addColorStop(1, st.bottom);
    if (onGoal) {
        ctx.shadowColor = 'rgba(255,210,62,0.55)';
        ctx.shadowBlur = 12; // 入点柔光（scale 变换内，随箱体同步形变）
    } else if (b.deadGlow > 0) {
        // 死格预警红光：与入点金光互斥（入点必然不是死格），强度随剩余时长渐灭
        const glow = 0.25 + 0.5 * (b.deadGlow / DEAD_GLOW_DUR);
        ctx.shadowColor = 'rgba(255,85,64,' + glow.toFixed(3) + ')';
        ctx.shadowBlur = 16;
    }
    ctx.fillStyle = grad;
    roundRect(-19, -19, 38, 38, 5);
    ctx.fill();
    ctx.shadowBlur = 0;
    // 外框
    ctx.strokeStyle = st.edge;
    ctx.lineWidth = 2;
    roundRect(-19, -19, 38, 38, 5);
    ctx.stroke();
    if (skinId === 'ice' && !onGoal) {
        // 冰块纹理：左上高光斜杠 + 内部冰裂纹（与描边同色系淡化）
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-13, -7);
        ctx.lineTo(-7, -13);
        ctx.moveTo(-10, 4);
        ctx.lineTo(4, -10);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(61,127,166,0.5)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-6, 14);
        ctx.lineTo(0, 4);
        ctx.lineTo(10, 9);
        ctx.moveTo(0, 4);
        ctx.lineTo(5, -5);
        ctx.stroke();
    } else if (skinId === 'melon' && !onGoal) {
        // 西瓜纹理：深绿弧形条纹 + 深色籽点
        ctx.strokeStyle = 'rgba(44,107,34,0.55)';
        ctx.lineWidth = 4;
        for (const sx of [-11, 0, 11]) {
            ctx.beginPath();
            ctx.moveTo(sx, -16);
            ctx.quadraticCurveTo(sx + (sx >= 0 ? 6 : -6), 0, sx, 16);
            ctx.stroke();
        }
        ctx.fillStyle = 'rgba(30,50,20,0.9)';
        for (const sx of [-7, 8]) {
            for (const sy of [-7, 9]) {
                ctx.beginPath();
                ctx.ellipse(sx, sy, 1.6, 2.6, sx > 0 ? 0.5 : -0.5, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    } else {
        // 木箱纹理（默认外观；入点镀金态沿用木质纹理保持原有观感）
        // 横板缝
        ctx.strokeStyle = 'rgba(80,52,22,0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-19, -6.5);
        ctx.lineTo(19, -6.5);
        ctx.moveTo(-19, 6.5);
        ctx.lineTo(19, 6.5);
        ctx.stroke();
        // 交叉斜撑
        ctx.strokeStyle = 'rgba(80,52,22,0.4)';
        ctx.beginPath();
        ctx.moveTo(-16, -16);
        ctx.lineTo(16, 16);
        ctx.moveTo(16, -16);
        ctx.lineTo(-16, 16);
        ctx.stroke();
        // 四角铆钉
        ctx.fillStyle = 'rgba(56,36,14,0.9)';
        for (const rx of [-14, 14]) {
            for (const ry of [-14, 14]) {
                ctx.beginPath();
                ctx.arc(rx, ry, 1.8, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }
    // 入点中心金点：箱子就位的点睛标记
    if (onGoal) {
        ctx.fillStyle = 'rgba(255,232,150,0.95)';
        ctx.beginPath();
        ctx.arc(0, 0, 3, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

/**
 * 绘制仓库管理员：蓝工装 + 琥珀反光条 + 安全帽，眼睛随朝向偏移；
 * 移动补间 / 挤压回弹 / 入场浮现全部生效
 */
function drawPlayer() {
    const pos = pieceDrawPos(player);
    let alpha = 1;
    let rise = 0;
    if (player.enter) {
        if (player.enter.t < 0) return; // 错峰等待：尚未登场
        alpha = Math.min(player.enter.t / ENTER_DUR, 1);
        rise = (1 - alpha) * 10;
    }
    const cx = PAD + pos.x * CELL + CELL / 2;
    const cy = PAD + pos.y * CELL + CELL / 2 + rise;
    // 挤压形变（与管理员同口径）
    const axis = player.anim && player.anim.fy !== player.y ? 'y' : 'x';
    const q = player.squash;
    const sx = axis === 'x' ? 1 - 0.10 * q : 1 + 0.08 * q;
    const sy = axis === 'y' ? 1 - 0.10 * q : 1 + 0.08 * q;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.scale(sx, sy);
    // 影子
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 15, 13, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // 身体：蓝工装
    ctx.fillStyle = '#3f6fb5';
    roundRect(-11, -3, 22, 18, 5);
    ctx.fill();
    // 背心反光条
    ctx.fillStyle = '#ffd23e';
    ctx.fillRect(-11, 3, 22, 4);
    // 头
    ctx.fillStyle = '#ffd9a0';
    ctx.beginPath();
    ctx.arc(0, -10, 8, 0, Math.PI * 2);
    ctx.fill();
    // 安全帽：半球 + 帽檐
    ctx.fillStyle = '#ffcf4d';
    ctx.beginPath();
    ctx.arc(0, -12, 9, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(-9.5, -12.5, 19, 3);
    // 眼睛：按朝向偏移（faceX/faceY ∈ {-1,0,1}）
    const ex = player.faceX * 2.5;
    const ey = player.faceY * 2;
    ctx.fillStyle = '#26160a';
    ctx.beginPath();
    ctx.arc(-3 + ex, -9 + ey, 1.6, 0, Math.PI * 2);
    ctx.arc(3 + ex, -9 + ey, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

/**
 * 绘制 H 键提示高亮：推荐箱子青色脉冲描边 + 推动方向箭头
 * （箭头位于箱子中心沿推动方向偏出，指向箱子去向格）
 */
function drawHint(timeSec) {
    if (!hint) return;
    const pos = pieceDrawPos(hint.box);
    const px = PAD + pos.x * CELL;
    const py = PAD + pos.y * CELL;
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 8);
    ctx.save();
    // 箱子脉冲描边
    ctx.strokeStyle = 'rgba(53,224,255,' + (0.5 + 0.4 * pulse).toFixed(3) + ')';
    ctx.lineWidth = 3;
    roundRect(px + 2, py + 2, CELL - 4, CELL - 4, 6);
    ctx.stroke();
    // 推动方向箭头
    ctx.translate(px + CELL / 2 + hint.dx * CELL * 0.62, py + CELL / 2 + hint.dy * CELL * 0.62);
    ctx.rotate(Math.atan2(hint.dy, hint.dx));
    ctx.fillStyle = 'rgba(53,224,255,' + (0.65 + 0.3 * pulse).toFixed(3) + ')';
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-4, -7);
    ctx.lineTo(-4, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

/**
 * 绘制推箱尘土粒子（池活跃区正向遍历，寿命比例控制透明度）
 */
function drawDust() {
    for (let i = 0; i < dustPool.n; i++) {
        const d = dustPool.items[i];
        ctx.globalAlpha = Math.max(0, Math.min(1, d.life / DUST_LIFE)) * 0.7;
        ctx.fillStyle = '#caa26a';
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.globalAlpha = 1;
}

/**
 * 绘制金纸屑（带旋转的小矩形，win 庆祝演出）
 */
function drawConfetti() {
    for (const c of confetti) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
        ctx.restore();
    }
}

/**
 * 绘制连推里程碑飘字：上浮渐隐（先快后慢），头部 15% 时长淡入
 */
function drawFloaters() {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of floaters) {
        const k = Math.min(f.t / f.dur, 1);
        const ease = 1 - Math.pow(1 - k, 3);
        ctx.globalAlpha = k < 0.15 ? k / 0.15 : Math.max(0, 1 - (k - 0.5) / 0.5);
        ctx.font = 'bold 16px "Microsoft YaHei", sans-serif';
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y - ease * 34);
    }
    ctx.globalAlpha = 1;
}

/**
 * 绘制开局"开 工"金字：中央放大淡入、尾段淡出（startGame 一次性演出）
 */
function drawGoText() {
    if (!goText) return;
    const k = goText.t / GO_DUR;
    let a = 1;
    let s = 1;
    if (k < 0.15) {
        a = k / 0.15; // 淡入
        s = 0.6 + 0.4 * (k / 0.15); // 放大入场
    } else if (k > 0.75) {
        a = 1 - (k - 0.75) / 0.25; // 淡出
    }
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(PAD + BOARD_W / 2, PAD + BOARD_H / 2);
    ctx.scale(s, s);
    ctx.font = 'bold 44px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; // 投影层
    ctx.fillText('开 工', 3, 3);
    ctx.fillStyle = '#ffd23e';
    ctx.fillText('开 工', 0, 0);
    ctx.restore();
}

/**
 * 绘制舞台浮尘（全画布缓浮的氛围微尘颗粒，静态低透明度）
 */
function drawAmbientDust() {
    ctx.fillStyle = 'rgba(255,240,210,0.16)';
    for (const d of ambientDust) {
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
    }
}

/**
 * 绘制棋盘下方信息条（高 INFO_H）：左列关卡名 + 难度名，
 * 右侧箱子就位进度（已入点箱数 / 总箱数）
 */
function drawInfo() {
    const y0 = PAD * 2 + BOARD_H; // 信息条顶边（棋盘下缘再让出一个 PAD）
    // 顶部细分隔线
    ctx.fillStyle = 'rgba(255,85,64,0.28)';
    ctx.fillRect(PAD, y0, BOARD_W, 1);
    // 左列主行：关卡序号 + 名称
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 15px "Microsoft YaHei", sans-serif';
    ctx.fillText('第 ' + (layoutIndex + 1) + ' 关 · ' + LAYOUTS[layoutIndex].name, PAD + 2, y0 + 22);
    // 左列副行：难度名 + 最优推数基准（求解就绪后展示，异步就绪前显示推测中）
    ctx.fillStyle = 'rgba(255,236,232,0.55)';
    ctx.font = '11px "Microsoft YaHei", sans-serif';
    ctx.fillText(DIFF_NAMES[diffIndex] + ' · ' + (optimalPushes > 0 ? '最优 ' + optimalPushes + ' 推' : '基准求解中…'), PAD + 2, y0 + 41);
    // 右侧：箱子就位进度（大号数字醒目）
    let done = 0;
    for (const b of boxes) {
        if (isGoal(b.x, b.y)) done++;
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,236,232,0.6)';
    ctx.font = '12px "Microsoft YaHei", sans-serif';
    ctx.fillText('箱子就位', PAD + BOARD_W - 2, y0 + 20);
    ctx.fillStyle = done >= goals.length ? '#7dff8a' : '#ffd23e'; // 全部就位转绿
    ctx.font = 'bold 18px "Press Start 2P", monospace';
    ctx.fillText(done + '/' + goals.length, PAD + BOARD_W - 2, y0 + 42);
}

/**
 * 主绘制入口：底色 → 震动变换内的棋盘层（棋盘/实体/提示/尘土）→
 * 全画布演出层（浮尘/纸屑/飘字/开工字幕）→ 信息条（不参与震动）
 * @param {number} timeSec 累计时间（秒），驱动呼吸/脉冲相位
 */
function draw(timeSec) {
    ctx.clearRect(0, 0, viewW, viewH);
    ctx.fillStyle = '#160e0a';
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.save();
    // 画面震动：按剩余强度随机偏移（衰减到 0 时自然归位）
    if (shake > 0) {
        const k = shake / SHAKE_TIME;
        ctx.translate((Math.random() - 0.5) * 7 * k, (Math.random() - 0.5) * 7 * k);
    }
    drawBoard(timeSec);
    for (const b of boxes) drawBox(b);
    drawPlayer();
    drawHint(timeSec);
    drawDust();
    ctx.restore();
    // 全画布演出层：不参与震动，绘制在最上
    drawAmbientDust();
    drawConfetti();
    drawFloaters();
    drawGoText();
    drawInfo();
}

/* ===================== 键盘输入 ===================== */

/**
 * 全局键盘控制：空格暂停/继续 / P 演示最佳解（随时开关，klotski 同款）/ 方向键 /
 * WASD 移动（支持按住连发）/ U 撤销 / Shift+U 重做 / [ ] 快捷上一关/下一关 /
 * R 重开 / H 提示，并阻止方向键与空格滚动页面；
 * 暂停中仅空格（恢复）与 R（重开）可用，P 演示在暂停中不响应
 * @param {KeyboardEvent} e 键盘事件
 */
document.addEventListener('keydown', e => {
    // 成就墙 V/Esc 开合由 ach-common.js 统一接线（window 级监听），不再经此通道；
    // 墙打开期间吞掉其余全部按键，防止墙后误走子/撤销/暂停
    // （指针事件已由全屏遮罩拦截，键盘由此守卫兜底）
    if (Ach.isOpen()) return;
    // 空格手动暂停/继续（P 键已让位给演示最佳解，键位对齐 klotski）：
    // 开始/重开/再来一局按钮点击后均已 blur 焦点，空格不会误触发按钮
    if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) togglePause(); // 防长按连发：系统按键重复率下反复切换暂停
        return;
    }
    // 暂停中：除 R 重开（装载新局并复位暂停标记）外一律忽略，
    // 防止暂停期间误走子/撤销/提示
    if (isPaused) {
        if (!e.repeat && (e.key === 'r' || e.key === 'R')) restartLevel(); // 防长按反复重开
        return;
    }
    // P 键开关演示：未演示时启动，演示中再按即中断（startDemo 内部处理开关语义，
    // klotski 同款）；暂停中不响应（已被上方 isPaused 分支拦截）
    if ((e.key === 'p' || e.key === 'P') && !e.repeat) { // !e.repeat 防长按连发反复开关演示
        e.preventDefault();
        startDemo();
        return;
    }
    if (demoActive) return; // 演示回放中：方向/WASD/U/R/H 全部屏蔽（空格暂停已在上方处理，观演不受打扰）
    // [ ] 快捷切关：与侧栏按钮同链路（selectLevel 装载），进行中随时换关；
    // 首末关越界静默忽略，!e.repeat 防长按连发跳关
    if (e.key === '[' || e.key === ']') {
        e.preventDefault();
        if (!e.repeat) switchLevel(e.key === ']' ? 1 : -1);
        return;
    }
    const dirMap = {
        // 方向键与 WASD 双通道支持（左手操作），大小写均匹配以兼容大写锁定
        ArrowUp: [0, -1], ArrowDown: [0, 1],
        ArrowLeft: [-1, 0], ArrowRight: [1, 0],
        w: [0, -1], W: [0, -1], s: [0, 1], S: [0, 1],
        a: [-1, 0], A: [-1, 0], d: [1, 0], D: [1, 0]
    };
    if (dirMap[e.key]) {
        e.preventDefault();
        if (state !== 'playing') return;
        const [dx, dy] = dirMap[e.key];
        tryMove(dx, dy); // 移动不屏蔽 e.repeat：按住方向键由系统重复节奏连发走格
        return;
    }
    if (e.repeat) return; // 撤销/重开/提示屏蔽长按连发
    if (e.key === 'u' || e.key === 'U') {
        if (e.shiftKey) redoMove(); // Shift+U 重做：恢复上一次被撤销的推箱
        else undoMove();
        return;
    }
    if (e.key === 'r' || e.key === 'R') {
        restartLevel();
        return;
    }
    if (e.key === 'h' || e.key === 'H') {
        requestHint();
        return;
    }
});

// 窗口失焦/切后台自动暂停：推箱子虽为回合制，但用时统计（elapsed）参与成就判定，
// 离开窗口期间必须冻结计时，防止切窗挂机虚增用时（rAF 后台标签页暂停 + dt 封顶
// 已覆盖切标签场景，此处显式暂停额外覆盖"切换应用窗口但页面仍在前台"的情况）
/**
 * 失焦/切后台兜底：自动暂停计时（推箱子无拖拽手势，无需清理指针按住态）。
 * blur 与 visibilitychange 双通道共用本函数（与其他游戏同一防御惯例）：
 * visibilitychange 兜底移动端切应用不触发 blur 的场景，双触发经暂停守卫天然幂等
 */
function handleFocusLoss() {
    if (state === 'playing') pausePipe.autoPause(); // 失焦自动暂停（静默无声，已暂停时幂等跳过），恢复走空格或面板按下
}
// blur 与 visibilitychange 双通道接线由共享库 snap-common.js 统一注册
Snap.bindFocusLoss(handleFocusLoss);

/* ===================== CRT 全屏开关音效 / 自动存档接线 ===================== */

// CRT 开关机音收口共享库 fullscreen.js（FS.onCrtAudio）：仅真实翻转时发声，
// 首条嵌入广播（hello 回复的现状同步）静默校准不发声，嵌入页开场不再误响开机音
FS.onCrtAudio({ on: () => SFX.crtOn(), off: () => SFX.crtOff() });

// 快照触发点 a（父页游戏厅关闭 iframe 覆盖层前下发 arcade:save 消息 → 立即镜像当前局进度）
// 与触发点 b（页面卸载兜底：关闭标签页 / 刷新 / 父页移除 iframe 均触发）两处接线
// 收口于 snap-common.js（Snap.bindAutoSave）——快照管线内部自判：
// 进行中保存快照；未开始 / 已通关则清除
Snap.bindAutoSave(snapPipe);

/* ===================== 主循环与初始化 ===================== */

/** 上一渲染帧时间戳，用于计算 delta */
let lastRender = performance.now();

/**
 * 渲染主循环（rAF 驱动）：推进计时/动画/粒子等全部计时器后重绘画面。
 * 下一帧排程前置于帧逻辑（先排程后执行）：updateEffects/draw 单帧异常
 * 只跳过该帧，渲染链永不中断（与 tetris/snake 等同一防御惯例）
 * @param {number} now 当前帧时间戳（毫秒，由 requestAnimationFrame 传入）
 */
function renderLoop(now) {
    requestAnimationFrame(renderLoop); // 前置排程：单帧异常不再中断渲染循环
    try {
        const dt = Math.min((now - lastRender) / 1000, 0.05);
        lastRender = now;
        updateEffects(dt);
        stepDemo(dt); // 演示最佳解驱动：按节拍从队列取步执行 tryMove（非演示态内部直接早退）
        draw(now / 1000); // draw(timeSec) 为秒口径：目标点呼吸/提示脉冲等按秒计相
    } catch (err) {
        console.error('[sokoban] 渲染帧异常（已跳过本帧，循环继续）：', err);
    }
}

// 推数跳动反馈依赖 transform，而 span 默认 inline 不受 transform 影响，转为行内块
moveElement.style.display = 'inline-block';

// 关卡恢复：按上次持久化的选择装载关卡（默认第 1 关，序号 0；
// ready 状态下仅作遮罩背后的静态展示，不计时、不响应走子操作）
const savedLayoutIndex = parseInt(Arcade.loadRaw(LAYOUT_KEY), 10); // 隐私模式读失败得 NaN，走默认关卡
if (!Number.isNaN(savedLayoutIndex) && savedLayoutIndex >= 0 && savedLayoutIndex < LAYOUTS.length) {
    layoutIndex = savedLayoutIndex;
}
// 每日一题：今日尚未完成时进页自动选中今日关卡（已完成则尊重上次选择）
if (readDailyDone(dailyKey()) === 0) {
    layoutIndex = dailyIndex();
}
// 今日关卡按钮打上「今」角标（日期→关卡映射会话内恒定，标记一次即可；按钮缺失防御性跳过）
const dailyBtn = document.querySelectorAll('.layout-btn')[dailyIndex()];
if (dailyBtn) dailyBtn.classList.add('daily');
refreshDailyBadge(); // 当日已点亮完美线时「今」角标升级为「✦」完美态
// 先清空 HTML 默认高亮再点亮恢复项，避免上次选择非首个时出现双高亮
document.querySelectorAll('.layout-btn').forEach(b => b.classList.remove('active'));
document.querySelectorAll('.layout-btn')[layoutIndex].classList.add('active');
updateDailyLine(); // 开始遮罩每日一题信息行：今日题目名 + 完成状态
// 难度恢复：按上次持久化的选择程序化点亮按钮（默认进阶，序号 1）；
// sync 不存档不发声，onChange 内含辅助开关与纪录刷新
const savedDiffIndex = parseInt(Arcade.loadRaw(DIFF_KEY), 10);
if (!Number.isNaN(savedDiffIndex) && savedDiffIndex >= 0 && savedDiffIndex < DIFF_IDS.length) {
    diffIndex = savedDiffIndex;
}
diffCtl.sync(diffIndex);
applyDifficultyUi();
loadLayout(layoutIndex);
loadSkin(); // 恢复上次的箱子皮肤选择并同步按钮高亮
bindSkinCtl(); // 绑定皮肤按钮点击切换
// 进度镜像快照恢复：核心状态创建后、默认开新局之前执行。
// 恢复成功 → 已切到快照关卡/难度并摆好棋面与推数，直接调 startGame 进入可玩状态，
// 并在棋盘上飘字提示"已恢复上次进度"；
// 恢复失败（无快照 / 快照非法已清除）→ 保持原有默认新开局流程（开始遮罩等待玩家）
if (restoreSnapshot()) {
    try {
        startGame(); // 复用开局入口：隐藏开始遮罩 + 进入 playing + 起 BGM + "开工"字幕
        floaters.push({ // 棋盘中央飘字：告知玩家当前局面为上次进度续玩
            text: '已恢复上次进度',
            x: PAD + BOARD_W / 2,
            y: PAD + BOARD_H * 0.32,
            t: 0,
            dur: 1.6,
            color: '#ffd23e'
        });
    } catch (err) {
        // 恢复分支兜底：此时尚未启动渲染循环，一旦抛错将中断初始化链导致页面白屏
        console.error('[sokoban] 快照恢复分支异常（已跳过恢复演出）:', err);
    }
}

// 启动渲染循环
requestAnimationFrame(renderLoop);

// 游玩时长统计上报（返回大厅/关页时结算）+ 键帽实时高亮（按住时点亮说明面板键帽）
FX.playtime.init('sokoban');
FX.KeyLight.init();

/* ===================== 行为冒烟测试钩子（URL 带 ?behavior=1 才激活，tests/behavior.html 汇总） ===================== */
// 用例直调本文件内部函数：先布置全局再断言，finally 恢复原值避免用例间污染；
// 失败以抛错表达，由 FX.behavior 统一捕获汇总后 postMessage 上报父页
window.__ARCADE_TESTS__ = [
    // FNV-1a 哈希：同串同值、异串异值、结果为 uint32 非负整数
    { name: 'hashStr 确定性/值域', fn: () => {
        const a = hashStr('warmup');
        if (a !== hashStr('warmup')) throw new Error('同串两次散列不一致');
        if (a === hashStr('grandhall')) throw new Error('异串散列意外同值');
        if (!Number.isInteger(a) || a < 0 || a > 4294967295) throw new Error('散列值越出 uint32 值域');
    } },
    // 文本地图解析：墙/目标/箱/人计数与关键格判定，'*' 与 '+' 复合字符兼具两义
    { name: 'buildGrid 解析形状', fn: () => {
        const g = buildGrid(LAYOUTS[0].rows);
        if (g.w !== 7 || g.h !== 6) throw new Error('地图宽高不符: ' + g.w + 'x' + g.h);
        if (g.goals.length !== 2 || g.boxes.length !== 2) throw new Error('目标/箱子数不符');
        if (g.player.x !== 3 || g.player.y !== 3) throw new Error('管理员初始格不符');
        if (!g.walls.has('0,0') || !g.walls.has('6,5') || g.walls.has('3,3')) throw new Error('墙体判定异常');
        const mix = buildGrid(['####', '#*+#', '####']);
        if (mix.boxes.length !== 1 || mix.goals.length !== 2) throw new Error('* / + 复合字符解析异常');
        if (mix.player.x !== 2 || mix.player.y !== 1) throw new Error('+ 人位解析异常');
    } },
    // 推箱规则：去向格墙/箱阻挡与推箱人站位格墙/箱阻挡各出一例，通畅方向出一例
    { name: 'canPush 阻挡规则', fn: () => {
        const grid = { walls: new Set(['2,0', '0,1', '1,-1']), boxes: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }] };
        if (canPush(grid.boxes[0], 1, 0, grid)) throw new Error('去向格有箱应不可推');
        if (canPush({ x: 1, y: 0 }, 1, 0, grid)) throw new Error('去向格是墙应不可推'); // 去向 (2,0) 为墙
        if (canPush(grid.boxes[1], 0, 1, grid)) throw new Error('站位格是墙应不可推'); // 站位 (1,-1) 为墙
        if (canPush({ x: 1, y: 1 }, 1, 0, grid)) throw new Error('站位格有箱应不可推'); // 站位 (0,1) 有箱
        if (!canPush({ x: 2, y: 1 }, -1, 0, grid)) throw new Error('通畅方向应可推');
    } },
    // 快照 roundtrip：合法快照过校验且恢复一致；换关 / 负推数篡改被拒
    { name: '快照 roundtrip/校验', fn: () => {
        const saved = { li: layoutIndex, st: state, p: pushes, e: elapsed };
        try {
            loadLayout(0); // 重建与关卡 0 一致的墙集/目标/箱面
            state = 'playing';
            pushes = 7;
            elapsed = 42.5;
            const snap = buildSokobanSnapshot();
            if (!validateSokobanSnapshot(snap)) throw new Error('合法快照被拒');
            // 篡改关卡 id：切到箱数不同的关卡（row 3 箱），箱数比对必须拒绝
            if (validateSokobanSnapshot(Object.assign({}, snap, { level: LAYOUTS[2].id }))) throw new Error('换关篡改被放行');
            if (validateSokobanSnapshot(Object.assign({}, snap, { pushes: -1 }))) throw new Error('负推数被放行');
            applySokobanSnapshot(snap);
            if (pushes !== 7 || elapsed !== 42.5) throw new Error('恢复后对局数据不一致');
        } finally {
            loadLayout(saved.li);
            state = saved.st; pushes = saved.p; elapsed = saved.e;
        }
    } },
    // 纪录键空间：3 难度 × LAYOUTS.length 关卡 = 126 键（当前 42 关），best/rank 两族键均含难度与序号段
    { name: 'bestKey/rankKey 126 键', fn: () => {
        const best = new Set();
        const rank = new Set();
        for (const d of DIFF_IDS) {
            for (let n = 1; n <= LAYOUTS.length; n++) {
                const bk = bestKey(d, n);
                if (bk.indexOf('sokobanBest_') !== 0 || bk.indexOf(d) < 0 || bk.slice(-String(n).length) !== String(n)) throw new Error('bestKey 格式异常: ' + bk);
                best.add(bk);
                rank.add(rankKey(d, n));
            }
        }
        const expect = DIFF_IDS.length * LAYOUTS.length;
        if (best.size !== expect || rank.size !== expect) throw new Error('键数非 ' + expect + ': ' + best.size + '/' + rank.size);
    } },
    // 无纪录兜底：readBest 得 0 / readRank 得空串，显示层转 —
    { name: 'readBest/readRank 兜底', fn: () => {
        if (readBest('easy', 999) !== 0) throw new Error('无纪录应兜底 0');
        if (readRank('easy', 999) !== '') throw new Error('无评级应兜底空串');
    } },
    // 局面编码：同局面两次编码一致，且为 关卡id@序号|箱面|人位 三段结构
    { name: 'encodeBoard 确定性', fn: () => {
        const saved = { li: layoutIndex };
        try {
            loadLayout(2);
            const a = encodeBoard();
            if (a !== encodeBoard()) throw new Error('同局面两次编码不一致');
            if (a.indexOf('@') < 0 || a.split('|').length !== 3) throw new Error('编码结构异常: ' + a);
        } finally { loadLayout(saved.li); }
    } },
    // 每日一题：哈希取模序号恒落界内且当日确定性（同日必同题）
    { name: '每日哈希值域/确定性', fn: () => {
        const idx = dailyIndex();
        if (!Number.isInteger(idx) || idx < 0 || idx >= LAYOUTS.length) throw new Error('每日序号越界: ' + idx);
        if (dailyIndex() !== idx) throw new Error('每日序号非确定');
    } },
    // 每日完美线：JSON 扩展存档读写 + 旧版纯数字兼容 + 推数取更优 + 完美线只亮不灭
    { name: '每日完美线存档', fn: () => {
        const raw = DAILY_KEY + '_' + dailyKey();
        const savedRaw = Arcade.loadRaw(raw);
        try {
            Arcade.saveRaw(raw, '7'); // 旧版纯数字格式
            if (JSON.stringify(readDailyRecord(dailyKey())) !== '{"p":7,"x":0}') throw new Error('旧格式应解析得 p=7 x=0');
            const optimal = LAYOUTS[dailyIndex()].optimal;
            writeDailyRecord(dailyKey(), optimal + DAILY_PERFECT_MARGIN, dailyIndex()); // 恰好压线（推数 7 更优保留）
            if (JSON.stringify(readDailyRecord(dailyKey())) !== '{"p":7,"x":1}') throw new Error('压线应亮完美线且推数取更优');
            writeDailyRecord(dailyKey(), optimal + DAILY_PERFECT_MARGIN + 1, dailyIndex()); // 未压线
            if (JSON.stringify(readDailyRecord(dailyKey())) !== '{"p":7,"x":1}') throw new Error('完美线应只亮不灭');
            Arcade.saveRaw(raw, String(optimal + DAILY_PERFECT_MARGIN + 1)); // 旧格式且未压线
            if (JSON.stringify(readDailyRecord(dailyKey())) !== '{"p":' + (optimal + DAILY_PERFECT_MARGIN + 1) + ',"x":0}') {
                throw new Error('旧格式未压线应解析得 x=0');
            }
        } finally {
            if (!savedRaw) Arcade.removeRaw(raw); else Arcade.saveRaw(raw, savedRaw); // 还原现场
        }
    } },
    // 评级分档：比率定档 S/A/B/C + 提示次数封顶（1~2 次最高 A、≥3 次最高 B，封顶只降不升）+ 无基准兜底 C
    { name: 'computeRank 评级分档', fn: () => {
        const saved = { op: optimalPushes, p: pushes, h: hintsUsed };
        try {
            optimalPushes = 10; hintsUsed = 0;
            pushes = 11;
            if (computeRank() !== 'S') throw new Error('比率 1.1 应得 S');
            pushes = 13;
            if (computeRank() !== 'A') throw new Error('比率 1.3 应得 A');
            hintsUsed = 1;
            if (computeRank() !== 'A') throw new Error('提示 1 次应封顶 A');
            pushes = 13; hintsUsed = 3;
            if (computeRank() !== 'B') throw new Error('比率 1.3 + 提示 3 次应封顶 B');
            pushes = 25;
            if (computeRank() !== 'C') throw new Error('比率 2.5 低于封顶应保持 C'); // 封顶只降不升
            hintsUsed = 0;
            if (computeRank() !== 'C') throw new Error('比率 2.5 应得 C');
            optimalPushes = 0;
            if (computeRank() !== 'C') throw new Error('无求解基准应兜底 C');
        } finally {
            optimalPushes = saved.op; pushes = saved.p; hintsUsed = saved.h;
        }
    } },
    // P 键开关演示：未演示时按 P 启动（demoActive 置位进入求解等待态），演示中再按即中断；
    // 派发合成 keydown 走真实键盘接线（startDemo/stopDemo 开关语义，klotski 同款）
    { name: 'P 键开关演示', fn: () => {
        const saved = { li: layoutIndex, da: demoActive, dq: demoQueue, st: state };
        try {
            loadLayout(0);
            state = 'playing';
            demoActive = false; demoQueue = null;
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', cancelable: true }));
            if (!demoActive) throw new Error('P 键未启动演示');
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', cancelable: true }));
            if (demoActive) throw new Error('演示中按 P 未中断');
        } finally {
            loadLayout(saved.li);
            demoActive = saved.da; demoQueue = saved.dq; state = saved.st;
        }
    } },
];
FX.behavior('sokoban', window.__ARCADE_TESTS__);
