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

  enhanceNotebookPresentation();
  var notebookRoot = document.getElementById("root");
  if (notebookRoot) {
    new MutationObserver(schedulePresentationEnhancement).observe(notebookRoot, {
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
