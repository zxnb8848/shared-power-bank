/* ==========================================================================
   用户端 H5（index.html）逻辑
   路由：#/home  #/cabinet/{no}  #/orders  #/return  #/coupons  #/me
   ========================================================================== */
(function () {
    'use strict';

    const {
        icon, $, $$, esc, api, toast, openModal, confirmDialog, emptyState,
        getUser, setUser, getCabinetIndex, cabinetName,
        fmtDateTime, fmtTime, fmtDate, fmtMoney, fmtDistance, fmtDuration, fmtHMS,
        calcFee, toDate, timeAgo, orderBadge, couponBadge, FEE, CITY_CENTER,
        ORDER_STATUS, COUPON_STATUS
    } = PB;

    const state = {
        seq: 0,
        route: {name: 'home', params: [], query: {}},
        radius: 800,
        keyword: '',
        favs: loadFavs(),
        homeView: 'list',
        homeList: null,
        mapSel: null,
        detail: null,
        selectedSlot: null,
        selectedCoupon: null,
        activeOrder: null,
        orders: null,
        ordersFilter: 'ALL',
        returnOrder: null,
        returnTicket: null,
        returnCabs: null,
        selectedReturnCab: null,
        coupons: [],
        mine: [],
        tickTimer: null,
        busy: false
    };

    const TABS = [
        {key: 'home', hash: '#/home', label: '首页', icon: 'home'},
        {key: 'orders', hash: '#/orders', label: '订单', icon: 'orders'},
        {key: 'coupons', hash: '#/coupons', label: '优惠券', icon: 'ticket'},
        {key: 'me', hash: '#/me', label: '我的', icon: 'user'}
    ];

    /* ======================= 通用小工具 ======================= */
    function parseHash() {
        const raw = location.hash.replace(/^#\/?/, '');
        const parts = raw.split('?');
        const segs = parts[0].split('/').filter(Boolean);
        const query = {};
        new URLSearchParams(parts[1] || '').forEach((v, k) => { query[k] = v; });
        return {name: segs[0] || 'home', params: segs.slice(1), query};
    }

    function isActive(o) {
        return o && (o.status === 'RENTING' || o.status === 'WAIT_RETURN');
    }

    function distanceM(lng1, lat1, lng2, lat2) {
        const R = 6371000;
        const rad = d => d * Math.PI / 180;
        const dLat = rad(lat2 - lat1);
        const dLng = rad(lng2 - lng1);
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
        return 2 * R * Math.asin(Math.sqrt(a));
    }

    function shortDay(v) {
        const d = toDate(v);
        return d ? (d.getMonth() + 1) + '.' + d.getDate() : '—';
    }

    function couponAmt(c) {
        const n = Number(c && c.discountAmount || 0);
        return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
    }

    function skeletonCards(n, h) {
        let out = '';
        for (let i = 0; i < n; i++) {
            out += '<div class="skeleton" style="height:' + (h || 118) + 'px;margin-bottom:10px;border-radius:6px"></div>';
        }
        return out;
    }

    /* ---------- 常用柜机（收藏，保存在浏览器本地） ---------- */
    const FAV_KEY = 'pb.favs';

    function loadFavs() {
        try {
            const arr = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
            return Array.isArray(arr) ? arr.filter(x => typeof x === 'string') : [];
        } catch (e) {
            return [];
        }
    }

    function isFav(cabinetNo) {
        return state.favs.indexOf(cabinetNo) >= 0;
    }

    function toggleFav(cabinetNo) {
        const i = state.favs.indexOf(cabinetNo);
        if (i >= 0) {
            state.favs.splice(i, 1);
            toast('已取消收藏', 'ok');
        } else {
            state.favs.push(cabinetNo);
            toast('已收藏，会排在列表前面', 'ok');
        }
        try {
            localStorage.setItem(FAV_KEY, JSON.stringify(state.favs));
        } catch (e) {
            /* 本地存储不可用时只影响本次会话 */
        }
        renderHomeBody();
    }

    function connError(e) {
        return '<div class="conn-error"><b>加载失败</b><p>' + esc(e && e.message ? e.message : '未知错误')
            + '</p><button class="btn btn-primary btn-sm" id="retryBtn" type="button">重新加载</button></div>';
    }

    /* ======================= 顶栏 / 底栏 ======================= */
    function homeTopbar() {
        const uid = getUser();
        return '<div class="brand"><div class="brand-mark">' + icon('bolt', 20) + '</div>'
            + '<div class="brand-text"><b>满电</b><span>共享充电宝 · 随借随还</span></div></div>'
            + '<button class="user-chip" id="userChip" type="button"><span class="ava">' + esc(uid.slice(-2))
            + '</span>ID ' + esc(uid) + icon('swap', 13) + '</button>';
    }

    function subTopbar(title, sub, right) {
        return '<button class="icon-btn" id="backBtn" type="button" aria-label="返回">' + icon('back', 18) + '</button>'
            + '<div class="sub-title">' + esc(title) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>'
            + '<div style="display:flex;justify-content:flex-end">' + (right || '') + '</div>';
    }

    function setTab(activeKey) {
        const app = $('#app');
        app.classList.remove('no-tab');
        const tabbar = $('#tabbar');
        tabbar.style.display = '';
        tabbar.innerHTML = TABS.map(t =>
            '<a class="tab ' + (t.key === activeKey ? 'on' : '') + '" href="' + t.hash + '">'
            + '<span class="tab-ico">' + icon(t.icon, 21) + '</span>' + t.label
            + (t.key === 'orders' && state.activeOrder ? '<i class="tab-dot"></i>' : '')
            + '</a>').join('');
    }

    function hideTab() {
        $('#app').classList.add('no-tab');
        $('#tabbar').style.display = 'none';
    }

    /* ======================= 计时器（进行中订单实时刷新） ======================= */
    function stopTick() {
        if (state.tickTimer) {
            clearInterval(state.tickTimer);
            state.tickTimer = null;
        }
    }

    function updateLive() {
        const now = new Date();
        $$('.js-elapsed').forEach(el => {
            const s = toDate(el.dataset.start);
            if (s) el.textContent = fmtHMS(now - s);
        });
        $$('.js-fee').forEach(el => {
            const s = toDate(el.dataset.start);
            if (s) el.textContent = fmtMoney(calcFee(s, now));
        });
    }

    function startTick() {
        stopTick();
        updateLive();
        state.tickTimer = setInterval(updateLive, 1000);
    }

    /* ======================= 用户切换 ======================= */
    function openUserSheet() {
        const uid = getUser();
        const presets = ['2001', '3001', '4001', '5001'];
        const m = openModal({
            title: '切换用户身份',
            sheet: true,
            html: '<p class="sheet-note" style="margin-top:0">本项目未接入登录，用户身份用本地保存的 userId 区分。切换后，订单、优惠券都会按新用户重新加载。</p>'
                + '<div class="field" style="margin-top:12px"><label>用户 ID（仅数字）</label>'
                + '<input class="input num" id="uidInput" inputmode="numeric" autocomplete="off" value="' + esc(uid) + '" placeholder="例如 2001"></div>'
                + '<div class="uid-presets">' + presets.map(id => '<button class="chip' + (id === uid ? ' on' : '') + '" type="button" data-uid="' + id + '">' + id + '</button>').join('') + '</div>'
                + '<div class="modal-actions"><button class="btn btn-outline" type="button" data-act="cancel">取消</button>'
                + '<button class="btn btn-primary" type="button" data-act="ok">切换用户</button></div>',
            onMount(modal, close) {
                const input = $('#uidInput', modal);
                $$('[data-uid]', modal).forEach(b => b.addEventListener('click', () => {
                    input.value = b.dataset.uid;
                    $$('[data-uid]', modal).forEach(x => x.classList.toggle('on', x === b));
                }));
                const apply = () => {
                    const val = input.value.replace(/\D/g, '');
                    if (!val) {
                        toast('请输入数字用户 ID', 'warn');
                        return;
                    }
                    setUser(val);
                    state.activeOrder = null;
                    state.orders = null;
                    state.mine = [];
                    close();
                    toast('已切换为用户 ' + val, 'ok');
                    render();
                };
                $('[data-act="ok"]', modal).addEventListener('click', apply);
                $('[data-act="cancel"]', modal).addEventListener('click', close);
                input.addEventListener('keydown', e => {
                    if (e.key === 'Enter') apply();
                });
            }
        });
        return m;
    }

    /* ======================= 首页 ======================= */
    async function renderHome(seq) {
        setTab('home');
        $('#topbar').innerHTML = homeTopbar();
        $('#view').innerHTML =
            '<section class="hero">'
            + '<div class="hero-eyebrow"><i></i>' + esc(CITY_CENTER.name) + ' · 免押金</div>'
            + '<h1>随借随还<br><em>满电出发</em></h1>'
            + '<p class="hero-sub">2 元 / 30 分钟 · 时长券立减 · 封顶 20 元</p>'
            + '<div class="hero-visual"><div class="battery"><i></i><i></i><i></i><i></i></div><div class="bolt-float">' + icon('bolt', 18) + '</div></div>'
            + '<div class="hero-stats">'
            + '<div class="hstat"><b id="hsCab">—</b><span>可借柜机</span></div>'
            + '<div class="hstat"><b id="hsBao">—</b><span>可借充电宝</span></div>'
            + '<div class="hstat"><b id="hsEmpty">—</b><span>可还空槽</span></div>'
            + '</div></section>'
            + '<div id="homeActive"></div>'
            + '<div class="loc-row"><div class="loc">' + icon('pin', 15) + ' ' + esc(CITY_CENTER.name) + '<small>· 国贸地铁站附近</small></div>'
            + '<span class="updated" id="homeUpdated"></span></div>'
            + '<div class="search-row"><input class="search-input" id="homeSearch" type="search" autocomplete="off" '
            + 'placeholder="搜索柜机名称或编号，例如 银泰 / C003" value="' + esc(state.keyword) + '"></div>'
            + '<div class="chips" id="radiusChips">'
            + [300, 500, 800, 1500].map(r => '<button class="chip' + (state.radius === r ? ' on' : '') + '" type="button" data-radius="' + r + '">' + (r < 1000 ? r + ' m 内' : (r / 1000) + ' km 内') + '</button>').join('')
            + '</div>'
            + '<div class="home-tools">'
            + '<div class="seg" id="homeSeg">'
            + '<button type="button" data-view="list" class="' + (state.homeView === 'list' ? 'on' : '') + '">' + icon('list', 13) + '列表</button>'
            + '<button type="button" data-view="map" class="' + (state.homeView === 'map' ? 'on' : '') + '">' + icon('map', 13) + '地图</button>'
            + '</div>'
            + '<button class="link-btn" id="homeRefresh" type="button">' + icon('refresh', 13) + '刷新</button>'
            + '</div>'
            + '<div id="homeBody">' + skeletonCards(3) + '</div>';

        $('#radiusChips').addEventListener('click', e => {
            const chip = e.target.closest('[data-radius]');
            if (!chip) return;
            state.radius = Number(chip.dataset.radius);
            $$('#radiusChips .chip').forEach(c => c.classList.toggle('on', c === chip));
            refreshHome(seq, true);
        });
        $('#homeSeg').addEventListener('click', e => {
            const btn = e.target.closest('[data-view]');
            if (!btn) return;
            state.homeView = btn.dataset.view;
            $$('#homeSeg button').forEach(b => b.classList.toggle('on', b === btn));
            renderHomeBody();
        });
        $('#homeRefresh').addEventListener('click', () => refreshHome(seq, false));
        $('#homeSearch').addEventListener('input', PB.debounce(function () {
            state.keyword = this.value.trim();
            renderHomeBody();
        }, 150));

        await refreshHome(seq, true);
    }

    async function refreshHome(seq, showSkeleton) {
        const body = $('#homeBody');
        if (!body) return;
        if (showSkeleton) body.innerHTML = skeletonCards(3);
        try {
            const list = await loadHomeList();
            if (seq !== state.seq) return;
            state.homeList = list;
            const cabCount = list.filter(c => c.occupied > 0).length;
            const baoCount = list.reduce((s, c) => s + c.occupied, 0);
            const emptyCount = list.reduce((s, c) => s + c.empty, 0);
            $('#hsCab').textContent = cabCount;
            $('#hsBao').textContent = baoCount;
            $('#hsEmpty').textContent = emptyCount;
            $('#homeUpdated').textContent = '更新于 ' + fmtTime(new Date());
            renderHomeBody();
            refreshActiveOrder(seq);
        } catch (e) {
            if (seq !== state.seq) return;
            body.innerHTML = connError(e);
            const retry = $('#retryBtn');
            if (retry) retry.onclick = () => render();
        }
    }

    async function loadHomeList() {
        const nearby = await api.get('/api/cabinet/nearby?lng=' + CITY_CENTER.lng + '&lat=' + CITY_CENTER.lat
            + '&radius=' + state.radius + '&includeFull=true');
        const arr = nearby || [];
        const details = await Promise.all(arr.map(c => api.get('/api/cabinet/' + encodeURIComponent(c.cabinetNo)).catch(() => null)));
        const dmap = {};
        details.forEach(d => { if (d) dmap[d.cabinetNo] = d; });
        return arr.map(c => {
            const d = dmap[c.cabinetNo];
            const slots = d ? d.slots : null;
            const occupied = slots ? slots.filter(s => !s.empty).length : null;
            return Object.assign({}, c, {
                slots,
                occupied,
                slotTotal: d ? d.slotTotal : (slots ? slots.length : 12),
                empty: d ? d.emptySlots : c.emptySlots,
                lastHeartbeat: d ? d.lastHeartbeat : null
            });
        });
    }

    async function refreshActiveOrder(seq) {
        const uid = getUser();
        try {
            const orders = await api.get('/api/rent/orders?userId=' + uid);
            if (seq !== state.seq) return;
            const active = (orders || []).find(isActive) || null;
            const changed = String((active && active.orderNo) || '') !== String((state.activeOrder && state.activeOrder.orderNo) || '');
            state.activeOrder = active;
            const box = $('#homeActive');
            if (box) {
                if (active) {
                    box.innerHTML = '<a class="notice ok" href="#/return" style="text-decoration:none">' + icon('bolt', 16)
                        + '<span style="flex:1">有进行中的订单（' + (active.status === 'RENTING' ? '租借中' : '待归还确认') + '）· 充电宝 ' + esc(active.baoId) + '</span>'
                        + '<b>去归还 →</b></a>';
                } else {
                    box.innerHTML = '';
                }
            }
            if (changed) setTab('home');
        } catch (e) {
            /* 首页的进行中订单提示为增强信息，失败时静默 */
        }
    }

    function renderHomeBody() {
        const body = $('#homeBody');
        if (!body) return;
        const all = state.homeList || [];
        if (!all.length) {
            body.innerHTML = emptyState('pin', '该范围内暂无柜机',
                '把搜索半径调大一些试试，或者点右上角刷新', '<button class="btn btn-ghost btn-sm" id="emptyWiden" type="button">扩大到 1.5 km</button>');
            const w = $('#emptyWiden');
            if (w) w.onclick = () => {
                state.radius = 1500;
                $$('#radiusChips .chip').forEach(c => c.classList.toggle('on', Number(c.dataset.radius) === 1500));
                refreshHome(state.seq, true);
            };
            return;
        }
        // 关键字过滤：名称或编号包含即可；收藏的柜机排在前面，其余保持按距离排序
        const kw = state.keyword.toLowerCase();
        const list = all.filter(c => !kw
            || String(c.name || '').toLowerCase().indexOf(kw) >= 0
            || String(c.cabinetNo || '').toLowerCase().indexOf(kw) >= 0)
            .slice()
            .sort((a, b) => (isFav(b.cabinetNo) ? 1 : 0) - (isFav(a.cabinetNo) ? 1 : 0));
        if (!list.length) {
            body.innerHTML = emptyState('search', '没有找到匹配的柜机',
                '当前范围共 ' + all.length + ' 台柜机，换个名称或编号试试，例如 C003',
                '<button class="btn btn-outline btn-sm" id="clearKeyword" type="button">清空搜索</button>');
            const c = $('#clearKeyword');
            if (c) c.onclick = () => {
                state.keyword = '';
                const input = $('#homeSearch');
                if (input) input.value = '';
                renderHomeBody();
            };
            return;
        }
        if (state.homeView === 'map') {
            body.innerHTML = renderMap(list);
            bindMap(list);
        } else {
            body.innerHTML = '<div class="cab-list">' + list.map(renderCabCard).join('') + '</div>';
            $$('#homeBody [data-fav]').forEach(el => el.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                toggleFav(el.dataset.fav);
            }));
        }
    }

    function cabTone(c) {
        if (c.occupied <= 0) return 'full';
        if (c.occupied <= 4) return 'low';
        return 'ok';
    }

    function renderCabCard(c) {
        const occupied = c.occupied == null ? Math.max(0, c.slotTotal - c.empty) : c.occupied;
        let bars = '';
        if (c.slots && c.slots.length) {
            bars = c.slots.map(s => '<i class="' + (s.empty ? '' : 'has') + '"></i>').join('');
        } else {
            for (let i = 0; i < c.slotTotal; i++) bars += '<i class="' + (i < occupied ? 'has' : '') + '"></i>';
        }
        const tags = (occupied > 0
            ? '<span class="tag ok">可借 ' + occupied + ' 个</span>'
            : '<span class="tag off">暂无余宝</span>')
            + (c.empty > 0
                ? '<span class="tag">可还 ' + c.empty + ' 槽</span>'
                : '<span class="tag warn">已满 · 暂不可还</span>');
        const go = occupied > 0
            ? '<span class="cab-go">去借宝 ' + icon('right', 13) + '</span>'
            : '<span class="cab-go disabled">查看柜机 ' + icon('right', 13) + '</span>';
        const fav = isFav(c.cabinetNo);
        return '<a class="cab-card" href="#/cabinet/' + encodeURIComponent(c.cabinetNo) + '">'
            + '<div class="cab-main">'
            + '<div class="cab-ico">' + icon('cabinet', 22) + '</div>'
            + '<div class="cab-info"><div class="cab-name">' + esc(c.name) + '<span class="cab-no">' + esc(c.cabinetNo) + '</span></div>'
            + '<div class="cab-sub">距你 ' + fmtDistance(c.distance) + ' · 共 ' + c.slotTotal + ' 个槽位</div></div>'
            + '<div class="cab-dist"><b class="num">' + esc(fmtDistance(c.distance).replace(/ (m|km)$/, '')) + '</b><span>' + (fmtDistance(c.distance).endsWith('km') ? 'km' : 'm') + '</span></div>'
            + '</div>'
            + '<div class="mini-slots" title="槽位占用示意">' + bars + '</div>'
            + '<div class="cab-foot"><div class="cab-tags">' + tags + '</div>'
            + '<div class="cab-ops"><span class="cab-fav' + (fav ? ' on' : '') + '" data-fav="' + esc(c.cabinetNo) + '" role="button">'
            + (fav ? '★ 已收藏' : '☆ 收藏') + '</span>' + go + '</div></div>'
            + '</a>';
    }

    function renderMap(list) {
        let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
        list.forEach(c => {
            minLng = Math.min(minLng, Number(c.lng));
            maxLng = Math.max(maxLng, Number(c.lng));
            minLat = Math.min(minLat, Number(c.lat));
            maxLat = Math.max(maxLat, Number(c.lat));
        });
        const spanLng = (maxLng - minLng) || 0.004;
        const spanLat = (maxLat - minLat) || 0.004;
        const pos = (lng, lat) => ({
            x: 12 + 76 * ((Number(lng) - minLng) / spanLng),
            y: 14 + 58 * (1 - (Number(lat) - minLat) / spanLat)
        });
        if (!state.mapSel || !list.some(c => c.cabinetNo === state.mapSel)) {
            state.mapSel = list[0].cabinetNo;
        }
        const me = pos(CITY_CENTER.lng, CITY_CENTER.lat);
        const pins = list.map(c => {
            const p = pos(c.lng, c.lat);
            const occupied = c.occupied == null ? Math.max(0, c.slotTotal - c.empty) : c.occupied;
            return '<button class="map-pin ' + cabTone(c) + (c.cabinetNo === state.mapSel ? ' on' : '') + '" type="button" '
                + 'data-pin="' + esc(c.cabinetNo) + '" style="left:' + p.x + '%;top:' + p.y + '%">'
                + '<span class="pin-body">' + icon('bolt', 12) + '<span class="num">' + occupied + '</span></span>'
                + '<span class="pin-label">' + esc(c.name) + '</span></button>';
        }).join('');
        const sel = list.find(c => c.cabinetNo === state.mapSel) || list[0];
        const selOcc = sel.occupied == null ? Math.max(0, sel.slotTotal - sel.empty) : sel.occupied;
        return '<div class="map-card">'
            + '<div class="map-grid"></div><div class="map-road r1"></div><div class="map-road r2"></div><div class="map-road r3"></div>'
            + '<div class="map-me" style="left:' + me.x + '%;top:' + me.y + '%" title="我的位置"></div>'
            + pins
            + '<div class="map-tip"><div><b>' + esc(sel.name) + '</b><span>' + esc(sel.cabinetNo) + ' · 距你 ' + fmtDistance(sel.distance) + ' · 可借 ' + selOcc + ' · 可还 ' + sel.empty + '</span></div>'
            + '<a class="btn btn-dark btn-sm" href="#/cabinet/' + encodeURIComponent(sel.cabinetNo) + '">查看 ' + icon('right', 13) + '</a></div>'
            + '</div>'
            + '<p class="sheet-note" style="margin:8px 2px 0">示意图按柜机经纬度相对位置绘制，圆点内数字为该柜机当前可借充电宝数量。</p>';
    }

    function bindMap(list) {
        $$('#homeBody .map-pin').forEach(pin => {
            pin.addEventListener('click', () => {
                state.mapSel = pin.dataset.pin;
                renderHomeBody();
            });
        });
    }

    /* ======================= 柜机详情 / 借宝 ======================= */
    async function renderCabinet(seq, cabinetNo) {
        hideTab();
        $('#topbar').innerHTML = subTopbar('柜机详情', '选择槽位 · 弹出充电宝');
        $('#view').innerHTML = '<div class="skeleton" style="height:164px;border-radius:22px"></div>'
            + '<div class="skeleton" style="height:250px;margin-top:12px"></div>';
        state.detail = null;
        state.selectedSlot = null;
        state.selectedCoupon = null;
        state.busy = false;

        const uid = getUser();
        const [detail, mine, orders, index, coupons] = await Promise.all([
            api.get('/api/cabinet/' + encodeURIComponent(cabinetNo)),
            api.get('/api/coupon/mine?userId=' + uid).catch(() => []),
            api.get('/api/rent/orders?userId=' + uid).catch(() => []),
            getCabinetIndex().catch(() => null),
            api.get('/api/coupon/list').catch(() => [])
        ]);
        if (seq !== state.seq) return;
        state.detail = detail;
        state.mine = mine || [];
        state.coupons = coupons || [];
        const active = (orders || []).find(isActive) || null;
        state.activeOrder = active;
        renderCabinetView(detail, state.mine, active);
    }

    function renderCabinetView(detail, mine, active) {
        const occupiedSlots = detail.slots.filter(s => !s.empty);
        const occupied = occupiedSlots.length;
        const empty = detail.emptySlots;
        const dist = distanceM(CITY_CENTER.lng, CITY_CENTER.lat, Number(detail.lng), Number(detail.lat));
        const hb = toDate(detail.lastHeartbeat);
        const online = hb && (Date.now() - hb.getTime() < 10 * 60 * 1000);

        const coupons = mine.filter(r => r.status === 'UNUSED' && (!r.expireAt || toDate(r.expireAt) > new Date()));

        let slotsHtml = detail.slots.map(s => {
            if (s.empty) {
                return '<div class="slot empty" aria-disabled="true"><span class="slot-bat">' + icon('battery', 18) + '</span>'
                    + '<span class="slot-no">' + s.slotNo + ' 号槽</span><span class="slot-bao">空槽</span></div>';
            }
            return '<button class="slot occupied" type="button" data-slot="' + s.slotNo + '">'
                + '<span class="slot-bat">' + icon('battery', 18) + '</span>'
                + '<span class="slot-no">' + s.slotNo + ' 号槽</span><span class="slot-bao">' + esc(s.baoId) + '</span></button>';
        }).join('');

        let couponHtml;
        if (coupons.length) {
            couponHtml = '<button class="cp-opt on" type="button" data-coupon="">'
                + '<span class="radio"></span><span class="cp-main"><span class="cp-title">不使用优惠券</span>'
                + '<span class="cp-sub">按标准计费，结单时直接支付</span></span><span class="cp-amt" style="color:var(--muted)">¥0</span></button>'
                + coupons.map(r => {
                    const c = state.coupons.find(x => String(x.id) === String(r.couponId));
                    const amt = c ? couponAmt(c) : '2';
                    return '<button class="cp-opt" type="button" data-coupon="' + r.id + '">'
                        + '<span class="radio"></span><span class="cp-main"><span class="cp-title">' + esc(c ? c.name : '时长券') + '</span>'
                        + '<span class="cp-sub">记录 #' + r.id + ' · 有效期至 ' + esc(fmtDateTime(r.expireAt)) + '</span></span>'
                        + '<span class="cp-amt">-¥' + esc(amt) + '</span></button>';
                }).join('');
        } else {
            couponHtml = '<div class="cp-empty"><span>暂无可用时长券，领一张可抵扣 2 元</span><a href="#/coupons">去领券 →</a></div>';
        }

        const view = $('#view');
        view.innerHTML =
            '<div class="detail-hero">'
            + '<div class="dh-top"><div><h2>' + esc(detail.name) + '</h2>'
            + '<div class="dh-sub">' + esc(detail.cabinetNo) + ' · 距你 ' + fmtDistance(dist) + ' · 坐标 ' + Number(detail.lng).toFixed(4) + ', ' + Number(detail.lat).toFixed(4) + '</div></div>'
            + '<span class="dh-online ' + (online ? '' : 'off') + '"><i class="dot ' + (online ? 'dot-pulse' : '') + '"></i>' + (online ? '在线' : '心跳 ' + timeAgo(detail.lastHeartbeat)) + '</span></div>'
            + '<div class="dh-stats">'
            + '<div class="dh-stat"><b class="num">' + occupied + '</b><span>可借充电宝</span></div>'
            + '<div class="dh-stat"><b class="num">' + empty + '</b><span>可还空槽</span></div>'
            + '<div class="dh-stat"><b class="num">' + detail.slotTotal + '</b><span>槽位总数</span></div>'
            + '</div></div>'
            + (active
                ? '<div class="notice">' + icon('alert', 16) + '<span style="flex:1">你有进行中的订单，归还后才能再次借出</span><a href="#/return">去归还 →</a></div>'
                : '')
            + '<div class="card slot-card"><div class="slot-head"><h3>选择槽位</h3>'
            + '<div class="slot-legend"><span><i></i>有宝可借</span><span><i class="void"></i>空槽</span></div></div>'
            + (occupied > 0 ? '<div class="slot-grid">' + slotsHtml + '</div>' : emptyState('battery', '这个柜机暂时没有可借的充电宝', '换一台柜机试试，或者过一会儿再来'))
            + '</div>'
            + '<div class="card pick-card"><h3>使用优惠券 <small>一单限用一张</small></h3>' + couponHtml + '</div>'
            + '<div class="rule-card"><h4>' + icon('info', 15) + ' 计费规则</h4>'
            + '<p>前 30 分钟 2.00 元；超出后每 30 分钟加收 1.50 元（不足 30 分钟按 30 分钟计）；单笔封顶 20.00 元。时长券在结单时自动抵扣，借出时锁定、归还后退回未使用的券。</p></div>'
            + '<div style="height:8px"></div>'
            + '<div class="action-bar" id="borrowBar">'
            + '<div class="ab-info" id="abInfo"></div>'
            + '<button class="btn btn-primary" id="btnBorrow" type="button" disabled>确认借出</button>'
            + '</div>';

        view.onclick = onCabinetClick;
        updateCabinetSelection();
    }

    function onCabinetClick(e) {
        const slotEl = e.target.closest('.slot.occupied');
        if (slotEl) {
            if (state.activeOrder) {
                toast('有进行中的订单，请先归还', 'warn');
                return;
            }
            state.selectedSlot = Number(slotEl.dataset.slot);
            updateCabinetSelection();
            return;
        }
        const cpEl = e.target.closest('.cp-opt');
        if (cpEl) {
            state.selectedCoupon = cpEl.dataset.coupon ? Number(cpEl.dataset.coupon) : null;
            updateCabinetSelection();
            return;
        }
        if (e.target.closest('#btnBorrow')) doBorrow();
    }

    function updateCabinetSelection() {
        const detail = state.detail;
        if (!detail) return;
        $$('.slot.occupied').forEach(el => el.classList.toggle('on', Number(el.dataset.slot) === state.selectedSlot));
        const cur = state.selectedCoupon == null ? '' : String(state.selectedCoupon);
        $$('.cp-opt').forEach(el => el.classList.toggle('on', el.dataset.coupon === cur));
        const info = $('#abInfo');
        const btn = $('#btnBorrow');
        if (!info || !btn) return;
        const slot = detail.slots.find(s => s.slotNo === state.selectedSlot);
        if (slot) {
            info.innerHTML = '<b>预计 ¥' + fmtMoney(FEE.baseAmount) + ' 起</b><span>已选 ' + slot.slotNo + ' 号槽 · 充电宝 ' + esc(slot.baoId)
                + (state.selectedCoupon != null ? ' · 已选时长券' : '') + '</span>';
        } else {
            info.innerHTML = '<b>¥' + fmtMoney(FEE.baseAmount) + ' 起</b><span>' + (state.activeOrder ? '有进行中的订单，暂不可借' : '请选择一个有充电宝的槽位') + '</span>';
        }
        btn.disabled = !slot || !!state.activeOrder || state.busy;
        btn.innerHTML = state.busy ? '<span class="spinner"></span> 弹出中' : '确认借出';
    }

    async function doBorrow() {
        if (state.busy || state.selectedSlot == null || !state.detail) return;
        const detail = state.detail;
        const slot = detail.slots.find(s => s.slotNo === state.selectedSlot);
        if (!slot) return;
        state.busy = true;
        updateCabinetSelection();
        try {
            const order = await api.post('/api/rent/borrow', {
                userId: Number(getUser()),
                cabinetNo: detail.cabinetNo,
                slotNo: state.selectedSlot,
                couponRecordId: state.selectedCoupon
            });
            state.busy = false;
            updateCabinetSelection();
            openBorrowSuccess(order, detail, slot);
        } catch (e) {
            state.busy = false;
            updateCabinetSelection();
            toast(e.message || '借出失败', 'err');
            if (/槽位|状态已变更|未完成|不可用|没有可借/.test(e.message || '')) {
                setTimeout(() => render(), 700);
            }
        }
    }

    function openBorrowSuccess(order, detail, slot) {
        openModal({
            title: '订单已创建',
            sheet: true,
            html: '<div class="success-sheet"><div class="ss-ico">' + icon('check', 30) + '</div>'
                + '<h3>借出成功</h3><p class="ss-sub">充电宝已从 ' + slot.slotNo + ' 号槽弹出，请取走</p>'
                + '<div class="ss-info">'
                + '<div class="kv"><span>订单号</span><b class="mono" style="font-size:12px">' + esc(order.orderNo) + '</b></div>'
                + '<div class="kv"><span>充电宝</span><b class="mono">' + esc(order.baoId) + '</b></div>'
                + '<div class="kv"><span>借出柜机</span><b>' + esc(detail.name) + ' · ' + slot.slotNo + ' 号槽</b></div>'
                + '<div class="kv"><span>开始时间</span><b>' + esc(fmtDateTime(order.startTime)) + '</b></div>'
                + '<div class="kv"><span>计费</span><b>2 元 / 30 分钟，封顶 20 元</b></div>'
                + '</div>'
                + '<div class="modal-actions"><a class="btn btn-primary btn-lg" href="#/orders" data-close="1">查看订单</a>'
                + '<button class="btn btn-outline" type="button" data-close="1">继续看看</button></div></div>',
            onMount(modal, close) {
                $$('[data-close]', modal).forEach(el => el.addEventListener('click', () => close()));
            },
            onClose() {
                setTimeout(() => {
                    if (parseHash().name === 'cabinet') render();
                }, 0);
            }
        });
    }

    /* ======================= 订单 ======================= */
    async function renderOrders(seq) {
        setTab('orders');
        $('#topbar').innerHTML = homeTopbar();
        const filters = [['ALL', '全部'], ['ACTIVE', '进行中'], ['FINISHED', '已完成'], ['CLOSED', '已关闭']];
        $('#view').innerHTML =
            '<div class="seg-row"><div class="seg" id="orderSeg">'
            + filters.map(f => '<button type="button" data-filter="' + f[0] + '" class="' + (state.ordersFilter === f[0] ? 'on' : '') + '">' + f[1] + '</button>').join('')
            + '</div></div><div id="orderList">' + skeletonCards(3, 150) + '</div>';
        $('#orderSeg').addEventListener('click', e => {
            const btn = e.target.closest('[data-filter]');
            if (!btn) return;
            state.ordersFilter = btn.dataset.filter;
            $$('#orderSeg button').forEach(b => b.classList.toggle('on', b === btn));
            renderOrderList();
        });

        const uid = getUser();
        const [orders] = await Promise.all([
            api.get('/api/rent/orders?userId=' + uid),
            getCabinetIndex().catch(() => null)
        ]);
        if (seq !== state.seq) return;
        state.orders = orders || [];
        state.activeOrder = state.orders.find(isActive) || null;
        setTab('orders');
        renderOrderList();
        startTick();
    }

    function filteredOrders() {
        const list = state.orders || [];
        switch (state.ordersFilter) {
            case 'ACTIVE': return list.filter(isActive);
            case 'FINISHED': return list.filter(o => o.status === 'FINISHED');
            case 'CLOSED': return list.filter(o => o.status === 'CLOSED');
            default: return list;
        }
    }

    function renderOrderList() {
        const box = $('#orderList');
        if (!box) return;
        const list = filteredOrders();
        if (!list.length) {
            let desc = '借出充电宝后，订单会出现在这里';
            let action = '<a class="btn btn-primary btn-sm" href="#/home">去借宝</a>';
            if (state.ordersFilter === 'ACTIVE') { desc = '当前没有租借中或待归还确认的订单'; action = ''; }
            else if (state.ordersFilter === 'FINISHED') { desc = '归还并结单后的订单会出现在这里'; action = ''; }
            else if (state.ordersFilter === 'CLOSED') { desc = '超时未还或对账关闭的订单会出现在这里'; action = ''; }
            if ((state.orders || []).length > 0) action = '';
            box.innerHTML = emptyState('orders', '暂无订单', desc, action);
            return;
        }
        box.innerHTML = list.map(orderCard).join('');
        $$('[data-detail]', box).forEach(btn => btn.addEventListener('click', () => openOrderDetail(btn.dataset.detail)));
    }

    function orderCard(o) {
        const active = isActive(o);
        const outName = cabinetName(o.outCabinetNo);
        const inName = o.inCabinetNo ? cabinetName(o.inCabinetNo) : null;
        let inNode;
        if (o.status === 'RENTING') {
            inNode = '<div class="route-node to"><div class="rn-label"><i></i>归还柜机</div><b>待归还</b><span>尚未选择归还柜机</span></div>';
        } else if (o.status === 'WAIT_RETURN') {
            inNode = '<div class="route-node to"><div class="rn-label"><i></i>归还柜机</div><b>' + esc(inName || o.inCabinetNo) + '</b><span>已分配 ' + esc(o.inSlotNo) + ' 号槽 · 等待入柜确认</span></div>';
        } else if (o.inCabinetNo) {
            inNode = '<div class="route-node to"><div class="rn-label"><i></i>归还柜机</div><b>' + esc(inName || o.inCabinetNo) + '</b><span>' + esc(o.inSlotNo) + ' 号槽</span></div>';
        } else {
            inNode = '<div class="route-node to"><div class="rn-label"><i></i>归还柜机</div><b>未入柜</b><span>' + (o.status === 'CLOSED' ? '订单已关闭' : '—') + '</span></div>';
        }

        const amount = active
            ? '<div class="om-amount"><small>预估</small>¥<span class="js-fee num" data-start="' + esc(o.startTime) + '">' + fmtMoney(calcFee(o.startTime, new Date())) + '</span></div>'
            : '<div class="om-amount"><small>¥</small><span class="num">' + fmtMoney(o.amount) + '</span></div>';

        let actions = '';
        if (o.status === 'RENTING') {
            actions = '<div class="order-actions"><a class="btn btn-primary btn-sm" href="#/return">去归还</a>'
                + '<button class="btn btn-outline btn-sm" type="button" data-detail="' + esc(o.orderNo) + '">订单详情</button></div>';
        } else if (o.status === 'WAIT_RETURN') {
            actions = '<div class="order-actions"><a class="btn btn-primary btn-sm" href="#/return">继续归还确认</a>'
                + '<button class="btn btn-outline btn-sm" type="button" data-detail="' + esc(o.orderNo) + '">订单详情</button></div>';
        } else {
            actions = '<div class="order-actions"><button class="btn btn-outline btn-sm" type="button" data-detail="' + esc(o.orderNo) + '">查看详情</button></div>';
        }

        return '<div class="order-card' + (active ? ' active' : '') + '">'
            + '<div class="order-top"><span class="order-no">' + esc(o.orderNo) + '</span>' + orderBadge(o.status) + '</div>'
            + '<div class="order-route">'
            + '<div class="route-node"><div class="rn-label"><i></i>借出柜机</div><b>' + esc(outName) + '</b><span>' + esc(o.outCabinetNo) + ' · ' + esc(o.outSlotNo) + ' 号槽</span></div>'
            + '<span class="route-arrow">' + icon('arrow', 18) + '</span>'
            + inNode
            + '</div>'
            + (active
                ? '<div class="order-live"><span class="dot dot-pulse"></span><span>' + (o.status === 'RENTING' ? '租借中' : '待归还确认') + '</span>'
                + '<span class="live-clock js-elapsed" data-start="' + esc(o.startTime) + '">00:00:00</span>'
                + '<span class="live-fee">预估 ¥<span class="js-fee" data-start="' + esc(o.startTime) + '">' + fmtMoney(calcFee(o.startTime, new Date())) + '</span></span></div>'
                : '')
            + '<div class="order-meta"><span>' + esc(fmtDateTime(o.startTime)) + ' 借出 · 充电宝 ' + esc(o.baoId)
            + (o.couponRecordId ? ' · <span class="tag ok" style="height:18px">券#' + esc(o.couponRecordId) + '</span>' : '') + '</span>' + amount + '</div>'
            + actions
            + '</div>';
    }

    function timelineHtml(o) {
        const steps = [];
        steps.push({t: fmtDateTime(o.startTime), title: '借出成功', desc: '从 ' + cabinetName(o.outCabinetNo) + ' ' + o.outSlotNo + ' 号槽取出充电宝 ' + o.baoId, cls: 'done'});
        if (o.status === 'WAIT_RETURN') {
            steps.push({t: fmtDateTime(o.lastHeartbeat), title: '已申请归还', desc: '已分配 ' + cabinetName(o.inCabinetNo) + ' ' + o.inSlotNo + ' 号槽，等待柜机确认入柜', cls: 'on'});
        }
        if (o.status === 'FINISHED') {
            steps.push({t: fmtDateTime(o.endTime), title: '归还入柜', desc: '已放入 ' + cabinetName(o.inCabinetNo) + ' ' + o.inSlotNo + ' 号槽', cls: 'done'});
            steps.push({t: fmtDateTime(o.endTime), title: '结单完成', desc: '实付 ¥' + fmtMoney(o.amount) + ' · ' + (PB.CLOSE_TYPE[o.closeType] || o.closeType || '用户归还'), cls: 'done'});
        }
        if (o.status === 'CLOSED') {
            steps.push({t: fmtDateTime(o.endTime), title: '订单关闭', desc: (PB.CLOSE_TYPE[o.closeType] || o.closeType || '系统关闭') + ' · 充电宝转为待核对' + (o.couponRecordId ? '，时长券已退回' : ''), cls: 'off'});
        }
        return '<div class="timeline">' + steps.map(s =>
            '<div class="tl-item ' + s.cls + '"><i></i><div><b>' + esc(s.title) + '</b><span>' + esc(s.t) + '</span><p>' + esc(s.desc) + '</p></div></div>').join('') + '</div>';
    }

    async function openOrderDetail(orderNo) {
        let o = (state.orders || []).find(x => x.orderNo === orderNo);
        if (!o) {
            try {
                o = await api.get('/api/rent/' + encodeURIComponent(orderNo));
            } catch (e) {
                toast(e.message || '订单不存在', 'err');
                return;
            }
        }
        const original = calcFee(o.startTime, o.endTime || new Date());
        const discount = Math.max(0, Math.round((original - Number(o.amount || 0)) * 100) / 100);
        let feeHtml = '';
        if (o.status === 'FINISHED' || o.status === 'CLOSED') {
            feeHtml = '<div class="fee-box" style="margin-top:0;margin-bottom:12px">'
                + '<div class="kv"><span>租借时长</span><b>' + fmtDuration((toDate(o.endTime) || new Date()) - toDate(o.startTime)) + '</b></div>'
                + '<div class="kv"><span>按时长计算</span><b>¥' + fmtMoney(original) + '</b></div>'
                + (discount > 0 ? '<div class="kv"><span>时长券抵扣</span><b class="cut">-¥' + fmtMoney(discount) + '</b></div>' : '')
                + '<div class="kv total"><span>' + (o.status === 'FINISHED' ? '实付金额' : '订单金额') + '</span><b><small>¥</small>' + fmtMoney(o.amount) + '</b></div>'
                + '</div>';
        }
        const rows = [
            ['订单号', '<span class="mono" style="font-size:12px">' + esc(o.orderNo) + '</span>'],
            ['状态', orderBadge(o.status)],
            ['充电宝', '<span class="mono">' + esc(o.baoId) + '</span>'],
            ['用户 ID', esc(o.userId)],
            ['借出柜机', esc(cabinetName(o.outCabinetNo)) + '（' + esc(o.outCabinetNo) + ' · ' + esc(o.outSlotNo) + ' 号槽）'],
            ['归还柜机', o.inCabinetNo ? esc(cabinetName(o.inCabinetNo)) + '（' + esc(o.inCabinetNo) + ' · ' + esc(o.inSlotNo) + ' 号槽）' : '—'],
            ['开始时间', esc(fmtDateTime(o.startTime))],
            ['结束时间', o.endTime ? esc(fmtDateTime(o.endTime)) : '—'],
            ['优惠券', o.couponRecordId ? '记录 #' + esc(o.couponRecordId) : '未使用'],
            ['关闭方式', o.closeType ? esc(PB.CLOSE_TYPE[o.closeType] || o.closeType) : '—'],
            ['最后心跳', esc(fmtDateTime(o.lastHeartbeat))]
        ];
        openModal({
            title: '订单详情',
            sheet: true,
            html: feeHtml + timelineHtml(o)
                + '<div style="margin-top:14px">' + rows.map(r => '<div class="kv"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>').join('') + '</div>'
                + '<div class="modal-actions"><button class="btn btn-outline btn-block" type="button" data-act="close">关闭</button></div>',
            onMount(modal, close) {
                $('[data-act="close"]', modal).addEventListener('click', close);
            }
        });
    }

    /* ======================= 归还 ======================= */
    async function renderReturn(seq) {
        hideTab();
        $('#topbar').innerHTML = subTopbar('归还充电宝', '选择柜机 · 放入充电宝 · 自动结算');
        $('#view').innerHTML = '<div class="skeleton" style="height:96px;border-radius:16px"></div>'
            + '<div class="skeleton" style="height:150px;margin-top:12px"></div>';
        state.returnOrder = null;
        state.returnTicket = null;
        state.returnCabs = null;
        state.selectedReturnCab = null;

        const uid = getUser();
        const [orders] = await Promise.all([
            api.get('/api/rent/orders?userId=' + uid),
            getCabinetIndex().catch(() => null)
        ]);
        if (seq !== state.seq) return;
        const active = (orders || []).find(isActive) || null;
        state.activeOrder = active;
        if (!active) {
            $('#view').innerHTML = emptyState('plug', '没有进行中的订单', '借出充电宝后，可以在这里选择柜机归还',
                '<a class="btn btn-primary btn-sm" href="#/home">去借宝</a>');
            return;
        }
        state.returnOrder = active;

        if (active.status === 'WAIT_RETURN') {
            state.returnTicket = {orderNo: active.orderNo, cabinetNo: active.inCabinetNo, slotNo: active.inSlotNo, status: 'WAIT_RETURN'};
            renderReturnTicket(active);
            return;
        }

        const nearby = await api.get('/api/cabinet/nearby?lng=' + CITY_CENTER.lng + '&lat=' + CITY_CENTER.lat + '&radius=1500&includeFull=true');
        if (seq !== state.seq) return;
        state.returnCabs = nearby || [];
        renderReturnPick(active, state.returnCabs);
    }

    function stepsHtml(step) {
        const labels = ['选择归还柜机', '放入充电宝', '结算完成'];
        let html = '<div class="steps">';
        labels.forEach((l, i) => {
            const idx = i + 1;
            const cls = idx < step ? 'done' : idx === step ? 'on' : '';
            html += '<div class="step ' + cls + '"><i>' + (idx < step ? '✓' : idx) + '</i>' + l + '</div>';
            if (idx < labels.length) html += '<span class="step-line"></span>';
        });
        return html + '</div>';
    }

    function summaryHtml(o) {
        return '<div class="card ret-summary">'
            + '<div class="rs-top"><span class="rs-title">当前订单</span>' + orderBadge(o.status) + '</div>'
            + '<div class="rs-no"><span>订单号</span><b>' + esc(o.orderNo) + '</b></div>'
            + '<div class="rs-grid">'
            + '<div class="rs-item"><span>充电宝</span><b class="mono">' + esc(o.baoId) + '</b></div>'
            + '<div class="rs-item"><span>已租借</span><b class="js-elapsed num" data-start="' + esc(o.startTime) + '">00:00:00</b></div>'
            + '<div class="rs-item"><span>预估费用</span><b>¥<span class="js-fee num" data-start="' + esc(o.startTime) + '">' + fmtMoney(calcFee(o.startTime, new Date())) + '</span></b>'
            + (o.couponRecordId ? '<small>券已锁定</small>' : '') + '</div>'
            + '</div></div>';
    }

    function renderReturnPick(order, cabs) {
        const listHtml = cabs.length
            ? cabs.map(c => {
                const full = c.emptySlots <= 0;
                return '<button class="ret-cab' + (full ? ' disabled' : '') + '" type="button" data-cab="' + esc(c.cabinetNo) + '"' + (full ? ' disabled' : '') + '>'
                    + '<span class="radio"></span>'
                    + '<span class="rc-main"><span class="rc-name">' + esc(c.name) + '</span>'
                    + '<span class="rc-sub">' + esc(c.cabinetNo) + ' · 距你 ' + fmtDistance(c.distance) + '</span></span>'
                    + '<span class="rc-empty">' + (full ? '已满' : '空槽 ' + c.emptySlots) + '</span></button>';
            }).join('')
            : emptyState('pin', '附近没有可用柜机', '请稍后刷新重试');

        $('#view').innerHTML = stepsHtml(1) + summaryHtml(order)
            + '<div class="section-title">选择归还柜机 <small>按距离排序 · 仅空槽可归还</small></div>'
            + '<div id="retCabs">' + listHtml + '</div>'
            + '<div class="action-bar"><div class="ab-info" id="retInfo"><b>请选择归还柜机</b><span>优先推荐离你最近且有空槽的柜机</span></div>'
            + '<button class="btn btn-primary" id="btnConfirmReturn" type="button" disabled>确认归还</button></div>';

        const box = $('#retCabs');
        box.addEventListener('click', e => {
            const btn = e.target.closest('.ret-cab');
            if (!btn || btn.disabled) return;
            state.selectedReturnCab = btn.dataset.cab;
            $$('.ret-cab', box).forEach(b => b.classList.toggle('on', b === btn));
            const cab = (state.returnCabs || []).find(c => c.cabinetNo === state.selectedReturnCab);
            $('#retInfo').innerHTML = '<b>' + esc(cab.name) + '</b><span>距你 ' + fmtDistance(cab.distance) + ' · 可还空槽 ' + cab.emptySlots + ' 个</span>';
            $('#btnConfirmReturn').disabled = false;
        });
        $('#btnConfirmReturn').addEventListener('click', () => confirmReturn());
        startTick();
    }

    async function confirmReturn() {
        if (state.busy || !state.selectedReturnCab) return;
        state.busy = true;
        const btn = $('#btnConfirmReturn');
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner"></span> 分配槽位中';
        try {
            const ticket = await api.post('/api/rent/return', {userId: Number(getUser()), cabinetNo: state.selectedReturnCab});
            state.busy = false;
            state.returnTicket = ticket;
            state.returnOrder = Object.assign({}, state.returnOrder, {
                status: ticket.status,
                inCabinetNo: ticket.cabinetNo,
                inSlotNo: ticket.slotNo
            });
            renderReturnTicket(state.returnOrder);
            window.scrollTo(0, 0);
        } catch (e) {
            state.busy = false;
            toast(e.message || '申请归还失败', 'err');
            setTimeout(() => render(), 700);
        }
    }

    function ticketCard(t) {
        return '<div class="ticket-card">'
            + '<div class="tk-eyebrow">请将充电宝插入</div>'
            + '<div class="tk-slot"><b>' + esc(t.slotNo) + '</b><span>号槽</span></div>'
            + '<div class="tk-cab">' + esc(cabinetName(t.cabinetNo)) + ' · ' + esc(t.cabinetNo) + '</div>'
            + '<div class="tk-sub">槽位已为你预留，放入后柜机会自动识别充电宝</div>'
            + '<div class="tk-divider"></div>'
            + '<div class="tk-meta"><div>订单号<b>' + esc(t.orderNo) + '</b></div>'
            + '<div style="text-align:right">充电宝<b>' + esc(state.returnOrder ? state.returnOrder.baoId : '—') + '</b></div></div>'
            + '</div>';
    }

    function renderReturnTicket(order) {
        const t = state.returnTicket;
        $('#view').innerHTML = stepsHtml(2) + summaryHtml(order) + ticketCard(t)
            + '<div class="ticket-actions">'
            + '<button class="btn btn-primary btn-lg btn-block" id="btnCallback" type="button">' + icon('plug', 18) + ' 模拟柜机确认入柜</button>'
            + '<button class="btn btn-outline btn-block" id="btnRefreshTicket" type="button">' + icon('refresh', 16) + ' 刷新订单状态</button>'
            + '</div>'
            + '<p class="sheet-note" style="text-align:center;margin:12px 4px 0">演示环境没有真实柜机：点击上方按钮模拟柜机识别并上报「已入柜」回调。若后端开启故障注入（powerbank.mock.drop-rate），回调会被丢弃并进入兜底流程。</p>';
        $('#btnCallback').addEventListener('click', () => sendReturnCallback());
        $('#btnRefreshTicket').addEventListener('click', () => refreshReturnState(order));
        startTick();
    }

    async function sendReturnCallback() {
        if (state.busy) return;
        const order = state.returnOrder;
        const t = state.returnTicket;
        if (!order || !t) return;
        state.busy = true;
        const btn = $('#btnCallback');
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner"></span> 等待柜机响应';
        try {
            const res = await api.post('/api/mock/cabinet/return-callback', {
                orderNo: t.orderNo,
                cabinetNo: t.cabinetNo,
                slotNo: t.slotNo,
                baoId: order.baoId
            });
            state.busy = false;
            if (res && res.dropped) {
                renderReturnDropped(order, t);
            } else {
                const fresh = await api.get('/api/rent/' + encodeURIComponent(t.orderNo));
                state.returnOrder = fresh;
                renderReturnDone(fresh);
            }
            window.scrollTo(0, 0);
        } catch (e) {
            state.busy = false;
            btn.disabled = false;
            btn.innerHTML = icon('plug', 18) + ' 模拟柜机确认入柜';
            toast(e.message || '回调失败', 'err');
        }
    }

    async function refreshReturnState(order) {
        try {
            const fresh = await api.get('/api/rent/' + encodeURIComponent(order.orderNo));
            state.returnOrder = fresh;
            if (fresh.status === 'FINISHED') {
                renderReturnDone(fresh);
                toast('订单已完成结算', 'ok');
            } else if (fresh.status === 'CLOSED') {
                renderReturnClosed(fresh);
            } else {
                toast('订单仍为「待归还确认」，等待兜底处理', 'warn');
            }
        } catch (e) {
            toast(e.message || '刷新失败', 'err');
        }
    }

    function renderReturnDone(order) {
        stopTick();
        const start = toDate(order.startTime), end = toDate(order.endTime) || new Date();
        const original = calcFee(start, end);
        const paid = Number(order.amount || 0);
        const discount = Math.max(0, Math.round((original - paid) * 100) / 100);
        $('#view').innerHTML = stepsHtml(3)
            + '<div class="done-card"><div class="done-check">' + icon('check', 30) + '</div>'
            + '<h2>归还成功</h2><p class="done-sub">费用已结算，感谢使用满电</p>'
            + '<div class="fee-box">'
            + '<div class="kv"><span>租借时长</span><b>' + fmtDuration(end - start) + '</b></div>'
            + '<div class="kv"><span>应付金额</span><b>¥' + fmtMoney(original) + '</b></div>'
            + (discount > 0 ? '<div class="kv"><span>时长券抵扣</span><b class="cut">-¥' + fmtMoney(discount) + '</b></div>' : '')
            + '<div class="kv total"><span>实付金额</span><b><small>¥</small>' + fmtMoney(paid) + '</b></div>'
            + '</div>'
            + '<div style="margin-top:14px">'
            + '<div class="kv"><span>订单号</span><b class="mono" style="font-size:12px">' + esc(order.orderNo) + '</b></div>'
            + '<div class="kv"><span>归还柜机</span><b>' + esc(cabinetName(order.inCabinetNo)) + ' · ' + esc(order.inSlotNo) + ' 号槽</b></div>'
            + '<div class="kv"><span>结单方式</span><b>' + esc(PB.CLOSE_TYPE[order.closeType] || order.closeType || '用户归还') + '</b></div>'
            + '<div class="kv"><span>结束时间</span><b>' + esc(fmtDateTime(order.endTime)) + '</b></div>'
            + '</div>'
            + '<div class="modal-actions" style="flex-direction:column">'
            + '<a class="btn btn-primary btn-lg btn-block" href="#/orders">查看我的订单</a>'
            + '<a class="btn btn-outline btn-block" href="#/home">返回首页</a></div>'
            + '</div>';
    }

    function renderReturnClosed(order) {
        stopTick();
        $('#view').innerHTML = stepsHtml(3)
            + '<div class="done-card"><div class="done-check" style="background:var(--muted);box-shadow:none">' + icon('shield', 28) + '</div>'
            + '<h2>订单已关闭</h2><p class="done-sub">' + esc(PB.CLOSE_TYPE[order.closeType] || order.closeType || '系统关闭') + ' · 充电宝已转为待核对</p>'
            + '<div class="fee-box">'
            + '<div class="kv"><span>订单金额</span><b>¥' + fmtMoney(order.amount) + '</b></div>'
            + (order.couponRecordId ? '<div class="kv"><span>时长券</span><b class="cut">已退回，可继续使用</b></div>' : '')
            + '</div>'
            + '<div style="margin-top:14px">'
            + '<div class="kv"><span>订单号</span><b class="mono" style="font-size:12px">' + esc(order.orderNo) + '</b></div>'
            + '<div class="kv"><span>关闭时间</span><b>' + esc(fmtDateTime(order.endTime)) + '</b></div>'
            + '</div>'
            + '<div class="modal-actions" style="flex-direction:column">'
            + '<a class="btn btn-primary btn-lg btn-block" href="#/orders">查看我的订单</a>'
            + '<a class="btn btn-outline btn-block" href="#/home">返回首页</a></div>'
            + '</div>';
    }

    function renderReturnDropped(order, ticket) {
        stopTick();
        $('#view').innerHTML = stepsHtml(2)
            + '<div class="warn-card"><div class="wc-ico">' + icon('alert', 26) + '</div>'
            + '<h2>柜机回调丢失</h2>'
            + '<p>故障注入命中了本次还宝回调：柜机侧没有把「已入柜」的结果回传，订单会停在「待归还确认」。</p>'
            + '<p>生产环境由「超时关单」和「快照对账」兜底：对账会以柜机快照为准自动结单；关单会把订单关闭并把时长券退回。</p>'
            + '<div class="fee-box" style="background:#fff;margin-top:12px">'
            + '<div class="kv"><span>订单号</span><b class="mono" style="font-size:12px">' + esc(ticket.orderNo) + '</b></div>'
            + '<div class="kv"><span>当前状态</span><b>' + orderBadge('WAIT_RETURN') + '</b></div>'
            + '<div class="kv"><span>归还柜机</span><b>' + esc(cabinetName(ticket.cabinetNo)) + ' · ' + esc(ticket.slotNo) + ' 号槽</b></div>'
            + '</div>'
            + '<div class="wc-actions">'
            + '<a class="btn btn-primary btn-lg btn-block" href="admin.html#reconcile">去运营后台执行对账</a>'
            + '<button class="btn btn-outline btn-block" id="btnRefreshTicket" type="button">' + icon('refresh', 16) + ' 刷新订单状态</button>'
            + '</div></div>'
            + '<p class="sheet-note" style="text-align:center;margin:12px 4px 0">在后台点击「执行对账」后，再回来点「刷新订单状态」，订单会以「对账结单」完成。</p>';
        $('#btnRefreshTicket').addEventListener('click', () => refreshReturnState(order));
    }

    /* ======================= 优惠券 ======================= */
    async function renderCoupons(seq) {
        setTab('coupons');
        $('#topbar').innerHTML = homeTopbar();
        $('#view').innerHTML = '<div id="couponTop">' + skeletonCards(1, 128) + '</div>'
            + '<div class="section-title">我的券 <small id="mineCount"></small></div>'
            + '<div id="mineList">' + skeletonCards(2, 78) + '</div>'
            + '<div class="rule-card"><h4>' + icon('info', 15) + ' 用券规则</h4>'
            + '<p>每个活动每人限领 1 张；借出充电宝时选择时长券即锁定，结单时自动抵扣租金；超时关单会把未使用的券退回「可使用」；券过期后自动失效。</p></div>';

        const uid = getUser();
        const [coupons, mine] = await Promise.all([
            api.get('/api/coupon/list'),
            api.get('/api/coupon/mine?userId=' + uid)
        ]);
        if (seq !== state.seq) return;
        state.coupons = coupons || [];
        state.mine = mine || [];
        renderCouponTop();
        renderMine();
    }

    function renderCouponTop() {
        const wrap = $('#couponTop');
        if (!wrap) return;
        if (!state.coupons.length) {
            wrap.innerHTML = emptyState('ticket', '暂无领券活动', '活动上线后会展示在这里');
            return;
        }
        wrap.innerHTML = state.coupons.map(c => {
            const claimed = state.mine.some(r => String(r.couponId) === String(c.id));
            const soldOut = Number(c.remainStock) <= 0;
            const pct = Number(c.totalStock) > 0 ? Math.max(0, Math.min(100, Number(c.remainStock) / Number(c.totalStock) * 100)) : 0;
            let action;
            if (claimed) action = '<span class="ct-got">' + icon('check', 14) + ' 已领取</span>';
            else if (Number(c.status) !== 1) action = '<button class="btn btn-outline btn-sm" type="button" disabled>已下线</button>';
            else if (soldOut) action = '<button class="btn btn-outline btn-sm" type="button" disabled>已抢完</button>';
            else action = '<button class="btn btn-primary btn-sm" type="button" data-claim="' + c.id + '">立即领取</button>';
            return '<div class="coupon-ticket">'
                + '<div class="ct-left"><div class="ct-amt"><small>¥</small>' + esc(couponAmt(c)) + '</div><div class="ct-cond">结单立减</div></div>'
                + '<div class="ct-right">'
                + '<div class="ct-name">' + esc(c.name) + '</div>'
                + '<div class="ct-desc">领取后 ' + esc(c.validHours) + ' 小时内有效 · 一单限用一张</div>'
                + '<div class="ct-stock"><div class="bar"><i style="width:' + pct + '%"></i></div><span class="num">剩 ' + esc(c.remainStock) + ' / ' + esc(c.totalStock) + '</span></div>'
                + '<div class="ct-foot"><span class="ct-time" title="' + esc(fmtDateTime(c.beginTime)) + ' 至 ' + esc(fmtDateTime(c.endTime)) + '">活动 ' + esc(shortDay(c.beginTime)) + ' - ' + esc(shortDay(c.endTime)) + '</span>' + action + '</div>'
                + '</div></div>';
        }).join('');
        $$('[data-claim]', wrap).forEach(btn => btn.addEventListener('click', () => claimCoupon(btn)));
    }

    async function claimCoupon(btn) {
        if (btn.disabled) return;
        const couponId = Number(btn.dataset.claim);
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner" style="width:14px;height:14px"></span> 领取中';
        try {
            const res = await api.post('/api/coupon/claim', {userId: Number(getUser()), couponId});
            if (res && res.firstClaim === false) toast('您已领取过该券，已放入「我的券」', 'warn');
            else toast('领取成功，已放入「我的券」', 'ok');
        } catch (e) {
            toast(e.message || '领取失败', 'err');
        }
        render();
    }

    function renderMine() {
        const list = $('#mineList');
        const countEl = $('#mineCount');
        if (!list) return;
        countEl.textContent = state.mine.length ? '共 ' + state.mine.length + ' 张' : '';
        if (!state.mine.length) {
            list.innerHTML = '<div class="cp-empty" style="padding:16px;background:#fff;border:1px dashed var(--line)"><span>还没有优惠券，领取后借宝可抵扣租金</span></div>';
            return;
        }
        list.innerHTML = state.mine.map(r => {
            const c = state.coupons.find(x => String(x.id) === String(r.couponId));
            const expired = r.status === 'UNUSED' && r.expireAt && toDate(r.expireAt) < new Date();
            const stKey = expired ? 'EXPIRED' : r.status;
            const st = COUPON_STATUS[stKey] || {label: r.status, cls: 'badge-gray'};
            const amt = c ? couponAmt(c) : '—';
            const name = c ? c.name : ('券 #' + r.couponId);
            const dim = stKey !== 'UNUSED';
            let sub = '记录 #' + esc(r.id) + ' · 有效期至 ' + esc(fmtDateTime(r.expireAt));
            if (r.orderNo) sub += '<br>订单 <b>' + esc(r.orderNo) + '</b>';
            let action = '';
            if (stKey === 'UNUSED') action = '<a class="btn btn-ghost btn-sm" href="#/home">去使用</a>';
            else if (stKey === 'LOCKED') action = '<a class="btn btn-outline btn-sm" href="#/orders">查看订单</a>';
            return '<div class="my-coupon' + (dim ? ' dim' : '') + '">'
                + '<div class="mc-amt"><b>' + esc(amt) + '</b><span>元</span></div>'
                + '<div class="mc-main"><div class="mc-name">' + esc(name) + '<span class="badge ' + st.cls + '">' + esc(st.label) + '</span></div>'
                + '<div class="mc-sub">' + sub + '</div></div>' + action + '</div>';
        }).join('');
    }

    /* ======================= 我的 ======================= */
    function openHelpModal() {
        const faqs = [
            ['怎么借充电宝？', '在「首页」选一台有可借充电宝的柜机，进入柜机详情后点选一个槽位（也可以选一张时长券），点底部「确认借出」，对应槽位弹出充电宝后取走即可。'],
            ['怎么归还？', '在「订单」里点「去归还」，选一台有空槽的柜机并确认，页面会显示分配到的槽位号；把充电宝插入该槽位后，点「模拟柜机确认入柜」完成结单。'],
            ['费用怎么算？', '前 30 分钟 2.00 元，之后每 30 分钟加收 1.50 元（不足 30 分钟按 30 分钟计），单笔封顶 20.00 元。'],
            ['优惠券怎么用？', '在「领券中心」领取时长券；借出时选择该券即锁定，结单时自动抵扣，一单限用一张。订单被超时关单时，未使用的券会自动退回。'],
            ['怎么切换用户？', '点击右上角的用户标识，输入任意数字用户 ID 即可切换。身份保存在浏览器本地，用于区分订单和优惠券。'],
            ['订单一直停在「待归还确认」？', '说明柜机回调没有送达。可以到运营后台的「兜底对账」执行「超时关单」或「快照对账」，再回到订单页刷新状态。']
        ];
        openModal({
            title: '帮助中心',
            sheet: true,
            html: '<div class="help-list">' + faqs.map(f =>
                '<div class="help-item"><b>' + esc(f[0]) + '</b><p>' + esc(f[1]) + '</p></div>').join('') + '</div>'
                + '<div class="modal-actions"><button class="btn btn-outline btn-block" type="button" data-act="close">知道了</button></div>',
            onMount(modal, close) {
                $('[data-act="close"]', modal).addEventListener('click', close);
            }
        });
    }

    async function renderMe(seq) {
        setTab('me');
        $('#topbar').innerHTML = homeTopbar();
        const uid = getUser();
        $('#view').innerHTML =
            '<div class="profile-card">'
            + '<div class="profile-ava">' + esc(uid.slice(-2)) + '</div>'
            + '<div class="profile-main"><b>用户 ' + esc(uid) + '</b><span>本地身份 · 用于区分订单与优惠券</span></div>'
            + '<button class="btn btn-sm" id="btnSwitchUser" type="button">' + icon('swap', 14) + ' 切换</button>'
            + '</div>'
            + '<div class="stat-tiles">'
            + '<div class="stat-tile"><b class="num" id="meActive">—</b><span>进行中订单</span></div>'
            + '<div class="stat-tile"><b class="num" id="meCoupons">—</b><span>可用优惠券</span></div>'
            + '<div class="stat-tile"><b class="num" id="meOrders">—</b><span>累计订单</span></div>'
            + '</div>'
            + '<div class="save-card" id="meSave">累计完成 <b id="meFinished">—</b> 笔订单，使用时长券 <b id="meUsed">—</b> 张，共节省 <b>¥<span id="meSaved">0.00</span></b></div>'
            + '<div class="menu-card">'
            + '<a class="menu-item" href="#/orders"><span class="mi-ico">' + icon('orders', 18) + '</span><span class="mi-main"><b>我的订单</b><span>租借记录、实时计费与费用明细</span></span>' + icon('right', 16) + '</a>'
            + '<a class="menu-item" href="#/coupons"><span class="mi-ico amber">' + icon('gift', 18) + '</span><span class="mi-main"><b>领券中心</b><span>领取 2 元时长券，结单自动抵扣</span></span>' + icon('right', 16) + '</a>'
            + '<button class="menu-item" id="menuRule" type="button"><span class="mi-ico violet">' + icon('doc', 18) + '</span><span class="mi-main"><b>计费规则</b><span>2 元 / 30 分钟，封顶 20 元</span></span>' + icon('right', 16) + '</button>'
            + '<button class="menu-item" id="menuHelp" type="button"><span class="mi-ico blue">' + icon('info', 18) + '</span><span class="mi-main"><b>帮助中心</b><span>常见问题：怎么借、怎么还、券怎么用</span></span>' + icon('right', 16) + '</button>'
            + '</div>'
            + '<div class="menu-card">'
            + '<a class="menu-item" href="admin.html"><span class="mi-ico blue">' + icon('chart', 18) + '</span><span class="mi-main"><b>运营后台</b><span>数据总览 · 柜机监控 · 对账兜底</span></span>' + icon('right', 16) + '</a>'
            + '<a class="menu-item" href="debug.html"><span class="mi-ico">' + icon('tool', 18) + '</span><span class="mi-main"><b>联调台</b><span>原始接口调试面板</span></span>' + icon('right', 16) + '</a>'
            + '</div>'
            + '<p class="foot-note">满电 · 共享充电宝演示前端<br>Spring Boot 3.2.5 · MySQL 8 · Redis 7.2 · Lua</p>';

        $('#btnSwitchUser').addEventListener('click', openUserSheet);
        $('#menuHelp').addEventListener('click', openHelpModal);
        $('#menuRule').addEventListener('click', () => openModal({
            title: '计费与用券规则',
            html: '<div class="fee-box" style="margin-top:0"><div class="kv"><span>起步价（前 30 分钟）</span><b>¥2.00</b></div>'
                + '<div class="kv"><span>超出部分</span><b>每 30 分钟 +¥1.50</b></div>'
                + '<div class="kv"><span>不足 30 分钟</span><b>按 30 分钟计</b></div>'
                + '<div class="kv"><span>单笔封顶</span><b>¥20.00</b></div></div>'
                + '<p class="sheet-note">时长券在借出时锁定、结单时自动抵扣，一单限用一张；订单被超时关单时，未使用的券会自动退回。</p>'
                + '<div class="modal-actions"><button class="btn btn-primary btn-block" type="button" data-act="close">知道了</button></div>',
            onMount(modal, close) {
                $('[data-act="close"]', modal).addEventListener('click', close);
            }
        }));

        try {
            const [orders, mine, coupons] = await Promise.all([
                api.get('/api/rent/orders?userId=' + uid).catch(() => []),
                api.get('/api/coupon/mine?userId=' + uid).catch(() => []),
                api.get('/api/coupon/list').catch(() => [])
            ]);
            if (seq !== state.seq) return;
            const orderList = orders || [];
            const mineList = mine || [];
            $('#meOrders').textContent = orderList.length;
            $('#meActive').textContent = orderList.filter(isActive).length;
            $('#meCoupons').textContent = mineList.filter(r => r.status === 'UNUSED' && (!r.expireAt || toDate(r.expireAt) > new Date())).length;

            // 累计节省 = 已使用（USED）的券对应的抵扣面额之和
            const couponMap = {};
            (coupons || []).forEach(c => { couponMap[String(c.id)] = c; });
            let usedCount = 0;
            let saved = 0;
            mineList.forEach(r => {
                if (r.status === 'USED') {
                    usedCount++;
                    const c = couponMap[String(r.couponId)];
                    if (c) saved += Number(c.discountAmount || 0);
                }
            });
            $('#meFinished').textContent = orderList.filter(o => o.status === 'FINISHED').length;
            $('#meUsed').textContent = usedCount;
            $('#meSaved').textContent = fmtMoney(saved);
        } catch (e) {
            /* 统计为增强信息 */
        }
    }

    /* ======================= 路由入口 ======================= */
    async function render() {
        const seq = ++state.seq;
        stopTick();
        const route = parseHash();
        state.route = route;
        if (!['home', 'cabinet', 'orders', 'return', 'coupons', 'me'].includes(route.name)) {
            location.hash = '#/home';
            return;
        }
        window.scrollTo(0, 0);
        $('#view').onclick = null;
        try {
            switch (route.name) {
                case 'home': await renderHome(seq); break;
                case 'cabinet': await renderCabinet(seq, route.params[0]); break;
                case 'orders': await renderOrders(seq); break;
                case 'return': await renderReturn(seq); break;
                case 'coupons': await renderCoupons(seq); break;
                case 'me': await renderMe(seq); break;
            }
        } catch (e) {
            if (seq !== state.seq) return;
            if (route.name === 'cabinet' || route.name === 'return') hideTab();
            $('#view').innerHTML = connError(e);
            const retry = $('#retryBtn');
            if (retry) retry.onclick = () => render();
        }
    }

    document.addEventListener('click', e => {
        if (e.target.closest('#userChip')) {
            openUserSheet();
            return;
        }
        const back = e.target.closest('#backBtn');
        if (back) {
            if (history.length > 1) history.back();
            else location.hash = '#/home';
        }
    });

    window.addEventListener('hashchange', render);
    render();
})();
