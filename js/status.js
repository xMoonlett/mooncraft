// Server status widget. Reads /status/status.json, written by
// status/mc_status_logger.py. Anything not inside an online session is
// offline, including time when the logger (or the whole PC) wasn't running.
(function () {
    var URL = '/status/status.json';
    var root = document.getElementById('mc-status');
    if (!root) return;
    var $ = function (sel) { return root.querySelector(sel); };
    var data = null;
    var skew = 0; // server clock minus visitor clock, in seconds

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    function dur(s) {
        s = Math.max(0, Math.round(s));
        var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
        if (d) return d + 'd ' + h + 'h';
        if (h) return h + 'h ' + m + 'm';
        if (m) return m + 'm';
        return 'under a minute';
    }

    function when(t) {
        return new Date(t * 1000).toLocaleString(undefined,
            { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    }

    function render() {
        if (!data) return;
        var now = Date.now() / 1000 + skew;
        var interval = data.interval || 60;
        var fresh = now - data.updated <= interval * 3 + 30;
        var sessions = data.sessions.map(function (s) { return [s[0], s[1]]; });
        var last = sessions[sessions.length - 1];
        var online = fresh && data.online && !!last;
        if (online) last[1] = now;

        root.dataset.state = online ? 'online' : 'offline';
        $('.mcs-state').textContent = online ? 'Online' : 'Offline';
        var since = online ? last[0] : (last ? last[1] : data.tracking_since);
        $('.mcs-for').textContent = 'for ' + dur(now - since) + ' (since ' + when(since) + ')';
        $('.mcs-note').textContent = fresh ? '' :
            'No check since ' + when(data.updated) + ', so this time counts as offline.';

        // Online seconds inside [from, now]
        function onlineIn(from) {
            return sessions.reduce(function (sum, s) {
                return sum + Math.max(0, Math.min(s[1], now) - Math.max(s[0], from));
            }, 0);
        }

        var body = $('tbody');
        body.textContent = '';
        [['Last 24 hours', 1], ['Last 7 days', 7], ['Last 30 days', 30]].forEach(function (p) {
            var from = Math.max(now - p[1] * 86400, data.tracking_since);
            var total = Math.max(1, now - from);
            var on = Math.min(total, onlineIn(from));
            var tr = el('tr');
            tr.appendChild(el('td', '', p[0]));
            tr.appendChild(el('td', 'pct', (on / total * 100).toFixed(1) + '%'));
            tr.appendChild(el('td', '', dur(on)));
            tr.appendChild(el('td', '', dur(total - on)));
            body.appendChild(tr);
        });

        // 24 hour bar
        var bar = $('.mcs-bar');
        var start = now - 86400;
        bar.textContent = '';
        function block(cls, a, b, label) {
            a = Math.max(a, start); b = Math.min(b, now);
            if (b <= a) return;
            var i = el('i', cls);
            i.style.left = (a - start) / 864 + '%';
            i.style.width = (b - a) / 864 + '%';
            i.title = label + ': ' + when(a) + ' to ' + when(b);
            bar.appendChild(i);
        }
        block('untracked', start, data.tracking_since, 'Not tracked yet');
        sessions.forEach(function (s) { block('on', s[0], s[1], 'Online'); });
        root.querySelector('.mcs-legend .untracked').parentNode.hidden = data.tracking_since <= start;

        // Recent history, newest first: sessions and the offline gaps between them
        var rows = [];
        var cursor = now;
        for (var k = sessions.length - 1; k >= 0 && rows.length < 8; k--) {
            var s = sessions[k];
            if (cursor - s[1] > 1) rows.push(['Offline', s[1], cursor]);
            rows.push(['Online', s[0], s[1]]);
            cursor = s[0];
        }
        if (rows.length < 8 && cursor - data.tracking_since > 1) rows.push(['Offline', data.tracking_since, cursor]);
        var list = $('ul');
        list.textContent = '';
        rows.slice(0, 8).forEach(function (r) {
            var li = el('li');
            li.appendChild(el('span', 'what ' + (r[0] === 'Online' ? 'on' : 'off'), r[0]));
            li.appendChild(el('span', 'when', when(r[1]) + ' \u2192 ' + (r[2] >= now ? 'now' : when(r[2]))));
            li.appendChild(el('span', 'len', dur(r[2] - r[1])));
            list.appendChild(li);
        });
        $('.mcs-details').hidden = false;
    }

    function load() {
        fetch(URL, { cache: 'no-store' }).then(function (res) {
            if (!res.ok) throw new Error(res.status);
            var date = Date.parse(res.headers.get('Date') || '');
            if (!isNaN(date)) skew = (date - Date.now()) / 1000;
            return res.json();
        }).then(function (json) {
            if (!Array.isArray(json.sessions)) throw new Error('bad data');
            data = json;
            render();
        }).catch(function () {
            if (data) return render(); // keep showing the last good data
            $('.mcs-state').textContent = 'Status unavailable';
            $('.mcs-for').textContent = '';
        });
    }

    load();
    setInterval(load, 60000);
})();
