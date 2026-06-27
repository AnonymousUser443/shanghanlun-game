/**
 * game-engine.js — 伤寒杂病论交互小游戏 核心引擎
 * 
 * 职责：
 *   1. 随机选题 (selectClause)
 *   2. 自适应难度计算 (calcDifficulty)
 *   3. 选择挖空词 (pickBlanks)
 *   4. 生成干扰项 (generateOptions)
 *   5. 创建游戏回合 (createRound)
 *   6. 判断答案 (checkAnswers)
 *   7. 计分与连击 (calcScore)
 *   8. 进度持久化 (saveProgress / loadProgress)
 * 
 * 依赖：SHL (data.js)
 * 命名空间：SHL.GameEngine
 */

SHL.GameEngine = (function() {
  "use strict";

  var engine = {};

  /* ---- 状态 ---- */
  engine.state = {
    mode: "endless",         // "endless" | "level"
    score: 0,                // 总分
    combo: 0,                // 当前连击
    maxCombo: 0,             // 最高连击
    totalRounds: 0,          // 已完成回合数
    completedIds: [],        // 已完成条文ID列表
      wrongBook: [],           // 错题本 [{clauseId, keyword, userAnswer, correctAnswer}]
      unlockedAchievements: [], // 已弹出过的成就ID列表
      currentRound: null,      // 当前回合对象
      levelProgress: {},       // 关卡进度 {chapterIndex: completedCount}
    settings: {
      soundEnabled: true,
    },
  };

  /* ================================================================
   * 1. 选题
   * ================================================================ */

  /**
   * 随机选择一条条文（排除已完成的）
   * @param {string} mode - "endless" | "level"
   * @param {object} levelContext - 关卡上下文 {chapterIndex, roundIndex}
   */
  engine.selectClause = function(mode, levelContext) {
    var pool;

    if (mode === "level" && levelContext) {
      // 关卡模式：从指定篇章中选题
      pool = getLevelPool(levelContext);
    } else {
      // 无尽模式：全库选择，排除已完成的
      pool = SHL.clauses.filter(function(c) {
        return engine.state.completedIds.indexOf(c.id) === -1;
      });

      // 如果全部做完了，重置
      if (pool.length === 0) {
        engine.state.completedIds = [];
        pool = SHL.clauses.slice();
      }
    }

    if (pool.length === 0) {
      return null; // 无可用条文
    }

    var idx = Math.floor(Math.random() * pool.length);
    return pool[idx];
  };

  /**
   * 获取关卡条文池
   */
  function getLevelPool(levelContext) {
    // 按篇章分组
    var categories = getCategories();
    if (levelContext.chapterIndex >= categories.length) return [];

    var chapterName = categories[levelContext.chapterIndex];
    var pool = SHL.clauses.filter(function(c) {
      return c.category === chapterName &&
             engine.state.completedIds.indexOf(c.id) === -1;
    });

    return pool;
  }

  /**
   * 获取篇章列表
   */
  function getCategories() {
    var cats = [];
    var seen = {};
    for (var i = 0; i < SHL.clauses.length; i++) {
      var cat = SHL.clauses[i].category;
      if (cat && !seen[cat]) {
        seen[cat] = true;
        cats.push(cat);
      }
    }
    return cats;
  }

  engine.getCategories = getCategories;

  /* ================================================================
   * 2. 自适应难度
   * ================================================================ */

  /**
   * 根据条文长度计算挖空数量
   * @param {string} text - 条文文本
   * @param {number} availableKeywords - 可用关键词数量
   * @returns {number} 挖空数
   */
  engine.calcDifficulty = function(text, availableKeywords) {
    var len = text.length;
    var blanks;

    if (len < 20) {
      blanks = 1;
    } else if (len < 40) {
      blanks = 2;
    } else if (len < 60) {
      blanks = 3;
    } else if (len < 100) {
      blanks = 4;
    } else {
      blanks = 5;
    }

    // 至少1个，最多不超过可用关键词数
    return Math.max(1, Math.min(blanks, availableKeywords));
  };

  /* ================================================================
   * 3. 选择挖空词
   * ================================================================ */

  /**
   * 从条文中选择 N 个关键词挖空
   * 策略：优先选择不同类型的关键词，混合随机
   * @param {Array} keywords - 条文的关键词列表 [{word, type, start, end}]
   * @param {number} count - 需要挖空的数量
   * @returns {Array} 选中的关键词（顺序保持原文位置）
   */
  engine.pickBlanks = function(keywords, count) {
    if (keywords.length === 0) return [];
    if (count >= keywords.length) return keywords.slice();

    // 按类型分组
    var byType = {};
    for (var i = 0; i < keywords.length; i++) {
      var t = keywords[i].type;
      if (!byType[t]) byType[t] = [];
      byType[t].push(keywords[i]);
    }

    var selected = [];
    var types = Object.keys(byType);
    var typeIdx = 0;

    // 轮询各类型，尽可能均匀选择
    while (selected.length < count && types.length > 0) {
      var type = types[typeIdx % types.length];
      var pool = byType[type];

      if (pool.length > 0) {
        // 随机从该类型选一个
        var pickIdx = Math.floor(Math.random() * pool.length);
        selected.push(pool.splice(pickIdx, 1)[0]);

        // 该类型用完则移除
        if (pool.length === 0) {
          types.splice(types.indexOf(type), 1);
          // 修正索引
          if (types.length > 0) {
            typeIdx = typeIdx % types.length;
          }
        }
      }

      typeIdx++;
      if (typeIdx > types.length * 3) break; // 防止死循环
    }

    // 如果还不够，从剩余中随机选
    if (selected.length < count) {
      var remaining = [];
      for (var t in byType) {
        remaining = remaining.concat(byType[t]);
      }
      while (selected.length < count && remaining.length > 0) {
        var ri = Math.floor(Math.random() * remaining.length);
        selected.push(remaining.splice(ri, 1)[0]);
      }
    }

    // 按原文位置排序
    selected.sort(function(a, b) { return a.start - b.start; });

    return selected;
  };

  /* ================================================================
   * 4. 生成干扰项
   * ================================================================ */

  /**
   * 为每个正确答案生成干扰项
   * @param {Array} correctWords - 正确答案列表 [{word, type}]
   * @param {string} clauseText - 原文（排除已在文中出现的词）
   * @returns {Array} 所有待选词（打乱顺序）
   *   [{word, isCorrect, blankIndex}]
   */
  engine.generateOptions = function(correctWords, clauseText) {
    var options = [];
    var distractorsPerCorrect = 2; // 每个正确词配2个干扰项

    for (var i = 0; i < correctWords.length; i++) {
      var correct = correctWords[i];

      // 添加正确选项
      options.push({
        word: correct.word,
        type: correct.type,
        isCorrect: true,
        blankIndex: i,
      });

      // 生成干扰项
      var distractorPool = SHL.allKeywords[correct.type] || [];
      var used = [correct.word];

      // 排除已在条文中的词
      for (var d = 0; d < distractorPool.length && used.length < 1 + distractorsPerCorrect; d++) {
        var candidate = distractorPool[d];
        if (used.indexOf(candidate) === -1 && clauseText.indexOf(candidate) === -1) {
          options.push({
            word: candidate,
            type: correct.type,
            isCorrect: false,
            blankIndex: -1,
          });
          used.push(candidate);
        }
      }

      // 如果干扰项不够（稀有类型），从其他类型借
      if (used.length < 1 + distractorsPerCorrect) {
        var allWords = getAllKeywordsFlat();
        for (var a = 0; a < allWords.length && used.length < 1 + distractorsPerCorrect; a++) {
          var c = allWords[a];
          if (used.indexOf(c) === -1 && clauseText.indexOf(c) === -1) {
            options.push({
              word: c,
              type: correct.type,
              isCorrect: false,
              blankIndex: -1,
            });
            used.push(c);
          }
        }
      }
    }

    // 打乱
    shuffleArray(options);
    return options;
  };

  function getAllKeywordsFlat() {
    var all = [];
    var types = ["方剂", "症状", "脉象", "病机", "治法", "部位"];
    for (var t = 0; t < types.length; t++) {
      var arr = SHL.allKeywords[types[t]] || [];
      all = all.concat(arr);
    }
    return all;
  }

  /* ================================================================
   * 5. 创建回合
   * ================================================================ */

  /**
   * 创建新的游戏回合
   * @param {string} mode - "endless" | "level"
   * @param {object} levelContext - 关卡上下文
   * @returns {object|null} 回合对象
   */
  engine.createRound = function(mode, levelContext) {
    engine.state.mode = mode;

    var clause = engine.selectClause(mode, levelContext);
    if (!clause) return null;

    // 自适应难度
    var keywordCount = clause.keywords ? clause.keywords.length : 0;
    var blankCount = engine.calcDifficulty(clause.text, keywordCount);

    // 选择挖空词
    var blanks = engine.pickBlanks(
      (clause.keywords || []).slice(),
      blankCount
    );

    if (blanks.length === 0) {
      // 如果提取不到关键词，用"正则切分"作为后备
      blanks = fallbackBlanks(clause.text, blankCount);
    }

    // 生成待选词
    var options = engine.generateOptions(blanks, clause.text);

    var round = {
      clause: clause,
      blanks: blanks,
      options: options,
      userAnswers: new Array(blanks.length).fill(null),
      currentBlankIndex: 0,
      submitted: false,
    };

    engine.state.currentRound = round;
    return round;
  };

  /**
   * 后备挖空策略：当词典匹配不到关键词时，将句子按逗号分割后随机挖几段
   */
  function fallbackBlanks(text, count) {
    var segments = text.split(/[，。、；：？！]/).filter(function(s) { return s.trim().length > 1; });
    if (segments.length === 0) return [];

    count = Math.min(count, segments.length);
    var indices = [];
    for (var i = 0; i < segments.length; i++) indices.push(i);
    shuffleArray(indices);

    var blanks = [];
    for (var i = 0; i < count && i < indices.length; i++) {
      var seg = segments[indices[i]].trim();
      var start = text.indexOf(seg);
      blanks.push({
        word: seg,
        type: "其他",
        start: start,
        end: start + seg.length,
      });
    }

    blanks.sort(function(a, b) { return a.start - b.start; });
    return blanks;
  }

  /* ================================================================
   * 6. 判断答案
   * ================================================================ */

  /**
   * 提交答案，判断对错
   * @returns {object} 结果 {allCorrect, results: [{blankIndex, correct, userWord, correctWord}]}
   */
  engine.checkAnswers = function() {
    var round = engine.state.currentRound;
    if (!round) return null;

    var allCorrect = true;
    var results = [];

    for (var i = 0; i < round.blanks.length; i++) {
      var userWord = round.userAnswers[i] || "";
      var correctWord = round.blanks[i].word;
      // 去掉标点符号后比较（有些关键词后面可能带标点）
      var isCorrect = normalizeWord(userWord) === normalizeWord(correctWord);

      results.push({
        blankIndex: i,
        correct: isCorrect,
        userWord: userWord,
        correctWord: correctWord,
      });

      if (!isCorrect) {
        allCorrect = false;
        // 记录错题
        engine.state.wrongBook.push({
          clauseId: round.clause.id,
          keyword: correctWord,
          userAnswer: userWord,
          correctAnswer: correctWord,
        });
      }
    }

    round.submitted = true;
    round.results = results;

    // 更新统计
    engine.state.totalRounds++;
    engine.state.completedIds.push(round.clause.id);

    // 计分
    var scoreResult = engine.calcScore(results, allCorrect);

    return {
      allCorrect: allCorrect,
      results: results,
      scoreGained: scoreResult.scoreGained,
      combo: scoreResult.combo,
      comboBroken: scoreResult.comboBroken,
    };
  };

  function normalizeWord(word) {
    return word.replace(/[，。、；：？！·．\s]/g, "").trim();
  }

  /* ================================================================
   * 7. 计分与连击
   * ================================================================ */

  /**
   * 计算得分
   * 规则：
   * - 每答对一个空位 +10 基础分
   * - 连击加成：连续正确空位越多，加成越高
   *   combo 1-2: ×1.0
   *   combo 3-5: ×1.5
   *   combo 6-10: ×2.0
   *   combo >10: ×2.5
   * - 任何错误重置连击
   * - 全部正确额外 +20 bonus
   */
  engine.calcScore = function(results, allCorrect) {
    var correctCount = 0;
    for (var i = 0; i < results.length; i++) {
      if (results[i].correct) correctCount++;
    }

    var comboBroken = false;
    if (correctCount < results.length) {
      // 有错误，连击重置
      engine.state.combo = 0;
      comboBroken = true;
    } else {
      engine.state.combo += correctCount;
    }

    var combo = engine.state.combo;
    if (combo > engine.state.maxCombo) {
      engine.state.maxCombo = combo;
    }

    // 连击倍率
    var multiplier;
    if (combo <= 2) multiplier = 1.0;
    else if (combo <= 5) multiplier = 1.5;
    else if (combo <= 10) multiplier = 2.0;
    else multiplier = 2.5;

    var basePerCorrect = 10;
    var scoreGained = correctCount * basePerCorrect * multiplier;
    scoreGained = Math.round(scoreGained);

    // 全对 bonus
    if (allCorrect) {
      scoreGained += 20;
    }

    engine.state.score += scoreGained;

    return {
      scoreGained: scoreGained,
      combo: combo,
      multiplier: multiplier,
      comboBroken: comboBroken,
      allCorrect: allCorrect,
    };
  };

  /* ================================================================
   * 8. 进度持久化
   * ================================================================ */

  var STORAGE_KEY = "shl_game_progress";

  engine.saveProgress = function() {
    try {
      var data = {
        mode: engine.state.mode,
        score: engine.state.score,
        combo: engine.state.combo,
        maxCombo: engine.state.maxCombo,
        totalRounds: engine.state.totalRounds,
        completedIds: engine.state.completedIds,
        wrongBook: engine.state.wrongBook.slice(-500), // 最多保留500条
        unlockedAchievements: engine.state.unlockedAchievements,
        settings: engine.state.settings,
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      console.warn("[SHL] 无法保存进度:", e.message);
    }
  };

  engine.loadProgress = function() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;

      var data = JSON.parse(raw);

      engine.state.score = data.score || 0;
      engine.state.combo = 0; // 新session连击重置
      engine.state.maxCombo = data.maxCombo || 0;
      engine.state.totalRounds = data.totalRounds || 0;
      engine.state.completedIds = data.completedIds || [];
      engine.state.wrongBook = data.wrongBook || [];
      engine.state.unlockedAchievements = data.unlockedAchievements || [];
      engine.state.settings = data.settings || { soundEnabled: true };
      engine.state.mode = data.mode || "endless";

      return true;
    } catch (e) {
      console.warn("[SHL] 无法读取进度:", e.message);
      return false;
    }
  };

  engine.resetProgress = function() {
    engine.state.score = 0;
    engine.state.combo = 0;
    engine.state.maxCombo = 0;
    engine.state.totalRounds = 0;
    engine.state.completedIds = [];
    engine.state.wrongBook = [];
    engine.state.unlockedAchievements = [];
    engine.saveProgress();
  };

  /* ================================================================
   * 9. 辅助函数
   * ================================================================ */

  function shuffleArray(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  /* ================================================================
   * 10. 成就检测
   * ================================================================ */

  engine.ACHIEVEMENTS = [
    { id: "beginner", name: "初窥门径", desc: "累计完成10条", icon: "🌱", check: function(s) { return s.totalRounds >= 10; } },
    { id: "junior", name: "小有所成", desc: "累计完成50条", icon: "🌿", check: function(s) { return s.totalRounds >= 50; } },
    { id: "expert", name: "融会贯通", desc: "累计完成100条", icon: "🌳", check: function(s) { return s.totalRounds >= 100; } },
    { id: "master", name: "登堂入室", desc: "累计完成200条", icon: "🏛️", check: function(s) { return s.totalRounds >= 200; } },
    { id: "grandmaster", name: "伤寒大家", desc: "完成全部398条", icon: "👑", check: function(s) { return s.totalRounds >= 398; } },
    { id: "combo10", name: "连击达人", desc: "最高连击≥10", icon: "🔥", check: function(s) { return s.maxCombo >= 10; } },
    { id: "combo20", name: "连击大师", desc: "最高连击≥20", icon: "💥", check: function(s) { return s.maxCombo >= 20; } },
  ];

  engine.checkAchievements = function() {
    var newUnlocked = [];
    for (var i = 0; i < engine.ACHIEVEMENTS.length; i++) {
      var a = engine.ACHIEVEMENTS[i];
      if (a.check(engine.state) && engine.state.unlockedAchievements.indexOf(a.id) === -1) {
        newUnlocked.push(a);
      }
    }
    return newUnlocked;
  };

  engine.markAchievementShown = function(id) {
    if (engine.state.unlockedAchievements.indexOf(id) === -1) {
      engine.state.unlockedAchievements.push(id);
    }
  };

  return engine;
})();
