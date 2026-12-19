(function () {
    var HISTORY = "js/visit-history.json";
    var MAP = "js/world-map.json";
    var LIVE = "https://mantledb.sh/v2/0xjackling-homepage/live";
    var INC = "https://mantledb.sh/v2/increment/0xjackling-homepage/live";
    var GEO = "https://api.country.is/";
    var VISITOR_KEY = "homepage-visitor-counted";
    var LIVE_HOST = "0xjackling.github.io";
    var MAP_W = 1000;
    var MAP_H = 414;
    var LAT_MAX = 84;
    var LAT_MIN = -60;
    var COLOR_MAX = "#142249";
    var COLOR_MIN = "#c5d0e0";
    var COLOR_NONE = "#e6eaf0";

    var totalEl = document.getElementById("visit-total");
    var mapEl = document.getElementById("visit-map");
    if (!totalEl || !mapEl) return;

    var names = null;
    var mapDoc = null;
    var tipEl = null;
    try {
        names = new Intl.DisplayNames(["en"], { type: "region" });
    } catch (err) {
        names = null;
    }

    function countryName(code) {
        if (names && /^[A-Z]{2}$/.test(code)) {
            try {
                var label = names.of(code);
                if (label) return label;
            } catch (err) {}
        }
        return code || "";
    }

    function whole(value) {
        var n = Number(value);
        return isFinite(n) && n > 0 ? Math.floor(n) : 0;
    }

    function cleanHistory(doc) {
        var out = { users: 0, views: 0, countries: {} };
        if (!doc || typeof doc !== "object") return out;
        var countries = doc.countries && typeof doc.countries === "object" ? doc.countries : {};
        var countryTotal = 0;
        Object.keys(countries).forEach(function (key) {
            if (!/^[A-Z]{2}$/.test(key)) return;
            var count = whole(countries[key]);
            if (!count) return;
            out.countries[key] = count;
            countryTotal += count;
        });
        out.users = whole(doc.users) || countryTotal;
        out.views = whole(doc.views);
        return out;
    }

    function cleanLive(doc) {
        var out = { users: 0, views: 0, countries: {} };
        if (!doc || typeof doc !== "object") return out;
        out.users = whole(doc.users);
        out.views = whole(doc.views);
        Object.keys(doc).forEach(function (key) {
            if (!/^[A-Z]{2}$/.test(key)) return;
            var count = whole(doc[key]);
            if (count) out.countries[key] = count;
        });
        return out;
    }

    function merge(history, live) {
        var countries = {};
        Object.keys(history.countries).forEach(function (key) {
            countries[key] = history.countries[key];
        });
        Object.keys(live.countries).forEach(function (key) {
            countries[key] = (countries[key] || 0) + live.countries[key];
        });
        var rows = Object.keys(countries).map(function (key) {
            return { code: key, count: countries[key] };
        });
        return {
            users: history.users + live.users,
            views: history.views + live.views,
            countries: rows
        };
    }

    function visitorWord(n) {
        return n === 1 ? "visitor" : "visitors";
    }

    function viewWord(n) {
        return n === 1 ? "page view" : "page views";
    }

    function mapCode(code) {
        if (code === "HK" || code === "MO" || code === "TW") return "CN";
        return code;
    }

    function visitMap(stats) {
        var values = {};
        var max = 0;
        stats.countries.forEach(function (row) {
            var code = mapCode(row.code);
            values[code] = (values[code] || 0) + row.count;
            if (values[code] > max) max = values[code];
        });
        return { values: values, max: max };
    }

    function hexToRgb(hex) {
        return [
            parseInt(hex.slice(1, 3), 16),
            parseInt(hex.slice(3, 5), 16),
            parseInt(hex.slice(5, 7), 16)
        ];
    }

    function mixColor(a, b, t) {
        var left = hexToRgb(a);
        var right = hexToRgb(b);
        var rgb = left.map(function (channel, i) {
            return Math.round(channel + (right[i] - channel) * t);
        });
        return "rgb(" + rgb.join(",") + ")";
    }

    function fillFor(count, max) {
        if (!count) return COLOR_NONE;
        if (max <= 1) return COLOR_MAX;
        return mixColor(COLOR_MIN, COLOR_MAX, count / max);
    }

    function project(lon, lat) {
        var x = (lon + 180) / 360 * MAP_W;
        var y = (LAT_MAX - lat) / (LAT_MAX - LAT_MIN) * MAP_H;
        return [x, y];
    }

    function ringPath(ring) {
        var d = "";
        var prev = null;
        var drawing = false;
        ring.forEach(function (pt) {
            if (prev && Math.abs(pt[0] - prev[0]) > 180) drawing = false;
            var xy = project(pt[0], pt[1]);
            d += (drawing ? "L" : "M") + xy[0].toFixed(1) + " " + xy[1].toFixed(1);
            drawing = true;
            prev = pt;
        });
        return d + "Z";
    }

    function geometryPath(geom) {
        if (!geom) return "";
        var polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
        return polys.map(function (poly) {
            return poly.map(ringPath).join("");
        }).join("");
    }

    function ensureTooltip() {
        if (tipEl) return tipEl;
        tipEl = document.createElement("div");
        tipEl.className = "visit-tooltip";
        tipEl.hidden = true;
        document.body.appendChild(tipEl);
        return tipEl;
    }

    function hideTooltip() {
        if (tipEl) tipEl.hidden = true;
    }

    function showTooltip(code, count, event) {
        var tip = ensureTooltip();
        var detail = count ? count.toLocaleString("en-US") + " " + visitorWord(count) : "No visitors";
        tip.textContent = "";
        var title = document.createElement("div");
        var body = document.createElement("div");
        title.className = "visit-tooltip-title";
        body.className = "visit-tooltip-content";
        title.textContent = countryName(code);
        body.textContent = detail;
        tip.appendChild(title);
        tip.appendChild(body);
        tip.hidden = false;
        tip.style.left = (event.clientX + 12) + "px";
        tip.style.top = (event.clientY + 12) + "px";
    }

    function drawMap(stats) {
        var painted = visitMap(stats);
        var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 " + MAP_W + " " + MAP_H);
        svg.setAttribute("role", "img");
        svg.setAttribute("aria-label", "Visitors by country");
        mapDoc.features.forEach(function (feature) {
            var props = feature.properties || {};
            var code = props.iso_a2 && props.iso_a2 !== "-99" ? props.iso_a2 : "";
            if (code === "AQ") return;
            var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
            var count = code ? (painted.values[code] || 0) : 0;
            path.setAttribute("d", geometryPath(feature.geometry));
            path.setAttribute("fill", fillFor(count, painted.max));
            path.setAttribute("fill-rule", "evenodd");
            if (code) {
                path.setAttribute("data-code", code);
                path.setAttribute("data-count", String(count));
                path.addEventListener("mousemove", function (event) {
                    showTooltip(code, count, event);
                });
                path.addEventListener("mouseleave", hideTooltip);
            }
            svg.appendChild(path);
        });
        mapEl.textContent = "";
        mapEl.appendChild(svg);
        mapEl.addEventListener("mouseleave", hideTooltip);
    }

    function render(stats) {
        totalEl.textContent = "";
        var strong = document.createElement("strong");
        strong.textContent = stats.users.toLocaleString("en-US");
        totalEl.appendChild(strong);
        totalEl.appendChild(document.createTextNode(" " + visitorWord(stats.users)));
        if (stats.views) {
            totalEl.appendChild(document.createTextNode(" · "));
            var views = document.createElement("strong");
            views.textContent = stats.views.toLocaleString("en-US");
            totalEl.appendChild(views);
            totalEl.appendChild(document.createTextNode(" " + viewWord(stats.views)));
        }
        if (!mapDoc) return;
        drawMap(stats);
    }

    function loadJson(url) {
        return fetch(url, { cache: "no-store" }).then(function (res) {
            if (!res.ok) throw new Error("load failed");
            return res.json();
        });
    }

    function readLiveResponse() {
        return fetch(LIVE, { cache: "no-store" }).then(function (res) {
            if (res.status === 404) return { missing: true, doc: null };
            if (!res.ok) throw new Error("live read failed");
            return res.json().then(function (doc) {
                return { missing: false, doc: doc };
            });
        });
    }

    function readLive() {
        return readLiveResponse().then(function (state) {
            return state.doc;
        }).catch(function () {
            return null;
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
        return readLiveResponse().then(function (state) {
            if (!state.missing) return state.doc;
            return writeJson(LIVE, "POST", { users: 0, views: 0 }).then(function () {
                return readLiveResponse();
            }).then(function (created) {
                return created.doc;
            });
        });
    }

    function bump(key) {
        return fetch(INC, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ key: key, by: 1 })
        }).then(function (res) {
            if (res.ok) return res.json();
            return ensureDoc().then(function (doc) {
                var current = doc && typeof doc === "object" ? Number(doc[key]) : NaN;
                var ready = isFinite(current) ? Promise.resolve() : writeJson(LIVE, "PATCH", (function () {
                    var patch = {};
                    patch[key] = 0;
                    return patch;
                })());
                return ready.then(function () {
                    return writeJson(INC, "POST", { key: key, by: 1 });
                });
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
            if (localStorage.getItem(VISITOR_KEY) === "1") return true;
        } catch (err) {}
        try {
            return sessionStorage.getItem(VISITOR_KEY) === "1";
        } catch (err) {
            return false;
        }
    }

    function markCounted() {
        try {
            localStorage.setItem(VISITOR_KEY, "1");
        } catch (err) {}
        try {
            sessionStorage.setItem(VISITOR_KEY, "1");
        } catch (err) {}
    }

    function recordVisit() {
        if (location.hostname !== LIVE_HOST) return Promise.resolve();
        return ensureDoc().then(function () {
            return bump("views");
        }).then(function () {
            if (alreadyCounted()) return;
            return bump("users").then(function () {
                markCounted();
                return lookupCountry().then(function (code) {
                    if (!code) return;
                    return bump(code).catch(function () {});
                });
            });
        }).catch(function () {});
    }

    Promise.all([
        loadJson(HISTORY),
        loadJson(MAP).then(function (doc) {
            mapDoc = doc;
        }),
        readLive()
    ]).then(function (parts) {
        var history = cleanHistory(parts[0]);
        render(merge(history, cleanLive(parts[2])));
        return recordVisit().then(readLive).then(function (live) {
            render(merge(history, cleanLive(live)));
        });
    }).catch(function () {
        totalEl.textContent = "Visit count unavailable.";
    });
})();
