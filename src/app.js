const STORAGE_KEYS = {
  reviewerId: "image-review-reviewer-id",
  currentIndex: "image-review-current-index",
  order: "image-review-order",
  activeView: "image-review-active-view",
};

function parseImageList(text) {
  if (!text || !text.trim()) {
    return [];
  }

  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && /^\d+\thttps?:\/\//.test(line))
    .map((line) => {
      const parts = line.split("\t");
      return {
        id: Number(parts[0]),
        characterfullUrl: parts[1],
        halfbodyUrl: parts[2],
      };
    })
    .filter((record) => record.id && record.characterfullUrl && record.halfbodyUrl);
}

function loadDefaultRecords(sourceText, fallbackRecords = []) {
  const parsedRecords = parseImageList(sourceText);
  return parsedRecords.length ? parsedRecords : fallbackRecords;
}

function createReviewerId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `reviewer-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getOrCreateReviewerId(storage, generator = createReviewerId) {
  const existing = storage.getItem(STORAGE_KEYS.reviewerId);
  if (existing) {
    return existing;
  }

  const reviewerId = generator();
  storage.setItem(STORAGE_KEYS.reviewerId, reviewerId);
  return reviewerId;
}

function getOrderedRecords(records, order = "asc") {
  const list = Array.isArray(records) ? [...records] : [];
  return order === "desc" ? list.reverse() : list;
}

function upsertReview(
  reviews,
  reviewerId,
  recordId,
  field,
  decision,
  updatedAt = new Date().toISOString(),
) {
  const next = { ...reviews };
  const recordKey = String(recordId);
  const recordReviews = { ...(next[recordKey] || {}) };
  const reviewerReview = { ...(recordReviews[reviewerId] || {}) };

  reviewerReview[field] = decision;
  reviewerReview.updatedAt = updatedAt;
  recordReviews[reviewerId] = reviewerReview;
  next[recordKey] = recordReviews;

  return next;
}

function removeReviewField(reviews, reviewerId, recordId, field) {
  const next = { ...reviews };
  const recordKey = String(recordId);
  const recordReviews = { ...(next[recordKey] || {}) };
  const reviewerReview = { ...(recordReviews[reviewerId] || {}) };

  delete reviewerReview[field];

  if (!reviewerReview.characterfull && !reviewerReview.halfbody) {
    delete recordReviews[reviewerId];
  } else {
    reviewerReview.updatedAt = new Date().toISOString();
    recordReviews[reviewerId] = reviewerReview;
  }

  if (Object.keys(recordReviews).length === 0) {
    delete next[recordKey];
  } else {
    next[recordKey] = recordReviews;
  }

  return next;
}

function formatDecision(decision) {
  if (decision === "pass") {
    return "过关";
  }

  if (decision === "fail") {
    return "不过关";
  }

  return "未评价";
}

function safeParse(value, fallback) {
  if (!value) {
    return fallback;
  }

  try {
    return JSON.parse(value);
  } catch (_error) {
    return fallback;
  }
}

function loadLocalState(storage) {
  return {
    reviewerId: getOrCreateReviewerId(storage),
    currentIndex: Number(storage.getItem(STORAGE_KEYS.currentIndex) || 0),
    order: storage.getItem(STORAGE_KEYS.order) === "desc" ? "desc" : "asc",
    activeView: storage.getItem(STORAGE_KEYS.activeView) === "results" ? "results" : "review",
  };
}

function saveLocalState(storage, state) {
  storage.setItem(STORAGE_KEYS.currentIndex, String(state.currentIndex || 0));
  storage.setItem(STORAGE_KEYS.order, state.order || "asc");
  storage.setItem(STORAGE_KEYS.activeView, state.activeView || "review");
  if (state.reviewerId) {
    storage.setItem(STORAGE_KEYS.reviewerId, state.reviewerId);
  }
}

function clampIndex(index, total) {
  if (!total) {
    return 0;
  }

  return Math.min(Math.max(index, 0), total - 1);
}

function countVotes(recordReviews, field, predicate = () => true) {
  const counts = {
    pass: 0,
    fail: 0,
    reviewedCount: 0,
  };

  for (const [reviewerId, review] of Object.entries(recordReviews || {})) {
    if (!predicate(reviewerId, review)) {
      continue;
    }

    const decision = review[field];
    if (decision === "pass" || decision === "fail") {
      counts[decision] += 1;
      counts.reviewedCount += 1;
    }
  }

  return counts;
}

function formatVoteSummary(counts) {
  if (!counts.reviewedCount) {
    return "无人评审";
  }

  const parts = [];
  if (counts.pass) {
    parts.push(`${counts.pass} 过关`);
  }
  if (counts.fail) {
    parts.push(`${counts.fail} 不过关`);
  }

  return parts.join(" / ");
}

function getLatestUpdatedAt(recordReviews) {
  let latest = "";

  for (const review of Object.values(recordReviews || {})) {
    if (review.updatedAt && review.updatedAt > latest) {
      latest = review.updatedAt;
    }
  }

  return latest;
}

function summarizeRecordReviews(recordReviews = {}, currentReviewerId = "") {
  const myReview = recordReviews[currentReviewerId] || {};
  const otherPredicate = (reviewerId) => reviewerId !== currentReviewerId;
  const reviewerIds = Object.keys(recordReviews);
  const summary = {
    reviewerCount: reviewerIds.length,
    otherReviewerCount: reviewerIds.filter((reviewerId) => reviewerId !== currentReviewerId).length,
    myReview: {
      characterfull: myReview.characterfull || "pending",
      halfbody: myReview.halfbody || "pending",
    },
    other: {
      characterfull: countVotes(recordReviews, "characterfull", otherPredicate),
      halfbody: countVotes(recordReviews, "halfbody", otherPredicate),
    },
    all: {
      characterfull: countVotes(recordReviews, "characterfull"),
      halfbody: countVotes(recordReviews, "halfbody"),
    },
    updatedAt: getLatestUpdatedAt(recordReviews),
  };

  summary.other.characterfull.summaryText = formatVoteSummary(summary.other.characterfull);
  summary.other.halfbody.summaryText = formatVoteSummary(summary.other.halfbody);
  summary.all.characterfull.summaryText = formatVoteSummary(summary.all.characterfull);
  summary.all.halfbody.summaryText = formatVoteSummary(summary.all.halfbody);

  const hasConflict =
    (summary.all.characterfull.pass > 0 && summary.all.characterfull.fail > 0) ||
    (summary.all.halfbody.pass > 0 && summary.all.halfbody.fail > 0);
  const anyReviewed =
    summary.all.characterfull.reviewedCount > 0 ||
    summary.all.halfbody.reviewedCount > 0;

  summary.status = hasConflict ? "有分歧" : anyReviewed ? "已评审" : "待评审";
  return summary;
}

function getReviewSummary(records, reviews, currentReviewerId) {
  const summary = {
    totalRecords: records.length,
    myCompletedRecords: 0,
    sharedReviewedRecords: 0,
    conflictedRecords: 0,
    otherReviewedRecords: 0,
  };

  for (const record of records) {
    const recordSummary = summarizeRecordReviews(reviews[String(record.id)] || {}, currentReviewerId);

    if (
      recordSummary.myReview.characterfull !== "pending" &&
      recordSummary.myReview.halfbody !== "pending"
    ) {
      summary.myCompletedRecords += 1;
    }

    if (recordSummary.status !== "待评审") {
      summary.sharedReviewedRecords += 1;
    }

    if (recordSummary.status === "有分歧") {
      summary.conflictedRecords += 1;
    }

    if (
      recordSummary.other.characterfull.reviewedCount > 0 ||
      recordSummary.other.halfbody.reviewedCount > 0
    ) {
      summary.otherReviewedRecords += 1;
    }
  }

  return summary;
}

function buildResultsRows(records, reviews, currentReviewerId) {
  return records.map((record) => {
    const summary = summarizeRecordReviews(reviews[String(record.id)] || {}, currentReviewerId);
    return {
      id: record.id,
      characterfullUrl: record.characterfullUrl,
      halfbodyUrl: record.halfbodyUrl,
      myCharacterfullDecision: summary.myReview.characterfull,
      myHalfbodyDecision: summary.myReview.halfbody,
      otherCharacterfullSummary: summary.other.characterfull.summaryText,
      otherHalfbodySummary: summary.other.halfbody.summaryText,
      reviewerCount: summary.reviewerCount,
      status: summary.status,
      updatedAt: summary.updatedAt || "",
    };
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatTimestamp(value) {
  if (!value) {
    return "-";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString("zh-CN", { hour12: false });
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed: ${response.status}`);
  }

  return response.json();
}

