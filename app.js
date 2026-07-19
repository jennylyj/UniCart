// ==========================================
// 1. DATA DATABASE (departments.js)
// ==========================================
const departments = window.departments || [];

// ==========================================
// 2. STATE STORE SYSTEM (store.js)
// ==========================================
const SCORE_KEY = 'unicart_user_scores';
const WISHLIST_KEY = 'unicart_wishlist';

const SUBJECTS = [
  '國文', '英文', '數A', '數B', '數甲', '數乙', '物理', '化學', '生物', '歷史', '地理', '公民', '自', '社', '術'
];

let state = {
  scores: loadScores(),
  wishlist: loadWishlist()
};

const listeners = new Set();

function loadScores() {
  try {
    const saved = localStorage.getItem(SCORE_KEY);
    if (saved) {
      return JSON.parse(saved);
    }
  } catch (e) {
    console.error('Error loading scores from localStorage', e);
  }
  
  const defaultScores = {};
  SUBJECTS.forEach(sub => {
    defaultScores[sub] = '';
  });
  return defaultScores;
}

function loadWishlist() {
  try {
    const saved = localStorage.getItem(WISHLIST_KEY);
    if (saved) {
      return JSON.parse(saved);
    }
  } catch (e) {
    console.error('Error loading wishlist from localStorage', e);
  }
  return [];
}

function saveScores() {
  try {
    localStorage.setItem(SCORE_KEY, JSON.stringify(state.scores));
  } catch (e) {
    console.error('Error saving scores to localStorage', e);
  }
}

function saveWishlist() {
  try {
    localStorage.setItem(WISHLIST_KEY, JSON.stringify(state.wishlist));
  } catch (e) {
    console.error('Error saving wishlist to localStorage', e);
  }
}

function notify() {
  listeners.forEach(listener => listener(state));
}

const store = {
  getScores() {
    return { ...state.scores };
  },
  
  getWishlist() {
    return [...state.wishlist].sort((a, b) => a.rank_order - b.rank_order);
  },
  
  updateScore(subject, value) {
    if (state.scores.hasOwnProperty(subject)) {
      if (value === '' || value === null || value === undefined) {
        state.scores[subject] = '';
      } else {
        const num = parseFloat(value);
        state.scores[subject] = isNaN(num) ? '' : Math.min(60, Math.max(0, num));
      }
      saveScores();
      notify();
    }
  },
  
  clearScores() {
    SUBJECTS.forEach(sub => {
      state.scores[sub] = '';
    });
    saveScores();
    notify();
  },
  
  addToWishlist(dept_id) {
    const exists = state.wishlist.some(item => item.dept_id === dept_id);
    if (!exists) {
      const maxRank = state.wishlist.reduce((max, item) => Math.max(max, item.rank_order), 0);
      state.wishlist.push({
        dept_id,
        rank_order: maxRank + 1
      });
      saveWishlist();
      notify();
      return true;
    }
    return false;
  },
  
  removeFromWishlist(dept_id) {
    const initialLength = state.wishlist.length;
    state.wishlist = state.wishlist.filter(item => item.dept_id !== dept_id);
    
    state.wishlist.sort((a, b) => a.rank_order - b.rank_order);
    state.wishlist.forEach((item, index) => {
      item.rank_order = index + 1;
    });
    
    if (state.wishlist.length !== initialLength) {
      saveWishlist();
      notify();
      return true;
    }
    return false;
  },
  
  updateWishlistOrder(orderedDeptIds) {
    const newWishlist = [];
    orderedDeptIds.forEach((dept_id, index) => {
      newWishlist.push({
        dept_id,
        rank_order: index + 1
      });
    });
    state.wishlist = newWishlist;
    saveWishlist();
    notify();
  },
  
  clearWishlist() {
    state.wishlist = [];
    saveWishlist();
    notify();
  },
  
  subscribe(listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }
};

// ==========================================
// 3. CALCULATION ENGINE (calculator.js)
// ==========================================
function calculateWeightedScore(department, userScores) {
  const weights = department.admission_data.subjects_weights;
  let weightedScore = 0;
  let isEligible = true;
  const missingSubjects = [];

  for (const [subject, weight] of Object.entries(weights)) {
    const score = userScores[subject];
    if (score === '' || score === null || score === undefined) {
      isEligible = false;
      missingSubjects.push(subject);
    } else {
      weightedScore += score * weight;
    }
  }

  return {
    weightedScore: isEligible ? Math.round(weightedScore * 100) / 100 : 0,
    isEligible,
    missingSubjects
  };
}

