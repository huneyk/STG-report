(function () {
  const gridEl = document.getElementById("quad-grid");
  let dragCardId = null;

  function render() {
    const data = WorkStore.load();
    gridEl.innerHTML = "";
    WorkStore.quadrants(data).forEach((quad) => {
      gridEl.appendChild(buildQuadrant(quad, data));
    });
  }

  function buildQuadrant(quad, data) {
    const section = document.createElement("section");
    section.className = "quadrant";
    section.dataset.quadrantId = quad.id;
    section.style.setProperty("--quad-color", quad.color);

    const head = document.createElement("header");
    head.className = "quadrant-head";
    const dot = document.createElement("span");
    dot.className = "quadrant-dot";
    dot.setAttribute("aria-hidden", "true");
    head.appendChild(dot);

    const titleInput = document.createElement("input");
    titleInput.type = "text";
    titleInput.className = "quadrant-title";
    titleInput.value = quad.name;
    titleInput.maxLength = 40;
    titleInput.setAttribute("aria-label", "사분면 이름");
    titleInput.addEventListener("change", () => {
      WorkStore.renameQuadrant(quad.id, titleInput.value);
      if (!titleInput.value.trim()) {
        const refreshed = WorkStore.load();
        const q = refreshed.quadrants.find((x) => x.id === quad.id);
        titleInput.value = q ? q.name : quad.name;
      }
    });
    head.appendChild(titleInput);
    section.appendChild(head);

    const dropZone = document.createElement("ul");
    dropZone.className = "card-list";
    dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropZone.classList.add("drag-over");
    });
    dropZone.addEventListener("dragleave", () => {
      dropZone.classList.remove("drag-over");
    });
    dropZone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropZone.classList.remove("drag-over");
      const id = e.dataTransfer.getData("text/card-id") || dragCardId;
      if (id) {
        WorkStore.moveCard(id, quad.id);
        dragCardId = null;
        render();
      }
    });

    const cards = WorkStore.cardsInQuadrant(data, quad.id);
    if (cards.length === 0) {
      const empty = document.createElement("li");
      empty.className = "card-empty";
      empty.textContent = "카드 없음";
      dropZone.appendChild(empty);
    } else {
      cards.forEach((card) => dropZone.appendChild(buildCard(card)));
    }
    section.appendChild(dropZone);

    const addForm = document.createElement("form");
    addForm.className = "card-add-form";
    addForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = addForm.querySelector('input[name="title"]');
      WorkStore.addCard(quad.id, input.value);
      input.value = "";
      render();
      input.focus();
    });
    const addInput = document.createElement("input");
    addInput.type = "text";
    addInput.name = "title";
    addInput.placeholder = "카드 추가…";
    addInput.autocomplete = "off";
    addForm.appendChild(addInput);
    const addBtn = document.createElement("button");
    addBtn.type = "submit";
    addBtn.className = "btn btn-primary btn-sm";
    addBtn.textContent = "+";
    addBtn.title = "카드 추가";
    addForm.appendChild(addBtn);
    section.appendChild(addForm);
    return section;
  }

  function buildCardTitle(card, li) {
    const wrap = document.createElement("div");
    wrap.className = "card-title-wrap";

    const title = document.createElement("span");
    title.className = "card-title";
    title.textContent = card.title;
    title.title = "더블클릭하여 수정";
    title.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      startEditTitle(card, li, wrap, title);
    });
    wrap.appendChild(title);
    return wrap;
  }

  function startEditTitle(card, li, wrap, titleEl) {
    li.draggable = false;
    li.classList.add("card-editing");

    const input = document.createElement("input");
    input.type = "text";
    input.className = "card-title-input";
    input.value = card.title;
    input.maxLength = 500;
    wrap.replaceChild(input, titleEl);
    input.focus();
    input.select();

    function finish(save) {
      if (save) {
        const next = input.value.trim();
        if (next) WorkStore.updateCardTitle(card.id, next);
      }
      render();
    }

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        finish(true);
      }
      if (e.key === "Escape") finish(false);
    });
    input.addEventListener("blur", () => finish(true));
  }

  function buildStatusBar(card) {
    const bar = document.createElement("div");
    bar.className = "card-status-bar";

    ["delay", "issue", "assignee"].forEach((key) => {
      const meta = WorkStore.REPORT_STATUS[key];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        "status-chip" + (card.status === key ? " status-chip-active" : "");
      btn.textContent = meta.label;
      btn.addEventListener("click", () => {
        if (card.status === key) {
          WorkStore.clearCardReportStatus(card.id);
          render();
          return;
        }
        let note = "";
        if (key === "assignee") {
          note = prompt("담당자 변경 내용 (선택)") || "";
        }
        WorkStore.setCardReportStatus(card.id, key, note);
        render();
      });
      bar.appendChild(btn);
    });
    return bar;
  }

  function buildCard(card) {
    const li = document.createElement("li");
    let cls = "card";
    if (card.done) cls += " card-done";
    if (card.status) cls += ` card-mark-${card.status}`;
    li.className = cls;
    li.draggable = true;
    li.dataset.cardId = card.id;

    li.addEventListener("dragstart", (e) => {
      if (e.target.closest("input, button")) {
        e.preventDefault();
        return;
      }
      dragCardId = card.id;
      e.dataTransfer.setData("text/card-id", card.id);
      e.dataTransfer.effectAllowed = "move";
      li.classList.add("dragging");
    });
    li.addEventListener("dragend", () => {
      li.classList.remove("dragging");
      document.querySelectorAll(".drag-over").forEach((el) => {
        el.classList.remove("drag-over");
      });
    });

    const row = document.createElement("div");
    row.className = "card-row";

    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "card-check";
    check.checked = card.done;
    check.title = "완료 → 업무보고에 기록";
    check.addEventListener("change", () => {
      WorkStore.toggleCard(card.id);
      render();
    });
    row.appendChild(check);

    const body = document.createElement("div");
    body.className = "card-body";
    body.appendChild(buildCardTitle(card, li));
    if (card.status) {
      const badge = document.createElement("span");
      badge.className = `card-badge card-badge-${card.status}`;
      badge.textContent = WorkStore.REPORT_STATUS[card.status].label;
      body.appendChild(badge);
    }
    body.appendChild(buildStatusBar(card));
    row.appendChild(body);

    const del = document.createElement("button");
    del.type = "button";
    del.className = "btn-icon";
    del.title = "삭제";
    del.textContent = "×";
    del.addEventListener("click", () => {
      if (confirm("이 카드를 삭제할까요?")) {
        WorkStore.deleteCard(card.id);
        render();
      }
    });
    row.appendChild(del);
    li.appendChild(row);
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