async function createBrowserApp(storage) {
  const localState = loadLocalState(storage);
  const state = {
    reviewerId: localState.reviewerId,
    currentIndex: localState.currentIndex,
    order: localState.order,
    activeView: localState.activeView,
    records: [],
    reviews: {},
    resultsSearch: "",
    errorMessage: "",
    lastSyncAt: "",
    isLoading: true,
  };

  const elements = {
    navButtons: Array.from(document.querySelectorAll("[data-view-target]")),
    orderButtons: Array.from(document.querySelectorAll("[data-order]")),
    views: Array.from(document.querySelectorAll("[data-view]")),
    sourceStatus: document.querySelector("#source-status"),
    syncStatus: document.querySelector("#sync-status"),
    reviewEmpty: document.querySelector("#review-empty"),
    reviewContent: document.querySelector("#review-content"),
    progressText: document.querySelector("#progress-text"),
    recordStatus: document.querySelector("#record-status"),
    currentRecordMeta: document.querySelector("#current-record-meta"),
    currentImages: document.querySelector("#current-images"),
    prevButton: document.querySelector("#prev-button"),
    nextButton: document.querySelector("#next-button"),
    summaryCards: document.querySelector("#summary-cards"),
    resultsSearch: document.querySelector("#results-search"),
    resultsMeta: document.querySelector("#results-meta"),
    resultsBody: document.querySelector("#results-body"),
    resultsEmpty: document.querySelector("#results-empty"),
  };

  bindEvents();
  await bootstrap();

  window.setInterval(() => {
    refreshReviews().catch((error) => {
      state.errorMessage = error.message;
      renderStatuses();
    });
  }, 5000);

  function bindEvents() {
    for (const button of elements.navButtons) {
      button.addEventListener("click", () => {
        state.activeView = button.dataset.viewTarget;
        persistState();
        renderNavigation();
      });
    }

    for (const button of elements.orderButtons) {
      button.addEventListener("click", () => {
        const nextOrder = button.dataset.order;
        if (!nextOrder || nextOrder === state.order) {
          return;
        }

        const currentRecord = getCurrentRecord();
        state.order = nextOrder;
        const orderedRecords = getOrderedRecords(state.records, state.order);
        state.currentIndex = currentRecord
          ? Math.max(orderedRecords.findIndex((record) => record.id === currentRecord.id), 0)
          : 0;
        persistState();
        render();
      });
    }

    elements.prevButton.addEventListener("click", () => {
      state.currentIndex = clampIndex(state.currentIndex - 1, state.records.length);
      persistState();
      renderReview();
    });

    elements.nextButton.addEventListener("click", () => {
      state.currentIndex = clampIndex(state.currentIndex + 1, state.records.length);
      persistState();
      renderReview();
    });

    elements.currentImages.addEventListener("click", async (event) => {
      const target = event.target.closest("[data-decision][data-field]");
      if (!target) {
        return;
      }

      const record = getCurrentRecord();
      if (!record) {
        return;
      }

      const field = target.dataset.field;
      const decision = target.dataset.decision;
      const currentSummary = summarizeRecordReviews(
        state.reviews[String(record.id)] || {},
        state.reviewerId,
      );
      const currentDecision = currentSummary.myReview[field];

      try {
        state.errorMessage = "";
        const payload = {
          reviewerId: state.reviewerId,
          recordId: record.id,
          field,
          decision: currentDecision === decision ? null : decision,
        };
        const response = await fetchJson("/api/reviews", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        state.reviews = response.reviews || {};
        state.lastSyncAt = new Date().toISOString();
        render();
      } catch (error) {
        state.errorMessage = error.message;
        renderStatuses();
      }
    });

    elements.resultsSearch.addEventListener("input", () => {
      state.resultsSearch = elements.resultsSearch.value.trim().toLowerCase();
      renderResults();
    });
  }

  async function bootstrap() {
    try {
      const response = await fetchJson("/api/bootstrap");
      state.records = response.records || [];
      state.reviews = response.reviews || {};
      state.currentIndex = clampIndex(state.currentIndex, state.records.length);
      state.lastSyncAt = new Date().toISOString();
      state.isLoading = false;
      state.errorMessage = "";
      persistState();
      render();
    } catch (error) {
      state.errorMessage = error.message;
      state.isLoading = false;
      render();
    }
  }

  async function refreshReviews() {
    const response = await fetchJson("/api/reviews");
    state.reviews = response.reviews || {};
    state.lastSyncAt = new Date().toISOString();
    render();
  }

  function persistState() {
    saveLocalState(storage, state);
  }

  function getCurrentRecord() {
    const orderedRecords = getOrderedRecords(state.records, state.order);
    return orderedRecords[clampIndex(state.currentIndex, orderedRecords.length)];
  }

  function render() {
    renderNavigation();
    renderStatuses();
    renderSummary();
    renderReview();
    renderResults();
  }

  function renderNavigation() {
    for (const view of elements.views) {
      view.hidden = view.dataset.view !== state.activeView;
    }

    for (const button of elements.navButtons) {
      button.classList.toggle("is-active", button.dataset.viewTarget === state.activeView);
    }

    for (const button of elements.orderButtons) {
      button.classList.toggle("is-active", button.dataset.order === state.order);
    }
  }

  function renderStatuses() {
    if (elements.sourceStatus) {
      if (state.isLoading) {
        elements.sourceStatus.textContent = "正在从服务器加载 imageList 数据源...";
      } else if (state.records.length) {
        elements.sourceStatus.textContent = `数据源：imageList，已加载 ${state.records.length} 条记录。`;
      } else {
        elements.sourceStatus.textContent = "数据源：imageList，但当前没有解析到有效记录。";
      }
    }

    if (elements.syncStatus) {
      if (state.errorMessage) {
        elements.syncStatus.textContent = `同步异常：${state.errorMessage}`;
        elements.syncStatus.className = "status-banner is-error";
      } else if (state.lastSyncAt) {
        elements.syncStatus.textContent = `多人协作已开启，最近同步：${formatTimestamp(state.lastSyncAt)}`;
        elements.syncStatus.className = "status-banner";
      } else {
        elements.syncStatus.textContent = "多人协作已开启，等待首次同步。";
        elements.syncStatus.className = "status-banner";
      }
    }
  }

  function renderSummary() {
    const summary = getReviewSummary(state.records, state.reviews, state.reviewerId);
    const cards = [
      ["总记录", summary.totalRecords],
      ["我已完成", summary.myCompletedRecords],
      ["共享已评审", summary.sharedReviewedRecords],
      ["他人已参与", summary.otherReviewedRecords],
      ["存在分歧", summary.conflictedRecords],
    ];

    elements.summaryCards.innerHTML = cards
      .map(
        ([label, value]) => `
          <div class="summary-card">
            <div class="summary-label">${escapeHtml(label)}</div>
            <div class="summary-value">${escapeHtml(value)}</div>
          </div>
        `,
      )
      .join("");
  }

  function renderReview() {
    const orderedRecords = getOrderedRecords(state.records, state.order);
    const record = orderedRecords[clampIndex(state.currentIndex, orderedRecords.length)];
    const hasRecords = Boolean(record);

    elements.reviewEmpty.hidden = hasRecords;
    elements.reviewContent.hidden = !hasRecords;

    if (!hasRecords) {
      return;
    }

    const recordSummary = summarizeRecordReviews(
      state.reviews[String(record.id)] || {},
      state.reviewerId,
    );

    elements.progressText.textContent = `${state.order === "desc" ? "倒序" : "正序"} · 第 ${
      state.currentIndex + 1
    } / ${orderedRecords.length} 条`;
    elements.recordStatus.textContent = recordSummary.status;
    elements.currentRecordMeta.textContent = `记录 ID：${record.id} · 协作人数：${recordSummary.reviewerCount}`;
    elements.prevButton.disabled = state.currentIndex === 0;
    elements.nextButton.disabled = state.currentIndex === orderedRecords.length - 1;

    elements.currentImages.innerHTML = [
      renderImageCard(
        "完整图",
        "characterfull",
        record.characterfullUrl,
        recordSummary.myReview.characterfull,
        recordSummary.other.characterfull.summaryText,
        recordSummary.all.characterfull.summaryText,
      ),
      renderImageCard(
        "半身图",
        "halfbody",
        record.halfbodyUrl,
        recordSummary.myReview.halfbody,
        recordSummary.other.halfbody.summaryText,
        recordSummary.all.halfbody.summaryText,
      ),
    ].join("");
  }

  function renderResults() {
    const rows = buildResultsRows(
      getOrderedRecords(state.records, state.order),
      state.reviews,
      state.reviewerId,
    );
    const filteredRows = rows.filter((row) => {
      if (!state.resultsSearch) {
        return true;
      }

      return (
        String(row.id).includes(state.resultsSearch) ||
        row.characterfullUrl.toLowerCase().includes(state.resultsSearch) ||
        row.halfbodyUrl.toLowerCase().includes(state.resultsSearch)
      );
    });

    elements.resultsMeta.textContent = `共 ${rows.length} 条，当前显示 ${filteredRows.length} 条`;
    elements.resultsEmpty.hidden = filteredRows.length > 0;
    elements.resultsBody.innerHTML = filteredRows
      .map(
        (row) => `
          <tr>
            <td>${row.id}</td>
            <td><a href="${escapeHtml(row.characterfullUrl)}" target="_blank" rel="noreferrer">${escapeHtml(row.characterfullUrl)}</a></td>
            <td><span class="decision-tag decision-${row.myCharacterfullDecision}">${formatDecision(row.myCharacterfullDecision)}</span></td>
            <td>${escapeHtml(row.otherCharacterfullSummary)}</td>
            <td><a href="${escapeHtml(row.halfbodyUrl)}" target="_blank" rel="noreferrer">${escapeHtml(row.halfbodyUrl)}</a></td>
            <td><span class="decision-tag decision-${row.myHalfbodyDecision}">${formatDecision(row.myHalfbodyDecision)}</span></td>
            <td>${escapeHtml(row.otherHalfbodySummary)}</td>
            <td>${escapeHtml(row.status)}</td>
            <td>${row.reviewerCount}</td>
            <td>${escapeHtml(formatTimestamp(row.updatedAt))}</td>
          </tr>
        `,
      )
      .join("");
  }

  function renderImageCard(title, field, url, myDecision, otherSummary, totalSummary) {
    return `
      <article class="image-card">
        <div class="image-card-head">
          <div>
            <h3>${escapeHtml(title)}</h3>
            <p class="image-card-status">我的结果：${formatDecision(myDecision)}</p>
          </div>
          <span class="decision-tag decision-${myDecision}">${formatDecision(myDecision)}</span>
        </div>
        <div class="image-frame">
          <img src="${escapeHtml(url)}" alt="${escapeHtml(title)}" loading="lazy">
        </div>
        <a class="image-link" href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${escapeHtml(url)}</a>
        <div class="decision-buttons">
          <button class="decision-button ${myDecision === "pass" ? "is-selected-pass" : ""}" data-field="${field}" data-decision="pass">过关</button>
          <button class="decision-button ${myDecision === "fail" ? "is-selected-fail" : ""}" data-field="${field}" data-decision="fail">不过关</button>
        </div>
        <div class="coop-summary">
          <div class="coop-row"><span>其他人结果</span><strong>${escapeHtml(otherSummary)}</strong></div>
          <div class="coop-row"><span>全部结果</span><strong>${escapeHtml(totalSummary)}</strong></div>
        </div>
        <p class="decision-tip">再次点击当前选中的按钮可取消自己的评价；其他人的结果会自动同步。</p>
      </article>
    `;
  }
}

const exported = {
  STORAGE_KEYS,
  buildResultsRows,
  clampIndex,
  countVotes,
  createBrowserApp,
  createReviewerId,
  formatDecision,
  formatVoteSummary,
  getOrCreateReviewerId,
  getOrderedRecords,
  getReviewSummary,
  loadDefaultRecords,
  loadLocalState,
  parseImageList,
  removeReviewField,
  saveLocalState,
  summarizeRecordReviews,
  upsertReview,
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = exported;
}

if (typeof window !== "undefined") {
  window.ImageReviewApp = exported;
  if (typeof document !== "undefined") {
    const start = () => {
      createBrowserApp(window.localStorage).catch((error) => {
        console.error(error);
      });
    };

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start);
    } else {
      start();
    }
  }
}