function assessRisk(department, userWeightedScore, isEligible) {
  if (!isEligible) {
    return {
      status: 'incomplete',
      label: '不符採計',
      diff: null,
      class: 'status-incomplete'
    };
  }

  const historical = department.admission_data.historical_min_scores;
  const refYear = historical['114'] ? '114' : (historical['113'] ? '113' : (historical['112'] ? '112' : null));
  
  if (!refYear) {
    return {
      status: 'unknown',
      label: '無歷年資料',
      diff: null,
      class: 'status-unknown'
    };
  }

  const minScore = historical[refYear];
  const diff = userWeightedScore - minScore;

  if (diff > 0) {
    return {
      status: 'safe',
      label: '低於我分數',
      diff: Math.round(diff * 100) / 100,
      class: 'status-safe'
    };
  } else if (diff >= -10) {
    return {
      status: 'borderline',
      label: '高於我0~10級分',
      diff: Math.round(diff * 100) / 100,
      class: 'status-borderline'
    };
  } else {
    return {
      status: 'unlikely',
      label: '落後10+分',
      diff: Math.round(diff * 100) / 100,
      class: 'status-unlikely'
    };
  }
}

// ==========================================
// 4. DRAG & DROP MODULE (dragdrop.js)
// ==========================================
function initDragAndDrop(container, onReorder) {
  let dragSourceEl = null;

  container.addEventListener('dragstart', (e) => {
    const target = e.target.closest('[draggable="true"]');
    if (!target) return;
    
    dragSourceEl = target;
    target.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', target.dataset.id);
    
    setTimeout(() => {
      target.style.opacity = '0.4';
    }, 0);
  });

  container.addEventListener('dragend', (e) => {
    const target = e.target.closest('[draggable="true"]');
    if (!target) return;
    
    target.classList.remove('dragging');
    target.style.opacity = '1';
    
    const items = container.querySelectorAll('[draggable="true"]');
    items.forEach(item => {
      item.classList.remove('drag-over-top', 'drag-over-bottom');
    });

    const orderedIds = [...container.querySelectorAll('[draggable="true"]')].map(
      el => el.dataset.id
    );
    onReorder(orderedIds);
  });

  container.addEventListener('dragover', (e) => {
    e.preventDefault();
    const draggingEl = container.querySelector('.dragging');
    if (!draggingEl) return;
    
    e.dataTransfer.dropEffect = 'move';
    
    const afterElement = getDragAfterElement(container, e.clientY);
    if (afterElement == null) {
      container.appendChild(draggingEl);
    } else {
      container.insertBefore(draggingEl, afterElement);
    }
  });
}

function getDragAfterElement(container, y) {
  const draggableElements = [...container.querySelectorAll('[draggable="true"]:not(.dragging)')];
  
  return draggableElements.reduce((closest, child) => {
    const box = child.getBoundingClientRect();
    const offset = y - box.top - box.height / 2;
    
    if (offset < 0 && offset > closest.offset) {
      return { offset: offset, element: child };
    } else {
      return closest;
    }
  }, { offset: Number.NEGATIVE_INFINITY }).element;
}

// ==========================================
// 5. MAIN CONTROLLER LOGIC (app.js)
// ==========================================

// ID to Subject Mapping
const inputMapping = {
  'score-chinese': '國文',
  'score-english': '英文',
  'score-mathA': '數A',
  'score-mathB': '數B',
  'score-mathA-ast': '數甲',
  'score-mathB-ast': '數乙',
  'score-physics': '物理',
  'score-chemistry': '化學',
  'score-biology': '生物',
  'score-history': '歷史',
  'score-geography': '地理',
  'score-civics': '公民',
  'score-science': '自',
  'score-society': '社',
  'score-art': '術'
};

const MOCK_HIGH_SCORES = {
  '國文': 52, '英文': 55, '數A': 50, '數B': 48, '數甲': 51, '數乙': 52,
  '物理': 53, '化學': 52, '生物': 50, '歷史': 48, '地理': 46, '公民': 48,
  '自': 50, '社': 50, '術': 40
};

