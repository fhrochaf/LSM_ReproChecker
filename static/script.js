(function () {
  "use strict";

  const dataEl = document.getElementById("papers-data");
  const papers = JSON.parse(dataEl.textContent);

  const grid = document.getElementById("card-grid");
  const searchInput = document.getElementById("search-input");
  const resultCount = document.getElementById("result-count");
  const statusFilterRow = document.getElementById("status-filter");
  const approachFilterRow = document.getElementById("approach-filter");
  const backdrop = document.getElementById("modal-backdrop");
  const modal = backdrop.querySelector(".modal");
  const modalBody = document.getElementById("modal-body");
  const modalClose = document.getElementById("modal-close");

  const activeStatuses = new Set();
  const activeApproaches = new Set();
  let hybridOnly = false;
  let reviewedOnly = false;

  // Best to worst; keep aligned with build.py's STATUSES.
  const STATUSES = [
    { value: "LEVEL_4", level: "4", label: "Method & data available", key: "l4" },
    { value: "LEVEL_3A", level: "3A", label: "Method available", key: "l3a" },
    { value: "LEVEL_3B", level: "3B", label: "Data available", key: "l3b" },
    { value: "LEVEL_2", level: "2", label: "Likely rebuildable", key: "l2" },
    { value: "LEVEL_1", level: "1", label: "Not reproducible", key: "l1" },
  ];
  const statusByValue = Object.fromEntries(STATUSES.map((s) => [s.value, s]));

  // Approach is set per method; a paper can have several (most frequent first).
  // Each has a fixed accent color (see --approach-* in style.css).
  const APPROACHES = [
    { value: "DEEP_LEARNING", label: "Deep learning", key: "dl" },
    { value: "MACHINE_LEARNING", label: "Machine learning", key: "ml" },
    { value: "RULE_BASED", label: "Rule-based", key: "rb" },
  ];
  const approachByValue = Object.fromEntries(APPROACHES.map((a) => [a.value, a]));

  const ARTIFACTS = [
    { value: "ARTIFACT_AVAILABLE", label: "Available", key: "available" },
    { value: "ARTIFACT_OBTAINABLE", label: "Obtainable", key: "obtainable" },
    { value: "ARTIFACT_NOT_CLEARLY_OBTAINABLE", label: "Not clearly obtainable", key: "missing" },
  ];
  const artifactByValue = Object.fromEntries(ARTIFACTS.map((a) => [a.value, a]));

  function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function sentence(value) {
    if (!value) return "—";
    return String(value).replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
  }

  function approachTags(paper, extraClass) {
    const tags = paper.approaches
      .filter((value) => approachByValue[value])
      .map((value) => {
        const meta = approachByValue[value];
        return `<span class="approach-tag" style="--approach-color:var(--approach-${meta.key})">
          <span class="approach-tag__dot"></span>${escapeHtml(meta.label)}
        </span>`;
      })
      .join("");
    const hybrid = paper.hybrid ? '<span class="approach-tag__hybrid">hybrid</span>' : "";
    return tags || hybrid ? `<div class="approach-tags ${extraClass}">${tags}${hybrid}</div>` : "";
  }

  function externalLink(url, text) {
    const safe = escapeHtml(url);
    if (!/^https?:\/\//i.test(url)) return `<span class="item__link">${safe}</span>`;
    return `<a class="item__link" href="${safe}" target="_blank" rel="noopener noreferrer">${escapeHtml(text || url)}</a>`;
  }

  function statusBadge(status, className) {
    const meta = statusByValue[status];
    if (!meta) return "";
    return `<span class="${className} status--${meta.key}">Level ${meta.level} · ${escapeHtml(meta.label)}</span>`;
  }

  function reviewMark(paper) {
    if (!paper.review) return "";
    const changed = paper.review.status !== paper.auto_status;
    const text = changed
      ? `Reviewed · was Level ${statusByValue[paper.auto_status].level}`
      : "Reviewed";
    return `<span class="review-mark">&#10003; ${text}</span>`;
  }

  function chip(text, modifier) {
    return `<span class="pill${modifier ? ` pill--${modifier}` : ""}">${escapeHtml(text)}</span>`;
  }

  function artifactChip(value) {
    const meta = artifactByValue[value];
    return meta ? chip(meta.label, meta.key) : "";
  }

  function likelihoodChip(value) {
    if (!value) return "";
    return chip(`${value === "LIKELY" ? "Likely" : "Unlikely"} to rebuild`, value.toLowerCase());
  }

  // Card summary: one segment per dataset/method, colored by its artifact.
  function meter(label, items) {
    const count = (value) => items.filter((i) => i.artifact === value).length;
    const segments = ARTIFACTS.map((a) =>
      `<span class="meter__seg meter__seg--${a.key}"></span>`.repeat(count(a.value))
    ).join("");
    const text = items.length
      ? `${count("ARTIFACT_AVAILABLE")}/${items.length} available`
      : "none listed";
    const title = ARTIFACTS.map((a) => `${count(a.value)} ${a.label.toLowerCase()}`).join(", ");
    return `<div class="meter" title="${escapeHtml(title)}">
      <span class="meter__label">${label}</span>
      <span class="meter__bar">${segments}</span>
      <span class="meter__count">${text}</span>
    </div>`;
  }

  // Datasets the verdict depends on (main experiment, used as input or labels).
  function isRequired(dataset) {
    return (
      dataset.experiment === "MAIN" &&
      (dataset.roles || []).some((r) => ["INPUT", "FIT", "VALIDATION", "TEST", "UNSURE"].includes(r))
    );
  }

  function noteModifier(paper) {
    const meta = approachByValue[paper.approaches[0]];
    return meta ? meta.key : "none";
  }

  function renderCard(paper) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = `card card--${noteModifier(paper)}`;
    el.setAttribute("data-id", paper.id);
    el.innerHTML = `
      <div class="card__head">
        ${statusBadge(paper.status, "card__badge")}
        <span class="card__year">${paper.year ?? ""}</span>
      </div>
      ${reviewMark(paper)}
      <h3 class="card__title">${escapeHtml(paper.title)}</h3>
      <div class="card__meta">${escapeHtml(paper.authors)}</div>
      ${approachTags(paper, "card__approach")}
      <p class="card__abstract">${escapeHtml(paper.abstract)}</p>
      <div class="card__meters">
        ${meter("Data", paper.datasets.filter(isRequired))}
        ${meter("Method", paper.methods)}
      </div>
      <div class="card__footer">
        <span class="card__open">Details &rarr;</span>
      </div>
    `;
    el.addEventListener("click", () => openModal(paper));
    return el;
  }

  function disclosure(summary, body) {
    return body ? `<details class="item__more"><summary>${summary}</summary>${body}</details>` : "";
  }

  function paragraph(text) {
    return text ? `<p>${escapeHtml(text)}</p>` : "";
  }

  function field(label, value) {
    return value ? `<div class="item__field"><b>${label}</b> ${value}</div>` : "";
  }

  function renderItem(item, accent, tags, fields) {
    const style = accent ? ` style="--item-accent:${accent}"` : "";
    return `<li class="item"${style}>
      <div class="item__name">${escapeHtml(item.name || "Untitled")}</div>
      <div class="item__pills">${artifactChip(item.artifact)}${likelihoodChip(item.likelihood)}${tags}</div>
      ${fields}
      ${field("Link in paper", item.link ? externalLink(item.link) : "")}
      ${disclosure("Description", paragraph(item.description))}
      ${disclosure("Why this availability", paragraph(item.availability_reason))}
      ${disclosure("Reconstruction reasoning", paragraph(item.reasoning))}
    </li>`;
  }

  function renderDataset(dataset) {
    const tags = [
      ...(dataset.roles || []).map((r) => chip(sentence(r))),
      chip(dataset.experiment === "MAIN" ? "Main experiment" : "Additional experiment"),
      dataset.provenance === "STUDY" ? chip("Produced by study") : chip("External"),
    ].join("");
    const access = dataset.access;
    const fields = [
      field("Source", escapeHtml(dataset.source)),
      field("Derived from", escapeHtml((dataset.derived_from || []).join(", "))),
      access
        ? field(
            "Researched access",
            `${escapeHtml(sentence(access.access))}. ${escapeHtml(access.access_notes)}
             ${access.source_url ? externalLink(access.source_url) : ""}`
          )
        : "",
    ].join("");
    return renderItem(dataset, null, tags, fields);
  }

  function renderMethod(method) {
    const meta = approachByValue[method.approach];
    const tags = [
      meta ? chip(meta.label) : "",
      method.hybrid ? chip("Hybrid") : "",
      method.implementation_origin ? chip(sentence(method.implementation_origin)) : "",
    ].join("");
    const accent = meta ? `var(--approach-${meta.key})` : null;
    return renderItem(method, accent, tags, field("Source", escapeHtml(method.source)));
  }

  function renderLink(link) {
    const tags = [
      chip(sentence(link.status), link.access === "ACCESSIBLE" ? "available" : "unlikely"),
      chip(sentence(link.relevance)),
      ...(link.artifact_kind || []).map((k) => chip(sentence(k))),
    ].join("");
    return `<li class="item">
      <div class="item__name">${escapeHtml(link.name || "Untitled")}</div>
      <div class="item__pills">${tags}</div>
      ${externalLink(link.url)}
      ${disclosure("Evidence", paragraph(link.evidence))}
    </li>`;
  }

  function renderList(items, renderer) {
    if (!items || items.length === 0) return '<p class="modal__none">None reported.</p>';
    return `<ul class="item-list">${items.map(renderer).join("")}</ul>`;
  }

  function section(title, body) {
    return `<div class="modal__section"><h3>${title}</h3>${body}</div>`;
  }

  function renderVerdict(paper) {
    const automated = `<p class="modal__assessment">${escapeHtml(paper.auto_assessment)}</p>`;
    if (!paper.review) {
      return section("Reproducibility assessment (automated, not reviewed)", automated);
    }
    const changed = paper.review.status !== paper.auto_status;
    return (
      section(
        "Human review",
        `<p class="modal__assessment">${escapeHtml(paper.review.assessment || "Verdict confirmed by the reviewer.")}</p>`
      ) +
      section(
        "Automated assessment",
        `<p>${statusBadge(paper.auto_status, "modal__badge")} ${changed ? "Changed by the review." : "Confirmed by the review."}</p>
         ${automated}`
      )
    );
  }

  function renderLandingPage(availability) {
    const links = (availability.links || [])
      .map(
        (l) => `<li>${escapeHtml(l.name)} (${escapeHtml((l.artifact_kind || []).map(sentence).join(", "))})
          ${l.link ? externalLink(l.link) : '<span class="item__link--none">no direct link</span>'}</li>`
      )
      .join("");
    return `
      <p>Landing page: ${escapeHtml(sentence(availability.access_status))}</p>
      ${availability.author_statement ? `<p class="modal__assessment">${escapeHtml(availability.author_statement)}</p>` : ""}
      ${links ? `<ul>${links}</ul>` : ""}
    `;
  }

  function openModal(paper) {
    modal.className = `modal modal--${noteModifier(paper)}`;
    modalBody.innerHTML = `
      ${statusBadge(paper.status, "modal__badge")} ${reviewMark(paper)}
      <h2 class="modal__title">${escapeHtml(paper.title)}</h2>
      <div class="modal__meta">
        ${escapeHtml(paper.authors)} &middot; ${paper.year ?? ""}
        ${paper.venue ? `&middot; ${escapeHtml(paper.venue)}` : ""}
        ${paper.doi_url ? `<br><a href="${escapeHtml(paper.doi_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(paper.doi)}</a>` : ""}
      </div>
      ${approachTags(paper, "modal__approach")}
      ${section("Abstract", `<p class="modal__abstract">${escapeHtml(paper.abstract)}</p>`)}
      ${renderVerdict(paper)}
      ${section(`Methods (${paper.methods.length})`, renderList(paper.methods, renderMethod))}
      ${section(`Datasets (${paper.datasets.length})`, renderList(paper.datasets, renderDataset))}
      ${section(`Checked links (${paper.links.length})`, renderList(paper.links, renderLink))}
      ${section("Availability on the publication's page", renderLandingPage(paper.availability))}
    `;
    backdrop.classList.add("is-open");
    backdrop.scrollTop = 0;
    document.body.style.overflow = "hidden";
  }

  function closeModal() {
    backdrop.classList.remove("is-open");
    document.body.style.overflow = "";
  }

  modalClose.addEventListener("click", closeModal);
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) closeModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeModal();
  });

  function searchHaystack(paper) {
    const datasetNames = (paper.datasets || []).map((d) => d.name).join(" ");
    const methodNames = (paper.methods || []).map((m) => m.name).join(" ");
    const approach = paper.approaches.map((a) => approachByValue[a]?.label).join(" ");
    return [paper.title, paper.authors, paper.venue, paper.abstract, datasetNames, methodNames, approach]
      .join(" ")
      .toLowerCase();
  }

  function applyFilters() {
    const query = searchInput.value.trim().toLowerCase();
    const filtered = papers.filter((paper) => {
      if (query && !searchHaystack(paper).includes(query)) return false;
      if (activeStatuses.size > 0 && !activeStatuses.has(paper.status)) return false;
      if (activeApproaches.size > 0 && !paper.approaches.some((a) => activeApproaches.has(a))) return false;
      if (hybridOnly && !paper.hybrid) return false;
      if (reviewedOnly && !paper.review) return false;
      return true;
    });
    renderGrid(filtered);
  }

  function renderGrid(filtered) {
    grid.innerHTML = "";
    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No papers match your search/filter.";
      grid.appendChild(empty);
    } else {
      filtered.forEach((paper) => grid.appendChild(renderCard(paper)));
    }
    resultCount.textContent = `${filtered.length} of ${papers.length} shown`;
  }

  // A "Clear …" link appended to a filter row while any of its chips is on.
  function syncClearButton(row, label, isAnyActive, onClear) {
    const existing = row.querySelector(".chip__clear");
    if (existing) existing.remove();
    if (!isAnyActive()) return;
    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "chip__clear";
    clearBtn.textContent = label;
    clearBtn.addEventListener("click", () => {
      onClear();
      row.querySelectorAll(".chip.is-active").forEach((c) => c.classList.remove("is-active"));
      clearBtn.remove();
      applyFilters();
    });
    row.appendChild(clearBtn);
  }

  function renderStatusFilter() {
    const counts = Object.fromEntries(STATUSES.map((s) => [s.value, 0]));
    papers.forEach((paper) => {
      if (paper.status in counts) counts[paper.status] += 1;
    });

    const reviewedCount = papers.filter((paper) => paper.review).length;
    statusFilterRow.innerHTML =
      '<span class="filter-row__label">Level</span>' +
      STATUSES.map(
        (s) => `<button type="button" class="chip" data-status="${s.value}" style="--chip-color:var(--status-${s.key})">
          <span class="chip__dot"></span>${s.level} · ${escapeHtml(s.label)} (${counts[s.value]})
        </button>`
      ).join("") +
      `<button type="button" class="chip chip--reviewed" style="--chip-color:var(--color-water-600)">
         &#10003; Reviewed only (${reviewedCount})
       </button>`;

    const sync = () =>
      syncClearButton(
        statusFilterRow,
        "Clear level filters",
        () => activeStatuses.size > 0 || reviewedOnly,
        () => {
          activeStatuses.clear();
          reviewedOnly = false;
        }
      );

    statusFilterRow.querySelectorAll(".chip[data-status]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const status = chip.getAttribute("data-status");
        if (activeStatuses.has(status)) activeStatuses.delete(status);
        else activeStatuses.add(status);
        chip.classList.toggle("is-active", activeStatuses.has(status));
        sync();
        applyFilters();
      });
    });

    const reviewedChip = statusFilterRow.querySelector(".chip--reviewed");
    reviewedChip.addEventListener("click", () => {
      reviewedOnly = !reviewedOnly;
      reviewedChip.classList.toggle("is-active", reviewedOnly);
      sync();
      applyFilters();
    });
  }

  function renderApproachFilter() {
    const counts = Object.fromEntries(APPROACHES.map((a) => [a.value, 0]));
    let hybridCount = 0;
    papers.forEach((paper) => {
      paper.approaches.forEach((a) => {
        if (a in counts) counts[a] += 1;
      });
      if (paper.hybrid) hybridCount += 1;
    });

    approachFilterRow.innerHTML =
      '<span class="filter-row__label">Method</span>' +
      APPROACHES.map(
        (a) => `<button type="button" class="chip" data-approach="${a.value}" style="--chip-color:var(--approach-${a.key})">
          <span class="chip__dot"></span>${escapeHtml(a.label)} (${counts[a.value]})
        </button>`
      ).join("") +
      `<span class="filter-row__sep" aria-hidden="true"></span>
       <button type="button" class="chip chip--hybrid" style="--chip-color:var(--color-hybrid)">
         <span class="chip__dot"></span>Hybrid only (${hybridCount})
       </button>`;

    const sync = () =>
      syncClearButton(
        approachFilterRow,
        "Clear method filters",
        () => activeApproaches.size > 0 || hybridOnly,
        () => {
          activeApproaches.clear();
          hybridOnly = false;
        }
      );

    approachFilterRow.querySelectorAll(".chip[data-approach]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const value = chip.getAttribute("data-approach");
        if (activeApproaches.has(value)) activeApproaches.delete(value);
        else activeApproaches.add(value);
        chip.classList.toggle("is-active", activeApproaches.has(value));
        sync();
        applyFilters();
      });
    });

    const hybridChip = approachFilterRow.querySelector(".chip--hybrid");
    hybridChip.addEventListener("click", () => {
      hybridOnly = !hybridOnly;
      hybridChip.classList.toggle("is-active", hybridOnly);
      sync();
      applyFilters();
    });
  }

  searchInput.addEventListener("input", applyFilters);

  renderStatusFilter();
  renderApproachFilter();
  renderGrid(papers);
})();
