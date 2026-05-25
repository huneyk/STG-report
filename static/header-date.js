(function () {
  const btn = document.getElementById("header-date-btn");
  const list = document.getElementById("date-picker-list");
  const picker = document.getElementById("date-picker");
  if (!btn || !list || !picker) return;

  function dateFromQuery() {
    const q = new URLSearchParams(window.location.search).get("date");
    if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return q;
    return null;
  }

  function currentDisplayDateKey() {
    const path = window.location.pathname.replace(/\/$/, "") || "/";
    if (path === "/report") return dateFromQuery() || WorkStore.todayKey();
    return WorkStore.todayKey();
  }

  function updateButtonLabel() {
    btn.textContent = WorkStore.formatDateDisplay(currentDisplayDateKey());
  }

  function buildDateList() {
    const data = WorkStore.load();
    const dates = WorkStore.reportDatesList(data);
    const active = currentDisplayDateKey();
    const today = WorkStore.todayKey();

    list.innerHTML = "";
    dates.forEach((dateKey) => {
      const li = document.createElement("li");
      const link = document.createElement("a");
      link.href = `/report?date=${dateKey}`;
      link.setAttribute("role", "option");
      link.textContent = WorkStore.formatDateDisplay(dateKey);
      if (dateKey === today) {
        link.textContent += " (오늘)";
      }
      if (dateKey === active) {
        link.setAttribute("aria-selected", "true");
        link.classList.add("is-active");
      }
      if (!WorkStore.hasReportForDate(data, dateKey) && dateKey !== today) {
        link.classList.add("is-empty");
      }
      link.addEventListener("click", () => closePicker());
      li.appendChild(link);
      list.appendChild(li);
    });
  }

  function openPicker() {
    buildDateList();
    list.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    picker.classList.add("is-open");
  }

  function closePicker() {
    list.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    picker.classList.remove("is-open");
  }

  function togglePicker() {
    if (list.hidden) openPicker();
    else closePicker();
  }

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    togglePicker();
  });

  document.addEventListener("click", (e) => {
    if (!picker.contains(e.target)) closePicker();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closePicker();
  });

  updateButtonLabel();
})();
