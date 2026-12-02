/* UV Studio — global "firmwares flashed" counter.
   Reads and increments a Cloudflare Worker + KV counter, and shows the
   running total in the top bar. Entirely best-effort: any network or CORS
   failure is swallowed silently and never blocks or delays a flash. */
(function () {
    "use strict";

    // Cloudflare Worker endpoint (GET = read total, POST = +1 on success).
    const ENDPOINT = "https://uvstudio-counter.armel-fauveau.workers.dev";
    // A file:// page has the opaque `null` origin, which the production
    // Worker intentionally does not allow. Keep local development quiet: the
    // counter is optional and must never obscure serial diagnostics.
    const CAN_REACH_ENDPOINT = location.protocol === "http:" || location.protocol === "https:";

    const pill = document.getElementById("flashCounter");
    const valueEl = document.getElementById("flashCounterValue");
    if (!pill || !valueEl) return;

    let lastCount = null;

    function currentLang() {
        return window.uvStudioI18n ? window.uvStudioI18n.lang : "en";
    }

    function t(key) {
        return window.uvStudioI18n ? window.uvStudioI18n.t(key) : key;
    }

    function render(count) {
        if (typeof count !== "number" || !isFinite(count)) return;
        // Ignore a polled value lower than what we already show (KV eventual
        // consistency can briefly return a stale count right after a flash).
        if (lastCount !== null && count < lastCount) return;
        lastCount = count;
        let formatted;
        try {
            formatted = count.toLocaleString(currentLang());
        } catch (e) {
            formatted = String(count);
        }
        valueEl.textContent = formatted;
        pill.title = t("studio_flash_counter_title");
        pill.hidden = false;
    }

    function apply(response) {
        if (response && typeof response.count === "number") render(response.count);
    }

    function refresh() {
        if (!CAN_REACH_ENDPOINT) return;
        fetch(ENDPOINT, { method: "GET" })
            .then(r => (r.ok ? r.json() : null))
            .then(apply)
            .catch(() => {});
    }

    function increment() {
        if (!CAN_REACH_ENDPOINT) return;
        fetch(ENDPOINT, { method: "POST" })
            .then(r => (r.ok ? r.json() : null))
            .then(apply)
            .catch(() => {});
    }

    // Re-format the number (thousands separators are locale-specific) and
    // refresh the tooltip when the interface language changes.
    window.addEventListener("uvstudio:languagechange", () => {
        if (lastCount !== null) render(lastCount);
    });

    window.UVStudioFlashCounter = { refresh, increment };

    refresh();

    // Auto-refresh so flashes from other users worldwide appear without a
    // reload. Poll only while the tab is visible, and refresh on focus.
    if (CAN_REACH_ENDPOINT) {
        const POLL_MS = 120000;
        setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
        document.addEventListener("visibilitychange", () => {
            if (!document.hidden) refresh();
        });
    }
})();