const MOCK_MED_SCORES = {
  '國文': 42, '英文': 45, '數A': 40, '數B': 45, '數甲': 38, '數乙': 40,
  '物理': 40, '化學': 39, '生物': 42, '歷史': 45, '地理': 44, '公民': 42,
  '自': 42, '社': 42, '術': 30
};

// DOM Elements
const gridEl = document.getElementById('depts-grid');
const wishlistContainerEl = document.getElementById('wishlist-items-container');
const wishlistCountEl = document.getElementById('wishlist-count');
const wishlistEmptyEl = document.getElementById('wishlist-empty');
const sidebarFooterEl = document.getElementById('sidebar-footer');

const statTotalEl = document.getElementById('stat-num-total');
const statSafeEl = document.getElementById('stat-num-safe');
const statBorderlineEl = document.getElementById('stat-num-borderline');
// const statReachEl = document.getElementById('stat-num-reach');

const searchInputEl = document.getElementById('search-dept');
const filterClusterEl = document.getElementById('filter-cluster');
const filterRegionEl = document.getElementById('filter-region');
const filterRiskEl = document.getElementById('filter-risk');

const detailModalEl = document.getElementById('detail-modal');
const modalCloseEl = document.getElementById('modal-close');
const infoModalEl = document.getElementById('info-modal');
const infoModalCloseEl = document.getElementById('info-modal-close');
const btnInfoEl = document.getElementById('btn-theme-info');

function init() {
  // Bind score inputs
  Object.entries(inputMapping).forEach(([id, subject]) => {
    const input = document.getElementById(id);
    if (input) {
      input.addEventListener('input', (e) => {
        let val = e.target.value;
        if (val !== '') {
          val = parseFloat(val);
        }
        store.updateScore(subject, val);
      });
    }
  });

  // Bind quick fill buttons
  document.getElementById('btn-fill-high').addEventListener('click', () => {
    Object.entries(MOCK_HIGH_SCORES).forEach(([sub, val]) => {
      store.updateScore(sub, val);
    });
  });

  document.getElementById('btn-fill-med').addEventListener('click', () => {
    Object.entries(MOCK_MED_SCORES).forEach(([sub, val]) => {
      store.updateScore(sub, val);
    });
  });

  document.getElementById('btn-clear-scores').addEventListener('click', () => {
    store.clearScores();
  });

  // Bind filters
  const triggerRender = () => {
    const currentState = {
      scores: store.getScores(),
      wishlist: store.getWishlist()
    };
    renderDeptsGrid(currentState);
  };

  searchInputEl.addEventListener('input', triggerRender);
  filterClusterEl.addEventListener('change', triggerRender);
  filterRegionEl.addEventListener('change', triggerRender);
  filterRiskEl.addEventListener('change', triggerRender);

  // Bind wishlist clear
  document.getElementById('btn-clear-wishlist').addEventListener('click', () => {
    if (confirm('確定要清空您的志願購物車嗎？')) {
      store.clearWishlist();
    }
  });

  // Bind wishlist export
  document.getElementById('btn-export-wishlist').addEventListener('click', exportWishlist);

  // Bind modals
  btnInfoEl.addEventListener('click', () => {
    infoModalEl.classList.add('active');
  });

  infoModalCloseEl.addEventListener('click', () => {
    infoModalEl.classList.remove('active');
  });

  modalCloseEl.addEventListener('click', () => {
    detailModalEl.classList.remove('active');
  });

  [infoModalEl, detailModalEl].forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        modal.classList.remove('active');
      }
    });
  });

  // Subscribe to Store Changes
  store.subscribe(updateUI);

  // Initial render
  const initialAppState = {
    scores: store.getScores(),
    wishlist: store.getWishlist()
  };
  updateUI(initialAppState);
}

function updateUI(appState) {
  // Sync score inputs with store values
  Object.entries(inputMapping).forEach(([id, subject]) => {
    const input = document.getElementById(id);
    if (input) {
      input.value = appState.scores[subject] !== '' ? appState.scores[subject] : '';
    }
  });

  renderDeptsGrid(appState);
  renderWishlist(appState);
  updateStats(appState);
}

