/**
 * ui.js — 伤寒杂病论交互小游戏 UI层（精细化版）
 * 
 * 职责：
 *   1. 初始化和DOM构建
 *   2. 游戏界面渲染（条文、空位、待选词、状态栏）
 *   3. 用户交互处理（选词、填空、撤回、提交）
 *   4. 动画效果（飞入、缩放、飘字、脉冲、翻转）
 *   5. 音效系统（音频文件 + BGM）
 *   6. 模式选择页面
 * 
 * 依赖：SHL (data.js), SHL.GameEngine (game-engine.js)
 */

SHL.UI = (function() {
  "use strict";

  var ui = {};
  var engine = SHL.GameEngine;

  /* ================================================================
   * 0. 音效系统
   * ================================================================ */

  var AudioManager = {
    _cache: {},
    _bgm: null,
    _bgmTrack: 0,
    _sfxEnabled: true,
    _bgmEnabled: true,
    _initialized: false,

    /** 音效文件映射 */
    _map: {
      click:    "sounds/GeneralClick.wav",
      interact: "sounds/Interact.wav",
      hint:     "sounds/Ding-Hint.wav",
      correct:  "sounds/AnswerCorrect.wav",
      wrong:    "sounds/AnswerError.wav",
      success:  "sounds/GameSuccess.wav",
      failed:   "sounds/GameFailed.wav",
      reward:   "sounds/ObtainedReward.wav",
    },

    init: function() {
      if (this._initialized) return;
      // 预加载所有音效
      var self = this;
      Object.keys(this._map).forEach(function(key) {
        var audio = new Audio(self._map[key]);
        audio.preload = "auto";
        audio.volume = 0.7;
        self._cache[key] = audio;
      });
      this._initialized = true;
    },

    /** 播放音效 */
    play: function(name) {
      if (!this._sfxEnabled) return;
      var audio = this._cache[name];
      if (audio) {
        audio.currentTime = 0;
        audio.play().catch(function() {});
      }
    },

    /** BGM 控制 */
    startBgm: function(track) {
      track = track || 1;
      if (this._bgm) {
        this._bgm.pause();
        this._bgm = null;
      }
      this._bgmTrack = track;
      var src = "sounds/bgm" + track + ".mp3";
      this._bgm = new Audio(src);
      this._bgm.loop = true;
      this._bgm.volume = this._bgmEnabled ? 0.35 : 0;
      this._bgm.play().catch(function() {});
    },

    toggleBgm: function() {
      this._bgmEnabled = !this._bgmEnabled;
      if (this._bgm) {
        this._bgm.volume = this._bgmEnabled ? 0.35 : 0;
      }
      return this._bgmEnabled;
    },

    toggleSfx: function() {
      this._sfxEnabled = !this._sfxEnabled;
      return this._sfxEnabled;
    },

    switchBgm: function() {
      var next = this._bgmTrack === 1 ? 2 : 1;
      this.startBgm(next);
      return next;
    },
  };

  /* ================================================================
   * 1. 初始化
   * ================================================================ */

  ui.init = function() {
    SHL.init();
    engine.loadProgress();
    AudioManager.init();

    buildAppShell();
    ui.showStartScreen();

    console.log("[SHL.UI] 精细化版初始化完成");
    console.log("[SHL] 条文:", SHL.clauses.length, "| 关键词:", 
      (SHL.allKeywords["方剂"] || []).length + 
      (SHL.allKeywords["症状"] || []).length + 
      (SHL.allKeywords["脉象"] || []).length
    );
  };

  function buildAppShell() {
    var app = document.getElementById("app");
    app.innerHTML = `
      <div id="game-container">
        <!-- 顶部状态栏 -->
        <div id="top-bar">
          <div class="stat-item" id="stat-score">
            <span class="stat-icon">⭐</span>
            <span class="stat-value" id="score-value">0</span>
          </div>
          <div class="stat-item" id="stat-combo">
            <span class="stat-icon">⚡</span>
            <span class="stat-value" id="combo-value">×1</span>
          </div>
          <div class="stat-item" id="stat-progress">
            <span class="stat-icon">📖</span>
            <span class="stat-value" id="progress-value">0/398</span>
          </div>
          <div class="stat-item stat-spacer"></div>
          <button class="stat-btn" id="btn-bgm" title="背景音乐" onclick="SHL.UI.toggleBgm()">🎵</button>
          <button class="stat-btn" id="btn-sfx" title="音效" onclick="SHL.UI.toggleSfx()">🔊</button>
          <div class="stat-item" id="stat-mode-badge">
            <span id="mode-label">无尽模式</span>
          </div>
        </div>

        <!-- 进度条 -->
        <div id="progress-bar-wrap">
          <div id="progress-bar-fill"></div>
        </div>

        <!-- 资料卡 -->
        <div id="clause-meta">
          <span id="clause-id">第1条</span>
          <span id="clause-category">辨太阳病脉证并治上</span>
        </div>

        <!-- 条文区域 -->
        <div id="clause-area"></div>

        <!-- 待选词区域 -->
        <div id="options-area">
          <div id="options-grid"></div>
        </div>

        <!-- 操作按钮 -->
        <div id="action-bar">
          <button id="btn-submit" class="btn-primary btn-submit-glow" disabled>提交答案</button>
          <button id="btn-next" class="btn-primary" style="display:none;">下一条 →</button>
          <button id="btn-skip" class="btn-secondary">跳过</button>
        </div>

        <!-- 结果浮层 -->
        <div id="result-overlay" style="display:none;" onclick="SHL.UI.dismissResult()">
          <div id="result-card" onclick="event.stopPropagation(); SHL.UI.dismissResult()">
            <div id="result-icon"></div>
            <div id="result-title"></div>
            <div id="result-detail"></div>
            <div id="result-score"></div>
            <div id="result-combo"></div>
            <button class="btn-primary" id="btn-result-continue" onclick="event.stopPropagation(); SHL.UI.dismissResult()" style="margin-top:20px;width:100%;">继续 →</button>
          </div>
        </div>
      </div>

      <!-- 飘字层 -->
      <div id="float-text-layer"></div>

      <!-- 成就提示 -->
      <div id="achievement-toast" style="display:none;">
        <span id="achievement-icon"></span>
        <div>
          <div id="achievement-name"></div>
          <div id="achievement-desc"></div>
        </div>
      </div>
    `;
  }

  function bindEvents() {
    document.getElementById("btn-submit").addEventListener("click", ui.handleSubmit);
    document.getElementById("btn-next").addEventListener("click", ui.handleNext);
    document.getElementById("btn-skip").addEventListener("click", ui.handleNext);
    updateSfxButtonUI();
    updateBgmButtonUI();
  }

  function updateBgmButtonUI() {
    var btn = document.getElementById("btn-bgm");
    if (btn) btn.textContent = AudioManager._bgmEnabled ? "🎵" : "🔇";
  }

  function updateSfxButtonUI() {
    var btn = document.getElementById("btn-sfx");
    if (btn) btn.textContent = AudioManager._sfxEnabled ? "🔊" : "🔈";
  }

  /* ================================================================
   * BGM / SFX 切换（暴露给 onclick）
   * ================================================================ */

  ui.toggleBgm = function() {
    var on = AudioManager.toggleBgm();
    updateBgmButtonUI();
    if (on && !AudioManager._bgm) {
      AudioManager.startBgm(1);
    }
  };

  ui.toggleSfx = function() {
    AudioManager.toggleSfx();
    updateSfxButtonUI();
    AudioManager.play("click");
  };

  /* ================================================================
   * 2. 开始画面
   * ================================================================ */

  ui.showStartScreen = function() {
    var container = document.getElementById("game-container");
    container.innerHTML = `
      <div id="start-screen">
        <div class="start-header">
          <h1 class="start-title">伤寒杂病论</h1>
          <p class="start-subtitle">交互式背诵练习</p>
        </div>
        <div class="start-modes">
          <button class="mode-card" onclick="SHL.UI.startGame('endless')">
            <div class="mode-icon">♾️</div>
            <div class="mode-name">无尽模式</div>
            <div class="mode-desc">随机抽取条文，无穷无尽地练习</div>
            <div class="mode-stat">已完成 ${engine.state.totalRounds} 条 | ⭐ ${engine.state.score} 分</div>
          </button>
          <button class="mode-card" onclick="SHL.UI.startGame('level')">
            <div class="mode-icon">🏔️</div>
            <div class="mode-name">关卡模式</div>
            <div class="mode-desc">按篇章逐关挑战，解锁成就</div>
            <div class="mode-stat">${SHL.getCategories ? SHL.getCategories().length : 0} 个章节等你挑战</div>
          </button>
        </div>
        <div class="start-footer">
          <button class="btn-text" onclick="SHL.GameEngine.resetProgress(); SHL.UI.showStartScreen();">重置进度</button>
        </div>
      </div>
    `;
  };

  /* ================================================================
   * 3. 开始游戏
   * ================================================================ */

  ui.startGame = function(mode) {
    buildAppShell();
    bindEvents();

    // 启动 BGM（随机 bgm1 或 bgm2）
    AudioManager.startBgm(Math.random() > 0.5 ? 1 : 2);

    var round = engine.createRound(mode);
    if (!round) {
      engine.resetProgress();
      round = engine.createRound(mode);
    }

    if (round) {
      ui.renderGame(round);
      // 入场动画
      var area = document.getElementById("clause-area");
      if (area) {
        area.classList.add("clause-enter");
        setTimeout(function() { area.classList.remove("clause-enter"); }, 500);
      }
    }
  };

  /* ================================================================
   * 4. 渲染游戏界面
   * ================================================================ */

  ui.renderGame = function(round) {
    ui.renderClause(round);
    ui.renderOptions(round);
    ui.renderTopBar();

    var btnSubmit = document.getElementById("btn-submit");
    var btnNext = document.getElementById("btn-next");

    btnSubmit.style.display = "";
    btnSubmit.disabled = true;
    btnSubmit.classList.remove("btn-submit-ready");
    btnSubmit.textContent = "提交答案";
    btnNext.style.display = "none";

    document.getElementById("result-overlay").style.display = "none";

    document.getElementById("clause-area").scrollIntoView({ behavior: "smooth" });
  };

  /**
   * 渲染挖空条文
   */
  ui.renderClause = function(round) {
    var area = document.getElementById("clause-area");
    var text = round.clause.text;
    var blanks = round.blanks;

    var html = '<div class="clause-text">';
    var lastPos = 0;

    for (var i = 0; i < blanks.length; i++) {
      var blank = blanks[i];

      var before = escapeHtml(text.substring(lastPos, blank.start));
      html += '<span class="clause-segment">' + before + '</span>';

      var state = "";
      if (round.submitted) {
        var result = round.results[i];
        state = result.correct ? "correct" : "wrong";
      } else if (round.userAnswers[i]) {
        state = "filled";
        if (i === round.currentBlankIndex) state += " active";
      } else if (i === round.currentBlankIndex) {
        state = "active pulse-active";
      }

      html += '<span class="blank-slot ' + state + '" data-blank-index="' + i + '"';
      if (!round.submitted) {
        html += ' onclick="SHL.UI.handleBlankClick(' + i + ')"';
      }
      html += '>';

      if (round.submitted && !round.results[i].correct) {
        html += '<span class="blank-wrong-answer">' + escapeHtml(round.userAnswers[i] || "—") + '</span>';
        html += '<span class="blank-correct-answer">' + escapeHtml(round.results[i].correctWord) + '</span>';
        html += '<span class="blank-icon">✗</span>';
      } else if (round.submitted && round.results[i].correct) {
        html += escapeHtml(round.userAnswers[i]);
        html += '<span class="blank-icon correct-icon">✓</span>';
      } else if (round.userAnswers[i]) {
        html += '<span class="blank-filled-text">' + escapeHtml(round.userAnswers[i]) + '</span>';
      } else {
        html += '<span class="blank-placeholder">(' + (i + 1) + ')</span>';
      }

      html += '</span>';
      lastPos = blank.end;
    }

    var after = escapeHtml(text.substring(lastPos));
    html += '<span class="clause-segment">' + after + '</span>';
    html += '</div>';

    area.innerHTML = html;
  };

  /**
   * 渲染待选词
   */
  ui.renderOptions = function(round) {
    var grid = document.getElementById("options-grid");
    var html = "";

    for (var i = 0; i < round.options.length; i++) {
      var opt = round.options[i];
      var used = isOptionUsed(round, opt.word);

      var classes = "option-btn";
      if (round.submitted) {
        if (opt.isCorrect) classes += " option-correct";
        else classes += " option-disabled";
      } else if (used) {
        classes += " option-used";
      } else {
        classes += " option-available";
      }

      var onclick = "";
      if (!round.submitted && !used) {
        onclick = ' onclick="SHL.UI.handleOptionClick(' + i + ')"';
      }

      html += '<button class="' + classes + '"' + onclick + '>' + escapeHtml(opt.word) + '</button>';
    }

    grid.innerHTML = html;
  };

  function isOptionUsed(round, word) {
    for (var i = 0; i < round.userAnswers.length; i++) {
      if (round.userAnswers[i] === word) return true;
    }
    return false;
  }

  /**
   * 渲染顶部状态栏
   */
  ui.renderTopBar = function() {
    var scoreEl = document.getElementById("score-value");
    var comboEl = document.getElementById("combo-value");
    var progressEl = document.getElementById("progress-value");
    var modeLabel = document.getElementById("mode-label");
    var progressFill = document.getElementById("progress-bar-fill");

    if (scoreEl) scoreEl.textContent = engine.state.score;
    if (comboEl) {
      comboEl.textContent = "×" + engine.state.combo;
      if (engine.state.combo >= 5) {
        comboEl.classList.add("combo-hot");
      } else {
        comboEl.classList.remove("combo-hot");
      }
    }
    if (progressEl) progressEl.textContent = engine.state.totalRounds + "/398";
    if (modeLabel) modeLabel.textContent = engine.state.mode === "level" ? "关卡模式" : "无尽模式";

    // 进度条
    if (progressFill) {
      var pct = Math.min(100, (engine.state.totalRounds / 398) * 100);
      progressFill.style.width = pct + "%";
    }

    // 资料卡
    var round = engine.state.currentRound;
    if (round) {
      var idEl = document.getElementById("clause-id");
      var catEl = document.getElementById("clause-category");
      if (idEl) idEl.textContent = "第" + round.clause.id + "条";
      if (catEl) catEl.textContent = round.clause.category || "";
    }
  };

  /* ================================================================
   * 5. 交互处理（含动画 + 音效）
   * ================================================================ */

  var _lock = false;

  /**
   * 点击待选词 → 填入当前空位
   */
  ui.handleOptionClick = function(optionIndex) {
    if (_lock) return;
    var round = engine.state.currentRound;
    if (!round || round.submitted) return;

    var option = round.options[optionIndex];
    var blankIdx = round.currentBlankIndex;
    if (blankIdx >= round.blanks.length) return;

    // 跳过已填空位
    if (round.userAnswers[blankIdx]) {
      blankIdx = findNextEmptyBlank(round);
      if (blankIdx === -1) return;
      round.currentBlankIndex = blankIdx;
    }

    // 填入
    round.userAnswers[blankIdx] = option.word;

    // 飞入动画：从按钮飞到空位
    animateOptionFlyIn(optionIndex, blankIdx);

    // 音效
    AudioManager.play("interact");

    // 自动前进
    round.currentBlankIndex = findNextEmptyBlank(round);
    if (round.currentBlankIndex === -1) {
      round.currentBlankIndex = round.blanks.length;
    }

    // 延迟渲染（等待飞入动画）
    _lock = true;
    setTimeout(function() {
      ui.renderClause(round);
      ui.renderOptions(round);
      checkAllFilled(round);
      _lock = false;
    }, 180);
  };

  /**
   * 飞入动画：获取按钮和空位坐标，创建飞入元素
   */
  function animateOptionFlyIn(optionIndex, blankIndex) {
    var optionBtn = document.querySelectorAll(".option-btn")[optionIndex];
    var blankSlot = document.querySelector('.blank-slot[data-blank-index="' + blankIndex + '"]');
    if (!optionBtn || !blankSlot) return;

    var btnRect = optionBtn.getBoundingClientRect();
    var slotRect = blankSlot.getBoundingClientRect();

    var flyer = document.createElement("span");
    flyer.className = "fly-word";
    flyer.textContent = optionBtn.textContent;
    flyer.style.left = btnRect.left + btnRect.width / 2 + "px";
    flyer.style.top = btnRect.top + btnRect.height / 2 + "px";
    flyer.style.width = btnRect.width + "px";

    document.body.appendChild(flyer);

    // 触发动画
    requestAnimationFrame(function() {
      flyer.style.left = slotRect.left + slotRect.width / 2 + "px";
      flyer.style.top = slotRect.top + slotRect.height / 2 + "px";
      flyer.style.width = slotRect.width + "px";
      flyer.style.opacity = "0.8";
    });

    setTimeout(function() {
      if (flyer.parentNode) flyer.parentNode.removeChild(flyer);
    }, 200);
  }

  /**
   * 点击空位 → 撤回
   */
  ui.handleBlankClick = function(blankIndex) {
    if (_lock) return;
    var round = engine.state.currentRound;
    if (!round || round.submitted) return;

    if (round.userAnswers[blankIndex]) {
      round.userAnswers[blankIndex] = null;
      round.currentBlankIndex = blankIndex;
      AudioManager.play("hint");
    } else {
      round.currentBlankIndex = blankIndex;
    }

    ui.renderClause(round);
    ui.renderOptions(round);
    checkAllFilled(round);
  };

  function findNextEmptyBlank(round) {
    for (var i = 0; i < round.blanks.length; i++) {
      if (!round.userAnswers[i]) return i;
    }
    return -1;
  }

  function checkAllFilled(round) {
    var btn = document.getElementById("btn-submit");
    if (!btn) return;
    var allFilled = true;
    for (var i = 0; i < round.userAnswers.length; i++) {
      if (!round.userAnswers[i]) { allFilled = false; break; }
    }
    btn.disabled = !allFilled;
    if (allFilled) {
      btn.classList.add("btn-submit-ready");
      btn.textContent = "✓ 提交答案";
    } else {
      btn.classList.remove("btn-submit-ready");
      btn.textContent = "提交答案";
    }
  }

  /* ================================================================
   * 6. 提交 & 下一条
   * ================================================================ */

  ui.handleSubmit = function() {
    if (_lock) return;
    _lock = true;

    AudioManager.play("interact");

    var result = engine.checkAnswers();
    if (!result) { _lock = false; return; }

    var round = engine.state.currentRound;

    ui.renderClause(round);
    ui.renderOptions(round);

    // 逐空翻转动画
    for (var i = 0; i < result.results.length; i++) {
      (function(idx) {
        setTimeout(function() {
          highlightBlank(idx, result.results[idx].correct);
          if (result.results[idx].correct) {
            AudioManager.play("correct");
            spawnFloatText(idx, result);
          } else {
            AudioManager.play("wrong");
          }
        }, idx * 350);
      })(i);
    }

    // 汇总展示
    setTimeout(function() {
      ui.showResult(result);

      var btnSubmit = document.getElementById("btn-submit");
      var btnNext = document.getElementById("btn-next");
      if (btnSubmit) btnSubmit.style.display = "none";
      if (btnNext) { btnNext.style.display = ""; btnNext.focus(); }

      _lock = false;
    }, result.results.length * 350 + 300);

    engine.saveProgress();
    
    var newAchievements = engine.checkAchievements();
    if (newAchievements.length > 0) {
      // 如果有多个新成就，只弹最高的那个
      var ach = newAchievements[newAchievements.length - 1];
      ui.showAchievement(ach);
      // 标记所有新成就为已弹出
      for (var a = 0; a < newAchievements.length; a++) {
        engine.markAchievementShown(newAchievements[a].id);
      }
    }
  };

  ui.handleNext = function() {
    AudioManager.play("click");
    _lock = false;

    var round = engine.createRound(engine.state.mode);
    if (!round) {
      engine.resetProgress();
      round = engine.createRound(engine.state.mode);
    }

    if (round) {
      ui.renderGame(round);
      // 入场动画
      var area = document.getElementById("clause-area");
      if (area) {
        area.classList.add("clause-enter");
        setTimeout(function() { area.classList.remove("clause-enter"); }, 400);
      }
    }
  };

  /* ================================================================
   * 7. 结果显示 + 飘字
   * ================================================================ */

  ui.dismissResult = function() {
    var overlay = document.getElementById("result-overlay");
    if (overlay) overlay.style.display = "none";
    // 触发下一条
    ui.handleNext();
  };

  ui.showResult = function(result) {
    var overlay = document.getElementById("result-overlay");
    overlay.style.display = "flex";

    var iconEl = document.getElementById("result-icon");
    var titleEl = document.getElementById("result-title");
    var detailEl = document.getElementById("result-detail");
    var scoreEl = document.getElementById("result-score");
    var comboEl = document.getElementById("result-combo");

    if (result.allCorrect) {
      iconEl.textContent = "🎉";
      titleEl.textContent = "全部正确！";
      titleEl.style.color = "#16a34a";
      AudioManager.play("success");
    } else {
      iconEl.textContent = "💪";
      titleEl.textContent = "继续加油！";
      titleEl.style.color = "#ea580c";
      var correctCount = result.results.filter(function(r) { return r.correct; }).length;
      detailEl.textContent = "答对 " + correctCount + "/" + result.results.length + " 个空位";
      AudioManager.play("failed");
    }

    scoreEl.textContent = "+" + result.scoreGained + " 分";
    if (result.multiplier > 1) {
      comboEl.textContent = "连击 ×" + result.combo + "  (×" + result.multiplier.toFixed(1) + "倍率)";
      comboEl.style.color = "#f59e0b";
    } else if (result.comboBroken) {
      comboEl.textContent = "连击中断";
      comboEl.style.color = "#ef4444";
    } else {
      comboEl.textContent = "";
    }

    ui.renderTopBar();

    // 总得分飘字
    spawnFloatTotalScore(result.scoreGained, result.allCorrect);
  };

  /**
   * 单空正确 → 飘字 "+10"
   */
  function spawnFloatText(blankIndex, result) {
    var slot = document.querySelector('.blank-slot[data-blank-index="' + blankIndex + '"]');
    if (!slot) return;

    var rect = slot.getBoundingClientRect();
    var layer = document.getElementById("float-text-layer");
    if (!layer) return;

    var el = document.createElement("span");
    el.className = "float-score";
    el.textContent = result.results[blankIndex].correct ? "+10 ✓" : "✗";
    el.style.color = result.results[blankIndex].correct ? "#16a34a" : "#dc2626";
    el.style.left = rect.left + rect.width / 2 + "px";
    el.style.top = rect.top + "px";

    layer.appendChild(el);

    requestAnimationFrame(function() {
      el.classList.add("float-up");
    });

    setTimeout(function() {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 1200);
  }

  /**
   * 总分飘字
   */
  function spawnFloatTotalScore(score, allCorrect) {
    var layer = document.getElementById("float-text-layer");
    if (!layer) return;

    var el = document.createElement("span");
    el.className = "float-total-score";
    el.textContent = "+" + score;
    el.style.color = allCorrect ? "#f59e0b" : "#6b5b4f";
    el.style.left = "50%";
    el.style.top = "45%";

    layer.appendChild(el);

    requestAnimationFrame(function() {
      el.classList.add("float-total-up");
    });

    setTimeout(function() {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 2000);
  }

  function highlightBlank(index, correct) {
    var slot = document.querySelector('.blank-slot[data-blank-index="' + index + '"]');
    if (slot) {
      slot.classList.add(correct ? "flash-correct" : "flash-wrong");
    }
  }

  /* ================================================================
   * 8. 成就提示
   * ================================================================ */

  ui.showAchievement = function(achievement) {
    AudioManager.play("reward");

    // 创建全屏遮罩
    var backdrop = document.createElement("div");
    backdrop.className = "achievement-backdrop";
    backdrop.onclick = function() { dismissAchievement(backdrop); };

    // 粒子
    var particles = "";
    for (var p = 0; p < 8; p++) {
      particles += '<span class="ach-particle ach-particle-' + p + '"></span>';
    }

    backdrop.innerHTML = `
      <div class="achievement-card">
        ${particles}
        <div class="ach-icon-wrap">
          <span class="ach-icon">${achievement.icon}</span>
        </div>
        <div class="ach-label">🏆 成就解锁</div>
        <div class="ach-name">${achievement.name}</div>
        <div class="ach-desc">${achievement.desc}</div>
        <button class="ach-dismiss-btn" onclick="event.stopPropagation(); document.querySelector('.achievement-backdrop') && document.querySelector('.achievement-backdrop').remove();">收下！</button>
      </div>
    `;

    document.body.appendChild(backdrop);

    // 入场动画
    requestAnimationFrame(function() {
      backdrop.classList.add("ach-show");
    });

    // 自动消失
    setTimeout(function() {
      dismissAchievement(backdrop);
    }, 4000);
  };

  function dismissAchievement(backdrop) {
    if (!backdrop || !backdrop.parentNode) return;
    backdrop.classList.remove("ach-show");
    backdrop.classList.add("ach-hide");
    setTimeout(function() {
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
    }, 500);
  }

  /* ================================================================
   * 9. 辅助
   * ================================================================ */

  function escapeHtml(str) {
    var div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  /* ================================================================
   * DOM Ready
   * ================================================================ */

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", ui.init);
  } else {
    ui.init();
  }

  return ui;
})();
