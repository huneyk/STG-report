/**
 * StyleGrapher — 서버 측 영속화 클라이언트.
 *
 * - 사용자 식별: 브라우저별 client_id (localStorage) → 모든 요청 X-Client-Id 헤더로 전송
 * - 데이터 저장소: 서버 SQLite (data/stylegrapher.db)
 * - 즉시성 UX: 인메모리 캐시 + 낙관적 업데이트 + 백그라운드 POST
 * - 동기화: SSE (/api/events) — 다른 탭/기기 변경 시 자동 재조회
 * - 마이그레이션: 첫 접속 시 구버전 localStorage 스냅샷을 서버로 1회 업로드 후 제거
 *
 * 외부 API는 기존 동기 인터페이스를 유지한다(board.js, report.js 변경 최소화).
 * 첫 데이터 로딩 완료 후 window에 `stylegrapher-ready` 이벤트가 발행된다.
 */
const WorkStore = (() => {
  const CLIENT_ID_KEY = "stylegrapher-client-id";
  const DATA_KEY_PREFIX = "stylegrapher-app-v1";
  const LEGACY_SHARED_KEYS = ["work-quadrant-board-v2", "work-context-board-v1"];

  const QUADRANT_IDS = ["q1", "q2", "q3", "q4"];

  const REPORT_STATUS = {
    done: { key: "done", label: "완료" },
    delay: { key: "delay", label: "딜레이" },
    issue: { key: "issue", label: "이슈" },
    assignee: { key: "assignee", label: "담당자 변경" },
  };

  const REPORT_ORDER = ["done", "delay", "issue", "assignee"];

  function todayKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function formatTodayDisplay() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}.${m}.${day}`;
  }

  function getClientId() {
    let id = localStorage.getItem(CLIENT_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `c-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
      localStorage.setItem(CLIENT_ID_KEY, id);
    }
    return id;
  }

  function authHeaders(extra) {
    return Object.assign(
      { "X-Client-Id": getClientId() },
      extra || {}
    );
  }

  /** localStorage에 남아 있는 구버전 데이터(있으면) 반환 + 키 정리 정보 */
  function readLegacySnapshot() {
    const ownKey = `${DATA_KEY_PREFIX}:${getClientId()}`;
    const candidates = [ownKey, ...LEGACY_SHARED_KEYS];
    for (const key of candidates) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      try {
        const data = JSON.parse(raw);
        if (data && (Array.isArray(data.cards) || Array.isArray(data.contexts))) {
          return { key, data };
        }
      } catch {
        /* ignore corrupted */
      }
    }
    return null;
  }

  function clearLegacyKeys() {
    const ownKey = `${DATA_KEY_PREFIX}:${getClientId()}`;
    [ownKey, ...LEGACY_SHARED_KEYS].forEach((k) => localStorage.removeItem(k));
  }

  let _cache = emptyState();
  let _ready = false;
  let _readyPromise = null;
  let _broadcast = null;

  function emptyState() {
    return {
      version: 3,
      nextId: 1,
      quadrants: [
        { id: "q1", name: "영역 1", color: "#f2e6ff" },
        { id: "q2", name: "영역 2", color: "#ebe4f8" },
        { id: "q3", name: "영역 3", color: "#f5efff" },
        { id: "q4", name: "영역 4", color: "#e8dcfa" },
      ],
      cards: [],
      reportLogs: [],
    };
  }

  async function apiFetch(path, options) {
    const opts = Object.assign({}, options || {});
    opts.headers = authHeaders(opts.headers);
    if (opts.body && !opts.headers["Content-Type"]) {
      opts.headers["Content-Type"] = "application/json";
    }
    const resp = await fetch(path, opts);
    if (!resp.ok) {
      const text = await resp.text().catch(() => "");
      throw new Error(`API ${resp.status}: ${text || resp.statusText}`);
    }
    const ct = resp.headers.get("Content-Type") || "";
    if (ct.includes("application/json")) return resp.json();
    return null;
  }

  function adoptServerState(state) {
    if (!state || typeof state !== "object") return;
    _cache = {
      version: Number(state.version) || 3,
      nextId: Number(state.nextId) || 1,
      quadrants: Array.isArray(state.quadrants) ? state.quadrants : _cache.quadrants,
      cards: Array.isArray(state.cards) ? state.cards : [],
      reportLogs: Array.isArray(state.reportLogs) ? state.reportLogs : [],
    };
  }

  async function fetchState() {
    const state = await apiFetch("/api/state");
    adoptServerState(state);
    notifyDataChanged();
  }

  async function migrateLegacyIfAny() {
    const legacy = readLegacySnapshot();
    if (!legacy) return;
    const payload = normalizeLegacy(legacy.data);
    if (!payload) {
      clearLegacyKeys();
      return;
    }
    try {
      const result = await apiFetch("/api/migrate", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (result && result.migrated) {
        console.info(
          `[StyleGrapher] localStorage → 서버 마이그레이션 완료 (cards: ${result.cards}, logs: ${result.logs})`
        );
      }
    } catch (err) {
      console.warn("[StyleGrapher] 마이그레이션 실패:", err);
      return;
    }
    clearLegacyKeys();
  }

  /** v1/v2/v3 어떤 형태든 서버 /api/migrate 가 받는 v3 형태로 정규화 */
  function normalizeLegacy(raw) {
    if (!raw || typeof raw !== "object") return null;
    if (Array.isArray(raw.cards) && Array.isArray(raw.quadrants)) {
      return {
        version: 3,
        nextId: Number(raw.nextId) || 1,
        quadrants: raw.quadrants,
        cards: raw.cards.map((c) => ({
          id: String(c.id),
          title: String(c.title || ""),
          quadrantId: c.quadrantId || "q1",
          done: Boolean(c.done),
          status: c.status || null,
          order: Number(c.order || 0),
          createdAt: c.createdAt || new Date().toISOString(),
        })),
        reportLogs: Array.isArray(raw.reportLogs)
          ? raw.reportLogs.map((l) => ({
              id: String(l.id),
              date: String(l.date || todayKey()),
              status: l.status,
              cardId: String(l.cardId),
              cardTitle: String(l.cardTitle || ""),
              quadrantId: l.quadrantId || "q1",
              quadrantName: String(l.quadrantName || ""),
              note: String(l.note || ""),
              createdAt: l.createdAt || new Date().toISOString(),
            }))
          : [],
      };
    }
    if (Array.isArray(raw.items) && Array.isArray(raw.contexts)) {
      const contexts = [...raw.contexts].sort(
        (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
      );
      const ctxToQuad = {};
      contexts.slice(0, 4).forEach((c, i) => {
        ctxToQuad[c.id] = QUADRANT_IDS[i];
      });
      const cards = raw.items.map((it, idx) => ({
        id: String(it.id ?? `m-${idx}`),
        title: String(it.title ?? ""),
        quadrantId: it.contextId ? ctxToQuad[it.contextId] || "q1" : "q1",
        done: Boolean(it.isDone),
        status: null,
        order: idx,
        createdAt: it.createdAt || new Date().toISOString(),
      }));
      return {
        version: 3,
        nextId: cards.length + 1,
        quadrants: [],
        cards,
        reportLogs: [],
      };
    }
    return null;
  }

  function notifyDataChanged() {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent("stylegrapher-changed"));
    try {
      if (typeof BroadcastChannel !== "undefined") {
        if (!_broadcast) _broadcast = new BroadcastChannel("stylegrapher");
        _broadcast.postMessage({ type: "changed" });
      }
    } catch {
      /* ignore */
    }
  }

  function onDataChanged(callback) {
    if (typeof window === "undefined") return () => {};
    const handler = () => callback();
    window.addEventListener("stylegrapher-changed", handler);
    let ch = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        ch = new BroadcastChannel("stylegrapher");
        ch.onmessage = handler;
      }
    } catch {
      /* ignore */
    }
    return () => {
      window.removeEventListener("stylegrapher-changed", handler);
      if (ch) ch.close();
    };
  }

  /** SSE 구독: 다른 탭/기기 변경을 즉시 반영 */
  function startEventStream() {
    if (typeof EventSource === "undefined") return;
    const url = `/api/events?client_id=${encodeURIComponent(getClientId())}`;
    let pendingRefetch = null;
    const refetchDebounced = () => {
      if (pendingRefetch) return;
      pendingRefetch = setTimeout(() => {
        pendingRefetch = null;
        fetchState().catch((err) =>
          console.warn("[StyleGrapher] state refetch failed:", err)
        );
      }, 80);
    };
    const es = new EventSource(url);
    es.onmessage = refetchDebounced;
    es.onerror = () => {
      /* EventSource는 자체 재연결, 별도 처리 불필요 */
    };
    window.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") refetchDebounced();
    });
  }

  async function init() {
    if (_ready) return _cache;
    if (_readyPromise) return _readyPromise;
    _readyPromise = (async () => {
      await migrateLegacyIfAny();
      await fetchState();
      startEventStream();
      _ready = true;
      window.dispatchEvent(new CustomEvent("stylegrapher-ready"));
      return _cache;
    })();
    return _readyPromise;
  }

  function load() {
    return _cache;
  }

  function getStorageInfo() {
    return {
      mode: "server",
      serverStorage: true,
      clientId: getClientId(),
      ready: _ready,
    };
  }

  /* ----------------------- 낙관적 업데이트 유틸 ----------------------- */

  function allocLocalId() {
    const id = String(_cache.nextId);
    _cache.nextId += 1;
    return id;
  }

  function quadrantName(quadrantId) {
    const q = _cache.quadrants.find((x) => x.id === quadrantId);
    return q ? q.name : quadrantId;
  }

  function nextOrder(quadrantId) {
    const list = _cache.cards.filter((c) => c.quadrantId === quadrantId);
    if (!list.length) return 0;
    return Math.max(...list.map((c) => c.order)) + 1;
  }

  function removeReportLogsForCardLocal(cardId, status, dateKey) {
    const date = dateKey || todayKey();
    _cache.reportLogs = _cache.reportLogs.filter((log) => {
      const logDate = log.date || todayKey();
      if (logDate !== date || log.cardId !== cardId) return true;
      if (status && log.status !== status) return true;
      return false;
    });
  }

  function appendReportLogLocal(card, status, note, dateKey) {
    if (!REPORT_STATUS[status]) return;
    _cache.reportLogs.push({
      id: allocLocalId(),
      date: dateKey || todayKey(),
      status,
      cardId: card.id,
      cardTitle: card.title,
      quadrantId: card.quadrantId,
      quadrantName: quadrantName(card.quadrantId),
      note: note ? String(note).trim() : "",
      createdAt: new Date().toISOString(),
    });
  }

  function upsertTodayReportLogLocal(card, status, note) {
    const today = todayKey();
    removeReportLogsForCardLocal(card.id, status, today);
    if (REPORT_STATUS[status]) appendReportLogLocal(card, status, note, today);
  }

  /** 서버 호출 실패 시 마지막으로 알려진 서버 상태로 복구 */
  function withSync(localMutate, remoteCall) {
    try {
      localMutate();
    } catch (err) {
      console.warn("[StyleGrapher] local mutate failed:", err);
    }
    notifyDataChanged();
    Promise.resolve()
      .then(remoteCall)
      .then((state) => {
        if (state) {
          adoptServerState(state);
          notifyDataChanged();
        }
      })
      .catch((err) => {
        console.warn("[StyleGrapher] server sync failed, refetching:", err);
        fetchState().catch(() => {});
      });
  }

  /* ----------------------------- Public API ----------------------------- */

  function quadrants(data) {
    return (data || _cache).quadrants;
  }

  function cardsInQuadrant(data, quadrantId) {
    return (data || _cache).cards
      .filter((c) => c.quadrantId === quadrantId)
      .sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        return (
          a.order - b.order || new Date(a.createdAt) - new Date(b.createdAt)
        );
      });
  }

  function renameQuadrant(quadrantId, name) {
    const text = String(name || "").trim();
    const q = _cache.quadrants.find((x) => x.id === quadrantId);
    if (!q || !text) return _cache;
    withSync(
      () => {
        q.name = text;
      },
      () =>
        apiFetch(`/api/quadrants/${encodeURIComponent(quadrantId)}/rename`, {
          method: "POST",
          body: JSON.stringify({ name: text }),
        })
    );
    return _cache;
  }

  function addCard(quadrantId, title) {
    const text = String(title || "").trim();
    if (!text || !QUADRANT_IDS.includes(quadrantId)) return _cache;
    const tempCard = {
      id: allocLocalId(),
      title: text,
      quadrantId,
      done: false,
      status: null,
      order: nextOrder(quadrantId),
      createdAt: new Date().toISOString(),
    };
    withSync(
      () => {
        _cache.cards.push(tempCard);
      },
      () =>
        apiFetch("/api/cards", {
          method: "POST",
          body: JSON.stringify({ quadrantId, title: text }),
        })
    );
    return _cache;
  }

  function toggleCard(cardId) {
    const card = _cache.cards.find((c) => c.id === cardId);
    if (!card) return _cache;
    withSync(
      () => {
        card.done = !card.done;
        if (card.done) upsertTodayReportLogLocal(card, "done", "");
        else removeReportLogsForCardLocal(card.id, "done", todayKey());
      },
      () =>
        apiFetch(`/api/cards/${encodeURIComponent(cardId)}/toggle`, {
          method: "POST",
        })
    );
    return _cache;
  }

  function setCardReportStatus(cardId, status, note) {
    const card = _cache.cards.find((c) => c.id === cardId);
    if (!card || !REPORT_STATUS[status] || status === "done") return _cache;
    const text = note ? String(note) : "";
    withSync(
      () => {
        const today = todayKey();
        ["delay", "issue", "assignee"].forEach((s) => {
          if (s !== status) removeReportLogsForCardLocal(card.id, s, today);
        });
        card.status = status;
        upsertTodayReportLogLocal(card, status, text);
      },
      () =>
        apiFetch(`/api/cards/${encodeURIComponent(cardId)}/status`, {
          method: "POST",
          body: JSON.stringify({ status, note: text }),
        })
    );
    return _cache;
  }

  function clearCardReportStatus(cardId) {
    const card = _cache.cards.find((c) => c.id === cardId);
    if (!card) return _cache;
    withSync(
      () => {
        const prev = card.status;
        card.status = null;
        if (prev) removeReportLogsForCardLocal(card.id, prev, todayKey());
      },
      () =>
        apiFetch(`/api/cards/${encodeURIComponent(cardId)}/status`, {
          method: "DELETE",
        })
    );
    return _cache;
  }

  function moveCard(cardId, quadrantId) {
    const card = _cache.cards.find((c) => c.id === cardId);
    if (!card || !QUADRANT_IDS.includes(quadrantId)) return _cache;
    if (card.quadrantId === quadrantId) return _cache;
    withSync(
      () => {
        card.quadrantId = quadrantId;
        card.order = nextOrder(quadrantId);
      },
      () =>
        apiFetch(`/api/cards/${encodeURIComponent(cardId)}/move`, {
          method: "POST",
          body: JSON.stringify({ quadrantId }),
        })
    );
    return _cache;
  }

  function deleteCard(cardId) {
    if (!_cache.cards.some((c) => c.id === cardId)) return _cache;
    withSync(
      () => {
        _cache.cards = _cache.cards.filter((c) => c.id !== cardId);
        _cache.reportLogs = _cache.reportLogs.filter(
          (log) => log.cardId !== cardId
        );
      },
      () =>
        apiFetch(`/api/cards/${encodeURIComponent(cardId)}`, {
          method: "DELETE",
        })
    );
    return _cache;
  }

  function updateCardTitle(cardId, title) {
    const card = _cache.cards.find((c) => c.id === cardId);
    const text = String(title || "").trim();
    if (!card || !text) return _cache;
    withSync(
      () => {
        card.title = text;
        const today = todayKey();
        _cache.reportLogs.forEach((log) => {
          if (log.cardId === cardId && (log.date || todayKey()) === today) {
            log.cardTitle = text;
          }
        });
      },
      () =>
        apiFetch(`/api/cards/${encodeURIComponent(cardId)}/title`, {
          method: "PATCH",
          body: JSON.stringify({ title: text }),
        })
    );
    return _cache;
  }

  /* --------------------------- 보고서 헬퍼 (순수) --------------------------- */

  function findReportLog(data, cardId, status, dateKey) {
    return data.reportLogs.find(
      (log) =>
        log.cardId === cardId &&
        log.status === status &&
        (log.date || todayKey()) === dateKey
    );
  }

  function reportSectionsTodayFromCards(data) {
    const today = todayKey();
    const sections = { done: [], delay: [], issue: [], assignee: [] };

    data.cards.forEach((card) => {
      if (card.done) {
        const log = findReportLog(data, card.id, "done", today);
        sections.done.push(
          log || {
            id: `live-done-${card.id}`,
            date: today,
            status: "done",
            cardId: card.id,
            cardTitle: card.title,
            quadrantId: card.quadrantId,
            quadrantName: quadrantName(card.quadrantId),
            note: "",
            createdAt: new Date().toISOString(),
          }
        );
      }
      if (card.status && sections[card.status]) {
        const log = findReportLog(data, card.id, card.status, today);
        sections[card.status].push(
          log || {
            id: `live-${card.status}-${card.id}`,
            date: today,
            status: card.status,
            cardId: card.id,
            cardTitle: card.title,
            quadrantId: card.quadrantId,
            quadrantName: quadrantName(card.quadrantId),
            note: "",
            createdAt: new Date().toISOString(),
          }
        );
      }
    });

    REPORT_ORDER.forEach((key) => {
      sections[key].forEach((log) => {
        const card = data.cards.find((c) => c.id === log.cardId);
        if (card) log.cardTitle = card.title;
      });
      sections[key].sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
      );
    });
    return sections;
  }

  function reportSectionsForDate(data, dateKey) {
    if (dateKey === todayKey()) return reportSectionsTodayFromCards(data);
    const sections = { done: [], delay: [], issue: [], assignee: [] };
    data.reportLogs.forEach((log) => {
      const d = log.date || todayKey();
      if (d !== dateKey || !sections[log.status]) return;
      sections[log.status].push(log);
    });
    REPORT_ORDER.forEach((key) => {
      sections[key].sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
      );
    });
    return sections;
  }

  function hasReportForDate(data, dateKey) {
    const s = reportSectionsForDate(data, dateKey);
    return REPORT_ORDER.some((key) => s[key].length > 0);
  }

  function reportTodaySections(data) {
    return reportSectionsForDate(data, todayKey());
  }

  function hasReportToday(data) {
    return hasReportForDate(data, todayKey());
  }

  function reportDatesList(data) {
    const set = new Set([todayKey()]);
    data.reportLogs.forEach((log) => set.add(log.date || todayKey()));
    return [...set].sort((a, b) => b.localeCompare(a));
  }

  function reportByDate(data) {
    const buckets = {};
    data.reportLogs.forEach((log) => {
      const d = log.date || todayKey();
      if (!buckets[d]) {
        buckets[d] = { done: [], delay: [], issue: [], assignee: [] };
      }
      if (buckets[d][log.status]) buckets[d][log.status].push(log);
    });
    REPORT_ORDER.forEach((key) => {
      Object.values(buckets).forEach((day) => {
        day[key].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      });
    });
    return Object.keys(buckets)
      .sort((a, b) => b.localeCompare(a))
      .map((date) => ({
        date,
        label: formatDateLabel(date),
        sections: buckets[date],
      }));
  }

  function formatDateLabel(dateKey) {
    const [y, m, d] = dateKey.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
    return `${y}년 ${m}월 ${d}일 (${weekdays[dt.getDay()]})`;
  }

  function formatDateDisplay(dateKey) {
    const parts = String(dateKey).split("-");
    if (parts.length !== 3) return formatTodayDisplay();
    return `${parts[0]}.${parts[1]}.${parts[2]}`;
  }

  function formatTime(iso) {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return "";
    const hh = String(dt.getHours()).padStart(2, "0");
    const mi = String(dt.getMinutes()).padStart(2, "0");
    return `${hh}:${mi}`;
  }

  if (typeof window !== "undefined") {
    init().catch((err) => {
      console.error("[StyleGrapher] init failed:", err);
      window.dispatchEvent(new CustomEvent("stylegrapher-ready"));
    });
  }

  return {
    getStorageInfo,
    init,
    QUADRANT_IDS,
    REPORT_STATUS,
    REPORT_ORDER,
    load,
    quadrants,
    cardsInQuadrant,
    renameQuadrant,
    addCard,
    toggleCard,
    setCardReportStatus,
    clearCardReportStatus,
    moveCard,
    deleteCard,
    updateCardTitle,
    reportByDate,
    reportTodaySections,
    reportSectionsForDate,
    reportDatesList,
    hasReportToday,
    hasReportForDate,
    formatTime,
    todayKey,
    formatTodayDisplay,
    formatDateDisplay,
    onDataChanged,
  };
})();