function renderDeptsGrid(appState) {
  const searchVal = searchInputEl.value.trim().toLowerCase();
  const clusterVal = filterClusterEl.value;
  const regionVal = filterRegionEl.value;
  const riskVal = filterRiskEl.value;

  gridEl.innerHTML = '';

  const normalizeStr = (str) => str.toLowerCase().replace(/台/g, '臺');
  const normalizedSearch = normalizeStr(searchVal);

  const userHasScores = Object.values(appState.scores).some(val => val !== '' && val !== null && val !== undefined);

  const filteredDepts = departments.filter(dept => {
    if (normalizedSearch) {
      const matchSchool = normalizeStr(dept.school_name).includes(normalizedSearch);
      const matchDept = normalizeStr(dept.dept_name).includes(normalizedSearch);
      if (!matchSchool && !matchDept) return false;
    }

    if (clusterVal && dept.cluster !== clusterVal) return false;
    if (regionVal && dept.region !== regionVal) return false;

    const { weightedScore, isEligible } = calculateWeightedScore(dept, appState.scores);
    const historical = dept.admission_data.historical_min_scores;
    const refYear = historical['114'] ? '114' : (historical['113'] ? '113' : (historical['112'] ? '112' : null));

    if (userHasScores) {
      if (!isEligible) {
        return riskVal === 'incomplete';
      }
      
      if (refYear) {
        const minScore = historical[refYear];
        const diff = weightedScore - minScore;
        
        // Hide if admission score is > 10 points higher than user score
        if (diff < -10) return false;
        
        if (riskVal) {
          if (riskVal === 'safe' && diff <= 0) return false;
          if (riskVal === 'borderline' && (diff > 0 || diff < -10)) return false;
          if (riskVal === 'incomplete') return false;
        }
      } else {
        if (riskVal) return false;
      }
    } else {
      if (riskVal) {
        if (riskVal === 'incomplete') return !isEligible;
        return false;
      }
    }

    return true;
  });

  if (filteredDepts.length === 0) {
    gridEl.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 3rem; color: var(--text-muted);">
        <i class="fa-solid fa-folder-open fa-2x" style="margin-bottom: 0.5rem; opacity: 0.5;"></i>
        <p>沒有符合篩選條件的校系</p>
      </div>
    `;
    return;
  }

  filteredDepts.forEach(dept => {
    const isInWishlist = appState.wishlist.some(item => item.dept_id === dept.dept_id);
    const { weightedScore, isEligible } = calculateWeightedScore(dept, appState.scores);
    const risk = assessRisk(dept, weightedScore, isEligible);

    const weightItems = Object.entries(dept.admission_data.subjects_weights)
      .map(([sub, w]) => `${sub}x${w}`)
      .join(', ');

    const targetHistory = dept.admission_data.historical_min_scores['114'] || dept.admission_data.historical_min_scores['113'] || dept.admission_data.historical_min_scores['112'] || '--';

    const card = document.createElement('div');
    card.className = 'dept-card';
    card.dataset.id = dept.dept_id;

    // Apply color backgrounds if scores entered
    if (userHasScores && isEligible) {
      const historical = dept.admission_data.historical_min_scores;
      const refYear = historical['114'] ? '114' : (historical['113'] ? '113' : (historical['112'] ? '112' : null));
      if (refYear) {
        const minScore = historical[refYear];
        const diff = weightedScore - minScore;
        if (diff > 0) {
          card.classList.add('card-safe');
        } else if (diff >= -10) {
          card.classList.add('card-borderline');
        }
      }
    }

    card.innerHTML = `
      <div class="dept-card-header">
        <div class="school-info">
          <h3>${dept.school_name}</h3>
          <p>${dept.dept_name}</p>
        </div>
        <button class="btn-card-add ${isInWishlist ? 'added' : ''}" title="${isInWishlist ? '已加入購物車' : '加入志願購物車'}">
          <i class="fa-solid ${isInWishlist ? 'fa-check' : 'fa-plus'}"></i>
        </button>
      </div>
      <div class="dept-badges">
        <span class="badge badge-cluster">${dept.cluster}學群</span>
        <span class="badge badge-region">${dept.region}</span>
        <span class="badge">代碼: ${dept.dept_id}</span>
      </div>
      <div class="dept-details-preview">
        <div>
          <div class="detail-item-title">採計加權比重</div>
          <div class="detail-item-val weights-list">
            <span class="weight-tag" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 130px;">
              ${weightItems}
            </span>
          </div>
        </div>
        <div>
          <div class="detail-item-title">採計錄取基準 / 名額</div>
          <div class="detail-item-val">${targetHistory}分 / ${dept.admission_data.quota}名</div>
        </div>
      </div>
      <div class="risk-indicator">
        <div class="user-calc-score">
          加權預估: <span>${isEligible ? weightedScore.toFixed(2) : '--'}</span>
        </div>
        <span class="status-badge ${risk.class}">${risk.label}</span>
      </div>
    `;

    card.addEventListener('click', (e) => {
      if (e.target.closest('.btn-card-add')) return;
      openDetailsModal(dept, weightedScore, isEligible, risk);
    });

    const addBtn = card.querySelector('.btn-card-add');
    if (!isInWishlist) {
      addBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        store.addToWishlist(dept.dept_id);
      });
    }

    gridEl.appendChild(card);
  });
}

function renderWishlist(appState) {
  const wishlistItems = appState.wishlist.map(item => {
    const dept = departments.find(d => d.dept_id === item.dept_id);
    return { ...item, dept };
  }).filter(item => item.dept !== undefined);

  wishlistCountEl.textContent = `已選 ${wishlistItems.length}`;

  const items = wishlistContainerEl.querySelectorAll('.wishlist-item');
  items.forEach(item => item.remove());

  if (wishlistItems.length === 0) {
    wishlistEmptyEl.style.display = 'flex';
    sidebarFooterEl.style.display = 'none';
    return;
  }

  wishlistEmptyEl.style.display = 'none';
  sidebarFooterEl.style.display = 'block';

  wishlistItems.forEach((item, index) => {
    const { weightedScore, isEligible } = calculateWeightedScore(item.dept, appState.scores);
    const risk = assessRisk(item.dept, weightedScore, isEligible);

    const itemEl = document.createElement('div');
    itemEl.className = 'wishlist-item';
    itemEl.draggable = true;
    itemEl.dataset.id = item.dept_id;
    
    itemEl.innerHTML = `
      <div class="drag-handle">
        <i class="fa-solid fa-grip-vertical"></i>
      </div>
      <div class="wishlist-rank">${index + 1}</div>
      <div class="wishlist-item-main">
        <div class="wishlist-item-school" title="${item.dept.school_name}">${item.dept.school_name}</div>
        <div class="wishlist-item-dept" title="${item.dept.dept_name}">${item.dept.dept_name}</div>
      </div>
      <div class="wishlist-item-score-details">
        <div class="wishlist-item-calc-score">
          <span>${isEligible ? weightedScore.toFixed(1) : '--'}</span>
        </div>
        <span class="status-badge ${risk.class}">${risk.label}</span>
      </div>
      <button class="btn-item-delete" title="移除志願">
        <i class="fa-solid fa-xmark"></i>
      </button>
    `;

    itemEl.querySelector('.btn-item-delete').addEventListener('click', (e) => {
      e.stopPropagation();
      store.removeFromWishlist(item.dept_id);
    });

    wishlistContainerEl.appendChild(itemEl);
  });

  initDragAndDrop(wishlistContainerEl, (newOrderIds) => {
    store.updateWishlistOrder(newOrderIds);
  });
}

function updateStats(appState) {
  const wishlistItems = appState.wishlist.map(item => {
    const dept = departments.find(d => d.dept_id === item.dept_id);
    return dept;
  }).filter(Boolean);

  let safe = 0;
  let borderline = 0;
  const userHasScores = Object.values(appState.scores).some(val => val !== '' && val !== null && val !== undefined);

  wishlistItems.forEach(dept => {
    const { weightedScore, isEligible } = calculateWeightedScore(dept, appState.scores);
    if (userHasScores && isEligible) {
      const historical = dept.admission_data.historical_min_scores;
      const refYear = historical['114'] ? '114' : (historical['113'] ? '113' : (historical['112'] ? '112' : null));
      if (refYear) {
        const minScore = historical[refYear];
        const diff = weightedScore - minScore;
        if (diff > 0) safe++;
        else if (diff >= -10) borderline++;
      }
    }
  });

  statTotalEl.textContent = wishlistItems.length;
  statSafeEl.textContent = safe;
  statBorderlineEl.textContent = borderline;
}

function openDetailsModal(dept, weightedScore, isEligible, risk) {
  document.getElementById('modal-title').textContent = `${dept.school_name} - ${dept.dept_name}`;
  
  const weightLines = Object.entries(dept.admission_data.subjects_weights)
    .map(([sub, w]) => `<strong>${sub}</strong> (加權 ${w})`)
    .join('、');
  document.getElementById('modal-admission-weights').innerHTML = weightLines;
  
  document.getElementById('modal-quota').textContent = `${dept.admission_data.quota} 人`;
  
  const coursesListEl = document.getElementById('modal-courses-list');
  coursesListEl.innerHTML = '';
  dept.core_courses.forEach(course => {
    const courseEl = document.createElement('div');
    courseEl.className = 'course-item';
    courseEl.innerHTML = `<i class="fa-solid fa-book-bookmark" style="color: var(--color-accent); margin-right: 0.5rem;"></i> ${course}`;
    coursesListEl.appendChild(courseEl);
  });

  const hist = dept.admission_data.historical_min_scores;
  let histText = '';
  if (hist['114']) histText += `114年最低分：<strong>${hist['114']} 分</strong>`;
  if (hist['113']) {
    if (histText) histText += ' &nbsp;&nbsp;|&nbsp;&nbsp; ';
    histText += `113年最低分：<strong>${hist['113']} 分</strong>`;
  }
  document.getElementById('modal-history-scores').innerHTML = histText;

  const webLink = document.getElementById('modal-link-website');
  const currLink = document.getElementById('modal-link-curriculum');
  
  webLink.href = dept.website_url;
  currLink.href = dept.curriculum_url;

  detailModalEl.classList.add('active');
}

function exportWishlist() {
  const scores = store.getScores();
  const wishlist = store.getWishlist();
  
  if (wishlist.length === 0) {
    alert('您的購物車中目前沒有志願！');
    return;
  }

  let text = `UniCart 志願選填購物車 - 匯出清單\r\n`;
  text += `產出時間: ${new Date().toLocaleString()}\r\n`;
  text += `--------------------------------------------------\r\n`;
  text += `【使用者原始分數】\r\n`;
  
  const scoreStrings = [];
  Object.entries(scores).forEach(([sub, score]) => {
    if (score !== '') {
      scoreStrings.push(`${sub}: ${score}級分`);
    }
  });
  text += scoreStrings.length > 0 ? scoreStrings.join(' | ') : '尚未輸入成績';
  text += `\r\n--------------------------------------------------\r\n`;
  text += `【志願序排序結果 (共 ${wishlist.length} 個志願)】\r\n\r\n`;

  wishlist.forEach((item, index) => {
    const dept = departments.find(d => d.dept_id === item.dept_id);
    if (!dept) return;

    const { weightedScore, isEligible } = calculateWeightedScore(dept, scores);
    const risk = assessRisk(dept, weightedScore, isEligible);
    const targetHistory = dept.admission_data.historical_min_scores['114'] || dept.admission_data.historical_min_scores['113'] || '--';

    text += `${index + 1}. [代碼 ${dept.dept_id}] ${dept.school_name} ${dept.dept_name}\r\n`;
    text += `   - 落點風險: ${risk.label}\r\n`;
    text += `   - 您的加權分數: ${isEligible ? weightedScore.toFixed(2) : '不符採計 (缺科目分數)'}\r\n`;
    text += `   - 歷年錄取分數參考: ${targetHistory} 分\r\n\r\n`;
  });

  text += `--------------------------------------------------\r\n`;
  text += `* 聲明：本清單由 UniCart 系統生成。落點分析僅供參考，實際分發請依大考中心公告為準。\r\n`;

  navigator.clipboard.writeText(text).then(() => {
    alert('志願清單已成功複製到剪貼簿！您可以直接貼上至 Line 或文件分享。\r\n\r\n系統同時將開始為您下載文字檔。');
  }).catch(err => {
    console.error('Could not copy text: ', err);
  });

  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `UniCart_志願選填清單_${new Date().toISOString().slice(0, 10)}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Start application
document.addEventListener('DOMContentLoaded', init);
