(function () {
  const root = document.getElementById("report-root");

  function selectedDateKey() {
    const q = new URLSearchParams(window.location.search).get("date");
    if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return q;
    return WorkStore.todayKey();
  }

  function render() {
    const data = WorkStore.load();
    const dateKey = selectedDateKey();
    const isToday = dateKey === WorkStore.todayKey();
    const sections = WorkStore.reportSectionsForDate(data, dateKey);

    root.innerHTML = "";

    if (!WorkStore.hasReportForDate(data, dateKey)) {
      const empty = document.createElement("p");
      empty.className = "report-empty";
      empty.textContent = isToday
        ? "오늘 기록이 없습니다. 오늘 업무에서 완료 체크 또는 딜레이·이슈·담당자 변경을 하면 여기에 자동으로 모입니다."
        : `${WorkStore.formatDateDisplay(dateKey)} 기록이 없습니다.`;
      root.appendChild(empty);
      return;
    }

    const wrap = document.createElement("div");
    wrap.className = "report-today";
    WorkStore.REPORT_ORDER.forEach((statusKey) => {
      const logs = sections[statusKey] || [];
      if (logs.length) wrap.appendChild(buildSection(statusKey, logs));
    });
    root.appendChild(wrap);
  }

  function buildSection(statusKey, logs) {
    const section = document.createElement("section");
    section.className = `report-section report-section-${statusKey}`;

    const h3 = document.createElement("h3");
    h3.textContent = WorkStore.REPORT_STATUS[statusKey].label;
    const count = document.createElement("span");
    count.className = "report-count";
    count.textContent = String(logs.length);
    h3.appendChild(count);
    section.appendChild(h3);

    const ul = document.createElement("ul");
    ul.className = "report-list";
    logs.forEach((log) => ul.appendChild(buildLogItem(log)));
    section.appendChild(ul);
    return section;
  }

  function buildLogItem(log) {
    const li = document.createElement("li");
    li.className = "report-item";

    const main = document.createElement("div");
    main.className = "report-item-main";
    const title = document.createElement("strong");
    title.textContent = `✔️ ${log.cardTitle}`;
    main.appendChild(title);
    if (log.note) {
      const note = document.createElement("p");
      note.className = "report-note";
      note.textContent = log.note;
      main.appendChild(note);
    }
    li.appendChild(main);
    return li;
  }

  function bootstrap() {
    render();
    WorkStore.onDataChanged(render);
  }

  if (WorkStore.getStorageInfo().ready) {
    bootstrap();
  } else {
    window.addEventListener("stylegrapher-ready", bootstrap, { once: true });
  }
})();
