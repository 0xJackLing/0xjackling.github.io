(function () {
    var DOC = "https://mantledb.sh/v2/0xjackling-homepage/visits";
    var INC = "https://mantledb.sh/v2/increment/0xjackling-homepage/visits";
    var GEO = "https://api.country.is/";
    var SESSION_KEY = "homepage-visit-counted";
    var LIVE_HOST = "0xjackling.github.io";

    var totalEl = document.getElementById("visit-total");
    var mapEl = document.getElementById("visit-map");
    var placesEl = document.getElementById("visit-places");
    if (!totalEl || !mapEl || !placesEl) return;

    var names = null;
    try {
        names = new Intl.DisplayNames(["en"], { type: "region" });
    } catch (err) {
        names = null;
    }

    function countryName(code) {
        if (names) {
            try {
                var label = names.of(code);
                if (label) return label;
            } catch (err) {}
        }
        return code;
    }

    function escapeHtml(text) {
        return String(text).replace(/[&<>"']/g, function (ch) {
            return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
        });
    }

    function clean(doc) {
        var out = { total: 0, countries: [] };
        if (!doc || typeof doc !== "object") return out;
        var total = Number(doc.total);
        if (isFinite(total) && total >= 0) out.total = Math.floor(total);
        Object.keys(doc).forEach(function (key) {
            if (!/^[A-Z]{2}$/.test(key)) return;
            var n = Number(doc[key]);
            if (!isFinite(n) || n <= 0) return;
            out.countries.push({ code: key, count: Math.floor(n) });
        });
        out.countries.sort(function (a, b) {
            if (b.count !== a.count) return b.count - a.count;
            return countryName(a.code).localeCompare(countryName(b.code));
        });
        return out;
    }

    function visitWord(n) {
        return n === 1 ? "visit" : "visits";
    }

    function render(stats) {
        totalEl.textContent = "";
        var strong = document.createElement("strong");
        strong.textContent = stats.total.toLocaleString("en-US");
        totalEl.appendChild(strong);
        totalEl.appendChild(document.createTextNode(" " + visitWord(stats.total)));

        placesEl.textContent = "";
        if (!stats.countries.length) {
            if (stats.total) {
                var empty = document.createElement("li");
                empty.className = "visit-empty";
                empty.textContent = "Country not recorded for these visits.";
                placesEl.appendChild(empty);
            }
        } else {
            stats.countries.forEach(function (row) {
                var item = document.createElement("li");
                var name = document.createElement("span");
                name.textContent = countryName(row.code);
                var count = document.createElement("span");
                count.className = "n";
                count.textContent = row.count.toLocaleString("en-US");
                item.appendChild(name);
                item.appendChild(count);
                placesEl.appendChild(item);
            });
        }
        placesEl.hidden = !placesEl.children.length;

        if (typeof svgMap !== "function") return;
        var values = {};
        stats.countries.forEach(function (row) {
            values[row.code] = { visits: row.count };
        });
        mapEl.textContent = "";
        new svgMap({
            targetElementID: "visit-map",
            mouseWheelZoomEnabled: false,
            hideFlag: true,
            colorMax: "#142249",
            colorMin: "#c5d0e0",
            colorNoData: "#e6eaf0",
            noDataText: "No visits",
            initialZoom: 1,
            minZoom: 1,
            data: {
                data: {
                    visits: {
                        name: "Visits",
                        format: "{0}",
                        thousandSeparator: ","
                    }
                },
                applyData: "visits",
                values: values
            },
            onGetTooltip: function (tooltipDiv, countryID, countryValues) {
                var n = countryValues && countryValues.visits ? countryValues.visits : 0;
                var detail = n ? n.toLocaleString("en-US") + " " + visitWord(n) : "No visits";
                return '<div class="svgMap-tooltip-content-container"><div class="svgMap-tooltip-title">' +
                    escapeHtml(countryName(countryID)) +
                    '</div><div class="svgMap-tooltip-content">' + escapeHtml(detail) + "</div></div>";
            }
        });
        var mapSvg = mapEl.querySelector("svg");
        if (mapSvg && typeof svgPanZoom === "function") {
            var pan = svgPanZoom(mapSvg);
            if (pan) {
                if (pan.disablePan) pan.disablePan();
                if (pan.disableZoom) pan.disableZoom();
                if (pan.disableDblClickZoom) pan.disableDblClickZoom();
                if (pan.disableMouseWheelZoom) pan.disableMouseWheelZoom();
            }
        }
    }

    function readDoc() {
        return fetch(DOC, { cache: "no-store" }).then(function (res) {
            if (res.status === 404) return null;
            if (!res.ok) throw new Error("read failed");
            return res.json();
        });
    }

    function writeJson(url, method, body) {
        return fetch(url, {
            method: method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        }).then(function (res) {
            if (!res.ok) throw new Error("write failed");
            return res.json();
        });
    }

    function ensureDoc() {
        return readDoc().then(function (doc) {
            if (doc) return doc;
            return writeJson(DOC, "POST", { total: 0 }).then(readDoc);
        });
    }

    function bump(key) {
        return fetch(INC, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ key: key, by: 1 })
        }).then(function (res) {
            if (res.ok) return res.json();
            var patch = {};
            patch[key] = 0;
            return writeJson(DOC, "PATCH", patch).then(function () {
                return writeJson(INC, "POST", { key: key, by: 1 });
            });
        });
    }

    function lookupCountry() {
        return fetch(GEO, { cache: "no-store" }).then(function (res) {
            if (!res.ok) return "";
            return res.json().then(function (body) {
                var code = body && typeof body.country === "string" ? body.country.toUpperCase() : "";
                return /^[A-Z]{2}$/.test(code) ? code : "";
            });
        }).catch(function () {
            return "";
        });
    }

    function alreadyCounted() {
        try {
            return sessionStorage.getItem(SESSION_KEY) === "1";
        } catch (err) {
            return false;
        }
    }

    function markCounted() {
        try {
            sessionStorage.setItem(SESSION_KEY, "1");
        } catch (err) {}
    }

    function recordVisit() {
        if (location.hostname !== LIVE_HOST || alreadyCounted()) return Promise.resolve();
        return ensureDoc().then(function () {
            return lookupCountry();
        }).then(function (code) {
            return bump("total").then(function () {
                markCounted();
                if (!code) return;
                return bump(code).catch(function () {});
            });
        });
    }

    recordVisit().catch(function () {}).then(function () {
        return readDoc();
    }).then(function (doc) {
        render(clean(doc || { total: 0 }));
    }).catch(function () {
        totalEl.textContent = "Visit count unavailable.";
        placesEl.textContent = "";
    });
})();
