(function () {
    var HISTORY = "js/visit-history.json";
    var MAP = "js/world-map.json";
    var MAP_W = 1000;
    var MAP_H = 500;
    var LAT_MAX = 84;
    var LAT_MIN = -90;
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

    function clean(doc) {
        var out = { total: 0, countries: [], start: "", end: "" };
        if (!doc || typeof doc !== "object") return out;
        out.start = typeof doc.start === "string" ? doc.start : "";
        out.end = typeof doc.end === "string" ? doc.end : "";
        var countries = doc.countries && typeof doc.countries === "object" ? doc.countries : {};
        Object.keys(countries).forEach(function (key) {
            if (!/^[A-Z]{2}$/.test(key)) return;
            var n = Number(countries[key]);
            if (!isFinite(n) || n <= 0) return;
            var count = Math.floor(n);
            out.countries.push({ code: key, count: count });
            out.total += count;
        });
        return out;
    }

    function userWord(n) {
        return n === 1 ? "active user" : "active users";
    }

    function monthLabel(iso) {
        var match = /^(\d{4})-(\d{2})/.exec(iso || "");
        return match ? match[1] + "." + match[2] : "";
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
        var detail = count ? count.toLocaleString("en-US") + " " + userWord(count) : "No active users";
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
        svg.setAttribute("aria-label", "Active users by country");
        mapDoc.features.forEach(function (feature) {
            var props = feature.properties || {};
            var code = props.iso_a2 && props.iso_a2 !== "-99" ? props.iso_a2 : "";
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
        strong.textContent = stats.total.toLocaleString("en-US");
        totalEl.appendChild(strong);
        totalEl.appendChild(document.createTextNode(" " + userWord(stats.total)));
        var start = monthLabel(stats.start);
        var end = monthLabel(stats.end);
        if (start && end) {
            var range = document.createElement("span");
            range.className = "visit-range";
            range.textContent = " · " + start + " – " + end;
            totalEl.appendChild(range);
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

    Promise.all([
        loadJson(HISTORY),
        loadJson(MAP).then(function (doc) {
            mapDoc = doc;
        })
    ]).then(function (parts) {
        render(clean(parts[0]));
    }).catch(function () {
        totalEl.textContent = "Visit count unavailable.";
    });
})();
