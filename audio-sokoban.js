'use strict';
/**
 * 推箱子音效分册（audio-sokoban.js）—— 20261205 第 8 款游戏接入（audio-klotski.js 同构）
 * 依赖 audio.js（合成引擎与 _tone/_noise/_arpeggio 原语），须在其后、业务 js 之前加载；
 * 挂载方式：Object.assign(SFX, {...})；原语经 SFX._tone / SFX._noise / SFX._arpeggio
 * 内部约定键取用（仅面向分册，业务代码禁止调用下划线键）
 */
(() => {
    // 防御性降级：audio.js 未加载（脚本顺序错误/加载失败）时 SFX 与合成原语可能缺失，
    // 引擎缺失整体跳过注册、原语以空函数兜底，保证本分册加载与音效调用不抛错中断游戏逻辑
    const noop = () => {};
    if (typeof SFX === 'undefined' || SFX === null) return;
    const pickPrimitive = (key) => (typeof SFX[key] === 'function' ? SFX[key] : noop);
    const tone = pickPrimitive('_tone');
    const noise = pickPrimitive('_noise');
    const arpeggio = pickPrimitive('_arpeggio');
    Object.assign(SFX, {
        /* ---------- 推箱子音效 ---------- */
        /** 走路脚步：极轻的低点声（空地移动的细碎脚步质感，与推箱的厚重滑音区分） */
        sbWalk: () => tone(180, 0.035, 'triangle', 0.06, 150),
        /** 推箱：低沉木质摩擦滑音（箱子被推着挪一格的滞重质感） */
        sbPush: () => { tone(120, 0.1, 'triangle', 0.13, 95); noise(0.05, 0.04, 500); },
        /** 箱子入点位：短促"咔哒" + 轻噪声，箱子吸进目标凹槽的锁定质感 */
        sbSnap: () => { tone(300, 0.04, 'square', 0.1); noise(0.03, 0.04, 900); },
        /** 推不动：低频闷响（撞墙/箱子抵死反馈） */
        sbBlock: () => tone(95, 0.09, 'square', 0.13, 65),
        /** 撤销：两段下滑回溯音 */
        sbUndo: () => { tone(420, 0.05, 'triangle', 0.09); tone(300, 0.07, 'triangle', 0.09, 0, 0.05); },
        /** 求助提示：轻快三连上行"叮叮叮"（BFS 最优路径闪现的灵感音，H 键提示） */
        sbHint: () => { tone(660, 0.05, 'triangle', 0.09); tone(880, 0.05, 'triangle', 0.09, 0, 0.06); tone(1320, 0.12, 'triangle', 0.1, 0, 0.12); },
        /** 通关：胜利六连琶音 */
        sbWin: () => arpeggio([523, 659, 784, 1047, 1319, 1568], 0.09, 'square', 0.13),
        /** S 级评级专属：明亮大调琶音 + 高音 sparkle 长尾（结算面板揭晓 S 级的仪式感） */
        sbRankS: () => {
            arpeggio([523, 659, 784, 1047], 0.08, 'triangle', 0.11);
            tone(1568, 0.35, 'triangle', 0.08, 0, 0.36); // 高音 sparkle 长尾
            tone(2093, 0.3, 'sine', 0.05, 0, 0.44);
        },
        /** 新纪录：高音区五连琶音延迟起奏，与通关琶音接力形成"通关 → 破纪录"两段式辉煌 */
        sbRecord: () => [784, 988, 1319, 1760, 2093].forEach((f, i) => tone(f, 0.1, 'triangle', 0.11, 0, 0.55 + i * 0.09)),
        /** 选中/确认：轻点确认音（关卡选中、结算再来的确认，亦是大厅卡片点击音） */
        sbSelect: () => tone(560, 0.04, 'square', 0.07),
        /** 开局开工：仓库工号子式三连低音（延迟起奏，与通用 start 琶音错峰） */
        sbGo: () => [262, 330, 392].forEach((f, i) => tone(f, 0.12, 'triangle', 0.12, 0, 0.25 + i * 0.1)),
        /** 关卡切换：木箱翻动摩擦双音（换关时的箱子挪动质感） */
        sbLevel: () => { tone(440, 0.07, 'triangle', 0.1, 300); noise(0.05, 0.04, 800); },
        /** 连推里程碑：音高随档位递增的双音（连续入点的爽快感；档位封顶封底防非法下标取 undefined） */
        sbCombo: (lvl = 0) => { const f = [660, 784, 988][Math.max(0, Math.min(lvl, 2))]; tone(f, 0.06, 'square', 0.11); tone(f * 1.5, 0.1, 'square', 0.1, 0, 0.05); },
        /** 逼近纪录：低音心跳两连（破纪录前的紧张感） */
        sbTense: () => { tone(92, 0.1, 'sine', 0.13); tone(92, 0.12, 'sine', 0.13, 0, 0.16); },
    });
})();
