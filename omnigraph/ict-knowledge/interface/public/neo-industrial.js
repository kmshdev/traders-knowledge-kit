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

  function write(element, value) {
    if (element) element.textContent = value;
  }

  function number(value) {
    return new Intl.NumberFormat("en-US").format(value);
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
