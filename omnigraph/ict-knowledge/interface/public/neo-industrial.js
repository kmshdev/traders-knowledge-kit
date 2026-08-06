(function () {
  "use strict";

  var ids = {
    serverVersion: document.getElementById("neo-server-version"),
    nodeCount: document.getElementById("neo-node-count"),
    edgeCount: document.getElementById("neo-edge-count"),
    queryCount: document.getElementById("neo-query-count"),
    statusLight: document.getElementById("neo-status-light"),
    statusLabel: document.getElementById("neo-status-label"),
  };

  var emptyStates = {
    "concept-search-results": {
      message: "No concepts match this search. Try another concept name or abbreviation.",
      tone: "no-results",
    },
    "source-impact-map": {
      message: "No concepts cite this source ID. Try another registered source.",
      tone: "no-results",
    },
    "ontology-quality": {
      message: "All concepts have a citation path. No untraced units found.",
      tone: "healthy",
    },
  };
  var integerFormatter = new Intl.NumberFormat("en-US");
  var confidenceEnums = {
    high: true,
    medium: true,
    "community-attributed": true,
    disputed: true,
    "demo-stage": true,
  };

  function write(element, value) {
    if (element) element.textContent = value;
  }

  function number(value) {
    return integerFormatter.format(value);
  }

  function enhanceEmptyStates() {
    Object.keys(emptyStates).forEach(function (cardId) {
      var card = document.getElementById(cardId);
      if (!card) return;

      var paragraphs = Array.prototype.slice.call(card.querySelectorAll("p"));
      var target = paragraphs.find(function (paragraph) {
        return (
          paragraph.textContent.trim() === "(no rows)" ||
          paragraph.dataset.neoEmptyState === "true"
        );
      });

      if (!target) {
        card.removeAttribute("data-neo-empty");
        return;
      }

      var state = emptyStates[cardId];
      target.textContent = state.message;
      target.dataset.neoEmptyState = "true";
      target.dataset.neoEmptyTone = state.tone;
      target.classList.add("neo-empty-state");
      target.setAttribute("role", "status");
      target.setAttribute("aria-live", "polite");
      card.dataset.neoEmpty = state.tone;
    });
  }

  function cardContext(cardId) {
    if (/source|citation/.test(cardId)) return "provenance";
    if (/status|quality|projection/.test(cardId)) return "system";
    if (/signal|input|query/.test(cardId)) return "signal";
    if (/result|slice|network|section|map/.test(cardId)) return "index";
    if (/selected|governed|concept/.test(cardId)) return "record";
    return "reference";
  }

  function textWithoutControls(element) {
    if (!element) return "";
    var text = [];
    var walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    var node = walker.nextNode();
    while (node) {
      var parent = node.parentElement;
      if (!parent || !parent.closest("button, svg")) text.push(node.textContent);
      node = walker.nextNode();
    }
    return text.join(" ").replace(/\s+/g, " ").trim();
  }

  function selectedConceptId() {
    var chips = Array.prototype.slice.call(document.querySelectorAll("#root span"));
    var chip = chips.find(function (candidate) {
      return (
        candidate.children[0] &&
        candidate.children[0].textContent.trim().toLowerCase() === "selected · concept"
      );
    });
    return chip && chip.children[1] ? chip.children[1].textContent.trim() : "selected-concept";
  }

  function conceptTitle(id) {
    var acronyms = {
      ce: "CE",
      choch: "CHoCH",
      crt: "CRT",
      erl: "ERL",
      fvg: "FVG",
      ict: "ICT",
      ifvg: "IFVG",
      ipda: "IPDA",
      irl: "IRL",
      mss: "MSS",
      ndog: "NDOG",
      nwog: "NWOG",
      ote: "OTE",
      pd: "PD",
      smt: "SMT",
    };
    return id
      .split("-")
      .map(function (part) {
        return acronyms[part] || part.charAt(0).toUpperCase() + part.slice(1);
      })
      .join(" ");
  }

  function referenceRows(card) {
    return Array.prototype.slice
      .call(card.querySelectorAll('[data-slot="table"] tbody [data-slot="table-row"]'))
      .map(function (sourceRow) {
        var cells = sourceRow.querySelectorAll('[data-slot="table-cell"]');
        if (cells.length < 4) return null;
        var id = textWithoutControls(cells[0]);
        if (!id) return null;
        return {
          id: id,
          title: textWithoutControls(cells[1]) || conceptTitle(id),
          confidence: textWithoutControls(cells[2]) || "unclassified",
          year: textWithoutControls(cells[3]) || "year unknown",
          sourceRow: sourceRow,
        };
      })
      .filter(Boolean);
  }

  function svgElement(name, attributes) {
    var element = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.keys(attributes).forEach(function (key) {
      element.setAttribute(key, String(attributes[key]));
    });
    return element;
  }

  function networkButton(label, text) {
    var button = document.createElement("button");
    button.type = "button";
    button.className = "neo-network-action";
    button.setAttribute("aria-label", label);
    button.textContent = text;
    return button;
  }

  function setActiveNetworkNode(network, activeId, status, row) {
    var previousId = network.neoActiveId;
    if (previousId && network.neoNodeById[previousId]) {
      network.neoNodeById[previousId].classList.remove("is-active");
      network.neoEdgeById[previousId].classList.remove("is-active");
    }
    network.neoActiveId = activeId;
    network.classList.toggle("has-active", Boolean(activeId));
    if (activeId && network.neoNodeById[activeId]) {
      network.neoNodeById[activeId].classList.add("is-active");
      network.neoEdgeById[activeId].classList.add("is-active");
    }
    status.textContent = row
      ? row.title + " / " + row.confidence + " confidence / introduced " + row.year
      : "Scroll horizontally / hover or focus to trace / select to re-center.";
  }

  function disconnectNetwork(network) {
    if (network && network.neoRevealObserver) network.neoRevealObserver.disconnect();
    if (network && network.neoScrollFrame) {
      window.cancelAnimationFrame(network.neoScrollFrame);
    }
  }

  function enhanceReferenceNetwork() {
    var card = document.getElementById("reference-network");
    if (!card) return;

    var previous = card.querySelector(".neo-context-network");
    var tableContainer = card.querySelector('[data-slot="table-container"]');
    var tableViewport = tableContainer && tableContainer.parentElement;
    if (!tableContainer || !tableViewport) {
      disconnectNetwork(previous);
      if (previous) previous.remove();
      var staleTable = card.querySelector(".neo-context-network__table");
      if (staleTable) {
        staleTable.hidden = false;
        staleTable.classList.remove("neo-context-network__table");
      }
      return;
    }

    var centerId = selectedConceptId();
    var sourceSignature = centerId + "\n" + tableContainer.textContent;
    if (
      previous &&
      previous.neoTableViewport === tableViewport &&
      previous.neoSourceSignature === sourceSignature
    ) {
      return;
    }

    var rows = referenceRows(card);
    if (rows.length === 0) {
      disconnectNetwork(previous);
      if (previous) previous.remove();
      tableViewport.hidden = false;
      tableViewport.classList.remove("neo-context-network__table");
      return;
    }

    var signature = JSON.stringify([
      centerId,
      rows.map(function (row) {
        return [row.id, row.title, row.confidence, row.year];
      }),
    ]);
    disconnectNetwork(previous);
    if (previous) previous.remove();

    tableViewport.classList.add("neo-context-network__table");
    tableViewport.hidden = true;
    if (!tableViewport.id) tableViewport.id = "reference-network-list";

    var network = document.createElement("section");
    network.className = "neo-context-network";
    network.dataset.signature = signature;
    network.neoSourceSignature = sourceSignature;
    network.neoTableViewport = tableViewport;
    network.neoActiveId = "";
    network.neoNodeById = Object.create(null);
    network.neoEdgeById = Object.create(null);
    network.setAttribute("aria-label", "Context network for " + conceptTitle(centerId));

    var toolbar = document.createElement("div");
    toolbar.className = "neo-network-toolbar";

    var intro = document.createElement("div");
    intro.className = "neo-network-intro";
    var kicker = document.createElement("p");
    kicker.className = "neo-network-kicker";
    kicker.textContent = "[ REFERENCESCONCEPT / LIVE NEIGHBORHOOD ]";
    var heading = document.createElement("h3");
    heading.textContent = conceptTitle(centerId);
    var instruction = document.createElement("p");
    instruction.textContent =
      "Scroll the relation field horizontally. Select any linked unit to make it the new center.";
    intro.append(kicker, heading, instruction);

    var actions = document.createElement("div");
    actions.className = "neo-network-actions";
    var count = document.createElement("span");
    count.className = "neo-network-count";
    count.textContent = String(rows.length).padStart(2, "0") + " linked units";
    var previousButton = networkButton("Reveal previous context nodes", "←");
    var nextButton = networkButton("Reveal more context nodes", "→");
    var listButton = networkButton("Show exact linked-unit table", "List view");
    listButton.setAttribute("aria-expanded", "false");
    listButton.setAttribute("aria-controls", tableViewport.id);
    actions.append(count, previousButton, nextButton, listButton);
    toolbar.append(intro, actions);

    var canvas = document.createElement("div");
    canvas.className = "neo-network-canvas";

    var rootDock = document.createElement("div");
    rootDock.className = "neo-network-root-dock";
    var rootNode = document.createElement("div");
    rootNode.className = "neo-network-root";
    rootNode.setAttribute("role", "group");
    rootNode.setAttribute("aria-label", "Selected concept " + conceptTitle(centerId));
    var rootType = document.createElement("span");
    rootType.textContent = "Selected concept";
    var rootTitle = document.createElement("strong");
    rootTitle.textContent = conceptTitle(centerId);
    var rootId = document.createElement("code");
    rootId.textContent = centerId;
    var rootPort = document.createElement("i");
    rootPort.setAttribute("aria-hidden", "true");
    rootNode.append(rootType, rootTitle, rootId, rootPort);
    rootDock.appendChild(rootNode);

    var viewport = document.createElement("div");
    viewport.className = "neo-network-viewport";
    viewport.dataset.scrollPosition = "start";
    var scroller = document.createElement("div");
    scroller.className = "neo-network-scroller";
    scroller.tabIndex = 0;
    scroller.setAttribute("role", "region");
    scroller.setAttribute("aria-label", "Horizontally scrollable related concepts");

    var lanes = 3;
    var columnWidth = 262;
    var stageHeight = 314;
    var nodeWidth = 218;
    var nodeHeight = 72;
    var columns = Math.ceil(rows.length / lanes);
    var stageWidth = Math.max(720, columns * columnWidth + 120);
    var stage = document.createElement("div");
    stage.className = "neo-network-stage";
    stage.style.width = stageWidth + "px";
    stage.style.height = stageHeight + "px";

    var graph = svgElement("svg", {
      class: "neo-network-graph",
      viewBox: "0 0 " + stageWidth + " " + stageHeight,
      preserveAspectRatio: "none",
      "aria-hidden": "true",
    });
    var nodes = [];
    var edges = [];

    rows.forEach(function (row, index) {
      var column = Math.floor(index / lanes);
      var lane = index % lanes;
      var nodeX = 38 + column * columnWidth;
      var nodeY = 19 + lane * 92;
      var nodeCenterY = nodeY + nodeHeight / 2;
      var bend = Math.max(58, nodeX * 0.42);
      var path = svgElement("path", {
        class: "neo-network-edge",
        d:
          "M 0 " +
          stageHeight / 2 +
          " C " +
          bend +
          " " +
          stageHeight / 2 +
          ", " +
          (nodeX - bend * 0.28) +
          " " +
          nodeCenterY +
          ", " +
          nodeX +
          " " +
          nodeCenterY,
      });
      path.dataset.nodeId = row.id;
      graph.appendChild(path);
      edges.push(path);
      network.neoEdgeById[row.id] = path;

      var node = document.createElement("button");
      node.type = "button";
      node.className = "neo-network-node";
      node.dataset.nodeId = row.id;
      node.dataset.confidence = row.confidence.toLowerCase();
      node.dataset.networkIndex = String(index);
      node.tabIndex = index === 0 ? 0 : -1;
      node.style.left = nodeX + "px";
      node.style.top = nodeY + "px";
      node.style.width = nodeWidth + "px";
      node.setAttribute(
        "aria-label",
        "Select " + row.title + ", " + row.confidence + " confidence, introduced " + row.year,
      );

      var nodeIndex = document.createElement("span");
      nodeIndex.className = "neo-network-node__index";
      nodeIndex.textContent =
        String(index + 1).padStart(2, "0") + " / " + String(rows.length).padStart(2, "0");
      var nodeTitle = document.createElement("strong");
      nodeTitle.textContent = row.title;
      var nodeMeta = document.createElement("span");
      nodeMeta.className = "neo-network-node__meta";
      nodeMeta.textContent = row.confidence + " · " + row.year;
      node.append(nodeIndex, nodeTitle, nodeMeta);

      node.addEventListener("mouseenter", function () {
        setActiveNetworkNode(network, row.id, status, row);
      });
      node.addEventListener("mouseleave", function () {
        if (document.activeElement !== node) setActiveNetworkNode(network, "", status, null);
      });
      node.addEventListener("focus", function () {
        if (network.neoTabStop && network.neoTabStop !== node) {
          network.neoTabStop.tabIndex = -1;
        }
        network.neoTabStop = node;
        node.tabIndex = 0;
        setActiveNetworkNode(network, row.id, status, row);
      });
      node.addEventListener("blur", function () {
        window.requestAnimationFrame(function () {
          if (!network.contains(document.activeElement)) {
            setActiveNetworkNode(network, "", status, null);
          }
        });
      });
      node.addEventListener("click", function () {
        status.textContent = "Re-centering on " + row.title + "…";
        row.sourceRow.click();
      });
      node.addEventListener("keydown", function (event) {
        var movements = {
          ArrowLeft: -lanes,
          ArrowRight: lanes,
          ArrowUp: -1,
          ArrowDown: 1,
        };
        var recognized = event.key === "Home" || event.key === "End" || event.key in movements;
        if (!recognized) return;
        event.preventDefault();
        var movement = movements[event.key];
        var destination = index;
        if (event.key === "Home") destination = 0;
        if (event.key === "End") destination = rows.length - 1;
        if (movement) destination = Math.max(0, Math.min(rows.length - 1, index + movement));
        if (destination !== index) {
          var target = network.querySelector('[data-network-index="' + destination + '"]');
          if (target) target.focus({ preventScroll: false });
        }
      });
      nodes.push(node);
      network.neoNodeById[row.id] = node;
      if (index === 0) network.neoTabStop = node;
    });

    stage.appendChild(graph);
    nodes.forEach(function (node) {
      stage.appendChild(node);
    });
    scroller.appendChild(stage);
    viewport.appendChild(scroller);
    canvas.append(rootDock, viewport);

    var footer = document.createElement("div");
    footer.className = "neo-network-footer";
    var status = document.createElement("p");
    status.className = "neo-network-status";
    status.id = "neo-network-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    status.textContent = "Scroll horizontally / hover or focus to trace / select to re-center.";
    var progress = document.createElement("div");
    progress.className = "neo-network-progress";
    progress.setAttribute("role", "progressbar");
    progress.setAttribute("aria-label", "Horizontal context reveal progress");
    progress.setAttribute("aria-valuemin", "0");
    progress.setAttribute("aria-valuemax", "100");
    progress.setAttribute("aria-valuenow", "0");
    var progressBar = document.createElement("span");
    progress.appendChild(progressBar);
    footer.append(status, progress);

    network.append(toolbar, canvas, footer);
    tableViewport.parentElement.insertBefore(network, tableViewport);

    function updateScrollState() {
      network.neoScrollFrame = 0;
      var maximum = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
      var fraction = maximum === 0 ? 1 : scroller.scrollLeft / maximum;
      var rounded = Math.round(fraction * 100);
      progress.style.setProperty("--neo-network-progress", String(fraction));
      progress.setAttribute("aria-valuenow", String(rounded));
      previousButton.disabled = scroller.scrollLeft <= 2;
      nextButton.disabled = scroller.scrollLeft >= maximum - 2;
      viewport.dataset.scrollPosition =
        scroller.scrollLeft <= 2 ? "start" : scroller.scrollLeft >= maximum - 2 ? "end" : "middle";
    }

    function scheduleScrollState() {
      if (network.neoScrollFrame) return;
      network.neoScrollFrame = window.requestAnimationFrame(updateScrollState);
    }

    scroller.addEventListener("scroll", scheduleScrollState, { passive: true });
    var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    function revealBy(direction) {
      scroller.scrollBy({
        left: direction * Math.max(280, scroller.clientWidth * 0.72),
        behavior: reducedMotion.matches ? "auto" : "smooth",
      });
    }
    previousButton.addEventListener("click", function () {
      revealBy(-1);
    });
    nextButton.addEventListener("click", function () {
      revealBy(1);
    });
    listButton.addEventListener("click", function () {
      var willOpen = tableViewport.hidden;
      tableViewport.hidden = !willOpen;
      network.classList.toggle("is-list-view", willOpen);
      listButton.setAttribute("aria-expanded", String(willOpen));
      listButton.setAttribute(
        "aria-label",
        willOpen ? "Hide exact linked-unit table" : "Show exact linked-unit table",
      );
      listButton.textContent = willOpen ? "Hide list" : "List view";
    });

    if ("IntersectionObserver" in window) {
      network.neoRevealObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            entry.target.classList.add("is-revealed");
            var edge = edges[Number(entry.target.dataset.networkIndex)];
            if (edge) edge.classList.add("is-revealed");
            network.neoRevealObserver.unobserve(entry.target);
          });
        },
        { root: scroller, threshold: 0.48 },
      );
      nodes.forEach(function (node) {
        network.neoRevealObserver.observe(node);
      });
    } else {
      nodes.forEach(function (node) {
        node.classList.add("is-revealed");
      });
      graph.querySelectorAll(".neo-network-edge").forEach(function (edge) {
        edge.classList.add("is-revealed");
      });
    }

    updateScrollState();
  }

  function enhanceConfidenceBadges() {
    document.querySelectorAll('#root [data-slot="badge"]').forEach(function (badge) {
      var value = badge.textContent.trim().toLowerCase();
      if (confidenceEnums[value]) {
        badge.dataset.neoEnum = value;
      } else {
        badge.removeAttribute("data-neo-enum");
      }
    });
  }

  function enhanceCards() {
    document.querySelectorAll('#root [data-slot="card"][id]').forEach(function (card) {
      card.dataset.neoContext = cardContext(card.id);
    });
  }

  function enhanceNotebookPresentation() {
    enhanceEmptyStates();
    enhanceConfidenceBadges();
    enhanceCards();
    enhanceReferenceNetwork();
  }

  var presentationUpdateScheduled = false;
  function schedulePresentationEnhancement() {
    if (presentationUpdateScheduled) return;
    presentationUpdateScheduled = true;
    window.requestAnimationFrame(function () {
      presentationUpdateScheduled = false;
      enhanceNotebookPresentation();
    });
  }

  function shouldEnhanceForMutations(records) {
    return records.some(function (record) {
      var target =
        record.target.nodeType === Node.ELEMENT_NODE
          ? record.target
          : record.target.parentElement;
      return !target || !target.closest(".neo-context-network");
    });
  }

  enhanceNotebookPresentation();
  var notebookRoot = document.getElementById("root");
  if (notebookRoot) {
    new MutationObserver(function (records) {
      if (shouldEnhanceForMutations(records)) schedulePresentationEnhancement();
    }).observe(notebookRoot, {
      childList: true,
      subtree: true,
    });
  }

  fetch("/api/status", { headers: { accept: "application/json" }, cache: "no-store" })
    .then(function (response) {
      if (!response.ok) throw new Error("status endpoint unavailable");
      return response.json();
    })
    .then(function (status) {
      write(ids.serverVersion, "OG " + status.serverVersion + " / SDK " + status.sdkVersion);
      write(ids.nodeCount, number(status.nodeCount));
      write(ids.edgeCount, number(status.edgeCount));
      write(ids.queryCount, String(status.queryCount).padStart(2, "0") + " OPS");
      write(
        ids.statusLabel,
        status.compatible ? "SYSTEM LINK / NOMINAL" : "SYSTEM LINK / VERSION DRIFT",
      );
      if (ids.statusLight) ids.statusLight.classList.toggle("is-online", status.compatible);
      document.documentElement.dataset.system = status.compatible ? "nominal" : "degraded";
    })
    .catch(function () {
      write(ids.serverVersion, "OFFLINE");
      write(ids.statusLabel, "SYSTEM LINK / UNAVAILABLE");
      document.documentElement.dataset.system = "offline";
    });
})();
