/* ==========================================================================
   运营后台（admin.html）逻辑
   路由：#overview  #cabinets  #orders  #coupons  #reconcile  #mock
   ========================================================================== */
(function () {
    'use strict';

    const {
        icon, $, $$, esc, api, toast, openModal, getCabinetIndex, cabinetName,
        fmtDateTime, fmtTime, fmtMoney, fmtDistance, fmtDuration, timeAgo,
        calcFee, toDate, orderBadge, confirmDialog, emptyState, CITY_CENTER, CLOSE_TYPE
    } = PB;

    const state = {
        seq: 0,
        route: 'overview',
        stats: null,
        cabinets: null,
        cabFilter: 'all',
        cabSearch: '',
        orders: [],
        ordersUser: '',
        ordersKeyword: '',
        ordersFilter: 'ALL',
        coupons: [],
        busy: false,
        lastResult: null,
        log: []
    };

    const PAGES = {
        overview: {title: '数据总览', sub: '订单、优惠券、对账与设备的实时概览', render: renderOverview},
        cabinets: {title: '柜机监控', sub: '10 台柜机的槽位状态、心跳与可用资源', render: renderCabinets},
        orders: {title: '订单查询', sub: '按用户、订单号、柜机或状态查询租借记录', render: renderOrdersPage},
        coupons: {title: '优惠券管理', sub: '活动库存、领取统计与压测复位', render: renderCouponsPage},
        reconcile: {title: '兜底对账', sub: '超时关单、快照对账与缓存重建', render: renderReconcilePage},
        mock: {title: '柜机模拟', sub: '模拟心跳、槽位上报、全量快照与还宝回调', render: renderMockPage}
    };

    /* ======================= 通用动作执行 ======================= */
    const ACTIONS = {
        close: {
            label: '超时关单',
            run: () => api.post('/api/admin/close-orders'),
            desc: r => '关闭超时订单 ' + r.closed + ' 单'
        },
        reconcile: {
            label: '快照对账',
            run: () => api.post('/api/admin/reconcile'),
            desc: r => '核对 ' + r.cabinets + ' 台柜机 · 自动结单 ' + r.autoHandled + ' 条 · 转人工 ' + r.manualHandled + ' 条'
        },
        rebuild: {
            label: '重建缓存',
            run: () => api.post('/api/admin/cache/rebuild'),
            desc: r => '重建 ' + r.cabinets + ' 台柜机的 GEO 索引与 ' + r.slots + ' 个槽位缓存'
        },
        expire: {
            label: '过期券清理',
            run: () => api.post('/api/admin/coupon/expire'),
            desc: r => '标记过期券 ' + r.expired + ' 张'
        }
    };

    function addLog(label, ok, msg) {
        state.log.unshift({t: new Date(), label, ok, msg});
        if (state.log.length > 40) state.log.length = 40;
    }

    async function execAction(label, runFn, descFn, btn) {
        if (state.busy) return null;
        state.busy = true;
        const old = btn ? btn.innerHTML : '';
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<span class="spinner" style="width:14px;height:14px"></span> 执行中';
        }
        try {
            const res = await runFn();
            const msg = descFn ? descFn(res) : '执行成功';
            state.lastResult = {label, ok: true, res, msg, at: new Date()};
            addLog(label, true, msg);
            toast(label + '：' + msg, 'ok', 3000);
            return res;
        } catch (e) {
            const msg = e.message || '执行失败';
            state.lastResult = {label, ok: false, res: {code: e.code, message: msg}, msg, at: new Date()};
            addLog(label, false, msg);
            toast(label + '失败：' + msg, 'err', 3200);
            return null;
        } finally {
            state.busy = false;
            if (btn && btn.isConnected) {
                btn.disabled = false;
                btn.innerHTML = old;
            }
        }
    }

    function runAction(kind, btn) {
        const def = ACTIONS[kind];
        if (!def) return Promise.resolve(null);
        return execAction(def.label, def.run, def.desc, btn);
    }

    function resultHtml() {
        const r = state.lastResult;
        if (!r) return '<p class="mini-note" style="margin:0">点击上方操作后，接口返回结果会显示在这里。</p>';
        const json = JSON.stringify(r.res, null, 2);
        return '<div class="kv" style="border-bottom:none;padding-top:0"><span>' + esc(fmtDateTime(r.at)) + ' · ' + esc(r.label) + '</span>'
            + '<span class="badge ' + (r.ok ? 'badge-green' : 'badge-red') + '">' + (r.ok ? '成功' : '失败') + '</span></div>'
            + '<pre class="code-block">' + esc(json) + '</pre>';
    }

    function logHtml() {
        if (!state.log.length) return '<p class="mini-note" style="margin:0">暂无操作记录。</p>';
        return state.log.map(l => '<div class="log-item ' + (l.ok ? '' : 'err') + '">'
            + '<span class="lt">' + esc(fmtTime(l.t)) + '</span>'
            + '<span class="lm"><b>' + esc(l.label) + '</b> · ' + esc(l.msg) + '</span></div>').join('');
    }

    /* ======================= 路由入口 ======================= */
    async function render() {
        const seq = ++state.seq;
        const raw = location.hash.replace(/^#\/?/, '').split('?')[0];
        const key = PAGES[raw] ? raw : 'overview';
        state.route = key;
        const page = PAGES[key];
        $$('#sideNav a').forEach(a => a.classList.toggle('on', a.dataset.nav === key));
        $('#pageTitle').textContent = page.title;
        $('#pageSub').textContent = page.sub;
        const content = $('#content');
        content.innerHTML = '<div class="skeleton" style="height:118px"></div>'
            + '<div class="skeleton" style="height:260px;margin-top:14px"></div>';
        try {
            await page.render(seq, content);
            if (seq === state.seq) $('#lastUpdated').textContent = '更新于 ' + fmtTime(new Date());
        } catch (e) {
            if (seq !== state.seq) return;
            content.innerHTML = '<div class="conn-error" style="margin:0"><b>加载失败</b><p>' + esc(e.message || '未知错误')
                + '</p><button class="btn btn-primary btn-sm" id="retryBtn" type="button">重新加载</button></div>';
            const retry = $('#retryBtn');
            if (retry) retry.onclick = () => render();
        }
    }

    /* ======================= 数据总览 ======================= */
    function donutHtml(segs, total) {
        const r = 52, c = 2 * Math.PI * r, sw = 18;
        let circles = '';
        if (total > 0) {
            let offset = 0;
            segs.forEach(s => {
                if (s.value <= 0) return;
                const len = c * (s.value / total);
                circles += '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke="' + s.color + '" stroke-width="' + sw
                    + '" stroke-dasharray="' + len.toFixed(2) + ' ' + (c - len).toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2)
                    + '" transform="rotate(-90 60 60)"/>';
                offset += len;
            });
        }
        return '<svg viewBox="0 0 120 120" width="152" height="152" role="img" aria-label="订单状态分布">'
            + '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke="var(--line-2)" stroke-width="' + sw + '"/>'
            + circles
            + '<text x="60" y="57" text-anchor="middle" font-size="25" font-weight="800" fill="var(--text)">' + total + '</text>'
            + '<text x="60" y="75" text-anchor="middle" font-size="10" fill="var(--muted)">订单总数</text>'
            + '</svg>';
    }

    function legendHtml(segs, total) {
        return segs.map(s => '<div class="lg-row"><i style="background:' + s.color + '"></i><span>' + esc(s.label) + '</span>'
            + '<b class="num">' + s.value + '</b><em>' + (total > 0 ? (s.value * 100 / total).toFixed(1) + '%' : '0%') + '</em></div>').join('');
    }

    function stackBarHtml(items, total) {
        if (!total) return '<div class="stack-bar"></div>';
        return '<div class="stack-bar">' + items.filter(i => i.value > 0).map(i =>
            '<i style="width:' + (i.value * 100 / total).toFixed(2) + '%;background:' + i.color + '" title="' + esc(i.label) + ' ' + i.value + '"></i>').join('') + '</div>';
    }

    async function renderOverview(seq, content) {
        const s = await api.get('/api/admin/stats');
        if (seq !== state.seq) return;
        state.stats = s;

        const orderSegs = [
            {label: '租借中', value: Number(s.renting || 0), color: 'var(--blue)'},
            {label: '待归还确认', value: Number(s.waitReturn || 0), color: 'var(--amber)'},
            {label: '已完成', value: Number(s.finished || 0), color: 'var(--green)'},
            {label: '已关闭', value: Number(s.closed || 0), color: 'var(--muted-2)'}
        ];
        const orderTotal = orderSegs.reduce((a, b) => a + b.value, 0);
        const finishRate = orderTotal ? (Number(s.finished || 0) * 100 / orderTotal).toFixed(1) : '0.0';

        const couponItems = [
            {label: '未使用', value: Number(s.couponUnused || 0), color: 'var(--green)'},
            {label: '锁定中', value: Number(s.couponLocked || 0), color: 'var(--amber)'},
            {label: '已使用', value: Number(s.couponUsed || 0), color: 'var(--muted-2)'}
        ];
        const couponTotal = couponItems.reduce((a, b) => a + b.value, 0);

        const kpis = [
            {label: '累计订单', val: s.totalOrders, icon: 'orders', color: 'var(--blue)', soft: 'var(--blue-soft)', sub: '租借中 <b>' + s.renting + '</b> · 待归还 <b>' + s.waitReturn + '</b>'},
            {label: '已完成订单', val: s.finished, icon: 'check', color: 'var(--green)', soft: 'var(--green-soft)', sub: '完结率 <b>' + finishRate + '%</b> · 已关闭 <b>' + s.closed + '</b>'},
            {label: '卡单订单', val: s.stuckOrders, icon: 'alert', color: Number(s.stuckOrders) > 0 ? 'var(--red)' : 'var(--amber)', soft: 'var(--amber-soft)', sub: '卡单率 <b>' + s.stuckRate + '%</b> · 超过 ' + s.stuckMinutes + ' 分钟无心跳'},
            {label: '券已领取', val: s.couponClaimed, icon: 'ticket', color: 'var(--violet)', soft: 'var(--violet-soft)', sub: '未用 <b>' + s.couponUnused + '</b> · 锁定 <b>' + s.couponLocked + '</b> · 已用 <b>' + s.couponUsed + '</b>'}
        ];

        content.innerHTML =
            '<div class="kpi-grid">' + kpis.map(k =>
                '<div class="kpi" style="--kpi-color:' + k.color + ';--kpi-soft:' + k.soft + '">'
                + '<div class="kpi-top"><span class="kpi-label">' + k.label + '</span><span class="kpi-ico">' + icon(k.icon, 18) + '</span></div>'
                + '<div class="kpi-val num">' + k.val + '</div><div class="kpi-sub">' + k.sub + '</div></div>').join('') + '</div>'

            + '<div class="two-col even">'
            + '<div class="panel"><div class="panel-head"><h3>' + icon('chart', 16) + ' 订单状态分布</h3><span class="ph-sub">rent_order.status</span></div>'
            + '<div class="panel-body"><div class="donut-wrap">' + donutHtml(orderSegs, orderTotal)
            + '<div class="legend">' + legendHtml(orderSegs, orderTotal) + '</div></div>'
            + '<p class="mini-note">「卡单订单」指租借中 / 待归还确认且超过 ' + s.stuckMinutes + ' 分钟没有心跳的订单，可在「兜底对账」里处理。</p></div></div>'

            + '<div class="panel"><div class="panel-head"><h3>' + icon('ticket', 16) + ' 优惠券领取与使用</h3><span class="ph-sub">coupon_record</span></div>'
            + '<div class="panel-body">' + stackBarHtml(couponItems, couponTotal)
            + '<div class="coupon-sum">'
            + couponItems.map(i => '<div class="cs-item"><span>' + i.label + '</span><b class="num" style="color:' + i.color + '">' + i.value + '</b></div>').join('')
            + '</div>'
            + (couponTotal === 0 ? '<p class="mini-note">还没有用户领券。到用户端「优惠券」页领取一张，这里会实时更新。</p>' : '')
            + '<p class="mini-note">券在借出时由 UNUSED 变为 LOCKED，结单时变为 USED；超时关单会自动退回为 UNUSED。</p></div></div>'
            + '</div>'

            + '<div class="two-col">'
            + '<div class="panel"><div class="panel-head"><h3>' + icon('shield', 16) + ' 对账与兜底</h3><span class="ph-sub">reconcile_log</span></div>'
            + '<div class="panel-body"><div class="stat-rows">'
            + '<div class="srow"><span class="sr-label"><i style="background:var(--red)"></i>卡单订单（超过 ' + s.stuckMinutes + ' 分钟无心跳）</span><b class="num">' + s.stuckOrders + '</b></div>'
            + '<div class="srow"><span class="sr-label"><i style="background:var(--amber)"></i>卡单率</span><b class="num">' + s.stuckRate + '%</b></div>'
            + '<div class="srow"><span class="sr-label"><i style="background:var(--green)"></i>对账自动结单</span><b class="num">' + s.reconcileAuto + '</b></div>'
            + '<div class="srow"><span class="sr-label"><i style="background:var(--muted-2)"></i>对账转人工</span><b class="num">' + s.reconcileManual + '</b></div>'
            + '</div></div></div>'

            + '<div class="panel"><div class="panel-head"><h3>' + icon('bolt', 16) + ' 快捷操作</h3><span class="ph-sub">运维兜底</span></div>'
            + '<div class="panel-body"><div class="quick-grid">'
            + '<button class="quick-btn amber" type="button" data-quick="close"><span class="qb-ico">' + icon('clock', 17) + '</span><span><b>执行超时关单</b><span>关闭超时未还订单</span></span></button>'
            + '<button class="quick-btn" type="button" data-quick="reconcile"><span class="qb-ico">' + icon('shield', 17) + '</span><span><b>执行快照对账</b><span>以柜机快照为准结单</span></span></button>'
            + '<button class="quick-btn blue" type="button" data-quick="rebuild"><span class="qb-ico">' + icon('refresh', 17) + '</span><span><b>重建缓存</b><span>GEO + 槽位 Hash</span></span></button>'
            + '<button class="quick-btn violet" type="button" data-quick="expire"><span class="qb-ico">' + icon('ticket', 17) + '</span><span><b>过期券清理</b><span>标记过期的未用券</span></span></button>'
            + '</div><p class="mini-note">设备资源：' + s.cabinetCount + ' 台柜机 · ' + s.powerbankCount + ' 个充电宝。</p></div></div>'
            + '</div>';

        $$('[data-quick]', content).forEach(btn => btn.addEventListener('click', async () => {
            const res = await runAction(btn.dataset.quick, btn);
            if (res && state.route === 'overview') render();
        }));
    }

    /* ======================= 柜机监控 ======================= */
    function isOnline(detail) {
        const hb = detail && toDate(detail.lastHeartbeat);
        return !!hb && (Date.now() - hb.getTime() < 10 * 60 * 1000);
    }

    function cabOccupied(cab) {
        const d = cab.detail;
        if (!d) return null;
        return d.slots.filter(s => !s.empty).length;
    }

    async function loadCabinets() {
        const [list] = await Promise.all([
            api.get('/api/cabinet/nearby?lng=' + CITY_CENTER.lng + '&lat=' + CITY_CENTER.lat + '&radius=50000&includeFull=true'),
            getCabinetIndex(true)
        ]);
        const arr = list || [];
        const details = await Promise.all(arr.map(c => api.get('/api/cabinet/' + encodeURIComponent(c.cabinetNo)).catch(() => null)));
        const dm = {};
        details.forEach(d => { if (d) dm[d.cabinetNo] = d; });
        return arr.slice().sort((a, b) => a.cabinetNo.localeCompare(b.cabinetNo))
            .map(c => Object.assign({}, c, {detail: dm[c.cabinetNo] || null}));
    }

    async function renderCabinets(seq, content) {
        const list = await loadCabinets();
        if (seq !== state.seq) return;
        state.cabinets = list;
        renderCabinetsView(content);
    }

    function renderCabinetsView(content) {
        const list = state.cabinets || [];
        const onlineCount = list.filter(c => isOnline(c.detail)).length;
        const borrowable = list.reduce((s, c) => s + (cabOccupied(c) || 0), 0);
        const emptySlots = list.reduce((s, c) => s + (c.detail ? c.detail.emptySlots : 0), 0);
        const filters = [['all', '全部'], ['available', '可借'], ['returnable', '可还'], ['full', '已满'], ['offline', '离线']];

        content.innerHTML =
            '<div class="toolbar">'
            + '<div class="search-box"><input class="input" id="cabSearch" placeholder="搜索柜机名称或编号" value="' + esc(state.cabSearch) + '"></div>'
            + '<div class="seg" id="cabFilterSeg">' + filters.map(f => '<button type="button" data-filter="' + f[0] + '" class="' + (state.cabFilter === f[0] ? 'on' : '') + '">' + f[1] + '</button>').join('') + '</div>'
            + '<div class="spacer"></div>'
            + '<span class="updated">柜机 ' + list.length + ' 台 · 在线 ' + onlineCount + ' · 可借充电宝 ' + borrowable + ' 个 · 空槽 ' + emptySlots + ' 个</span>'
            + '</div>'
            + '<div class="cab-grid" id="cabGrid"></div>';

        renderCabGrid();

        $('#cabSearch').addEventListener('input', PB.debounce(function () {
            state.cabSearch = this.value.trim();
            renderCabGrid();
        }, 120));
        $('#cabFilterSeg').addEventListener('click', e => {
            const btn = e.target.closest('[data-filter]');
            if (!btn) return;
            state.cabFilter = btn.dataset.filter;
            $$('#cabFilterSeg button').forEach(b => b.classList.toggle('on', b === btn));
            renderCabGrid();
        });
    }

    function renderCabGrid() {
        const grid = $('#cabGrid');
        if (!grid) return;
        const kw = state.cabSearch.toLowerCase();
        const list = (state.cabinets || []).filter(c => {
            const d = c.detail;
            const occ = cabOccupied(c);
            const empty = d ? d.emptySlots : c.emptySlots;
            const online = isOnline(d);
            if (kw && !((c.name || '').toLowerCase().includes(kw) || (c.cabinetNo || '').toLowerCase().includes(kw))) return false;
            if (state.cabFilter === 'available') return occ > 0;
            if (state.cabFilter === 'returnable') return empty > 0;
            if (state.cabFilter === 'full') return empty === 0;
            if (state.cabFilter === 'offline') return !online;
            return true;
        });
        if (!list.length) {
            grid.innerHTML = '<div class="panel" style="grid-column:1/-1">' + emptyState('cabinet', '没有符合条件的柜机', '换个关键词或筛选条件试试') + '</div>';
            return;
        }
        grid.innerHTML = list.map(c => {
            const d = c.detail;
            const occ = cabOccupied(c);
            const empty = d ? d.emptySlots : c.emptySlots;
            const online = isOnline(d);
            const slots = d ? d.slots : [];
            return '<div class="cab-mon" data-cab="' + esc(c.cabinetNo) + '">'
                + '<div class="cm-head"><div><b>' + esc(c.name) + '</b><span class="cm-no">' + esc(c.cabinetNo) + ' · 距中心 ' + fmtDistance(c.distance) + '</span></div>'
                + '<span class="badge ' + (online ? 'badge-green' : 'badge-gray') + '"><i class="dot' + (online ? ' dot-pulse' : '') + '"></i>' + (online ? '在线' : '离线') + '</span></div>'
                + '<div class="cm-slots">' + slots.map(s =>
                    '<i class="' + (s.empty ? '' : 'has') + '" title="' + s.slotNo + ' 号槽' + (s.empty ? ' · 空槽' : ' · 充电宝 ' + s.baoId) + '">' + s.slotNo + '</i>').join('') + '</div>'
                + '<div class="cm-foot"><span>可借 <b>' + (occ == null ? '—' : occ) + '</b></span><span>空槽 <b>' + empty + '</b></span>'
                + '<span>心跳 <b>' + (d && d.lastHeartbeat ? timeAgo(d.lastHeartbeat) : '—') + '</b></span>'
                + '<span class="link-btn">查看详情 ' + icon('right', 13) + '</span></div>'
                + '</div>';
        }).join('');
        $$('.cab-mon', grid).forEach(el => el.addEventListener('click', () => openCabinetDrawer(el.dataset.cab)));
    }

    function openCabinetDrawer(cabinetNo) {
        const cab = (state.cabinets || []).find(c => c.cabinetNo === cabinetNo);
        if (!cab) return;
        const d = cab.detail;
        let html;
        if (!d) {
            html = emptyState('alert', '柜机详情加载失败', '请刷新页面后重试');
        } else {
            const occ = d.slots.filter(s => !s.empty).length;
            const online = isOnline(d);
            html = '<div class="drawer-head"><div><h2>' + esc(d.name) + '</h2>'
                + '<p>' + esc(d.cabinetNo) + ' · 坐标 ' + Number(d.lng).toFixed(4) + ', ' + Number(d.lat).toFixed(4) + ' · 距国贸中心 ' + fmtDistance(cab.distance) + '</p></div>'
                + '<span class="badge ' + (online ? 'badge-green' : 'badge-gray') + '"><i class="dot' + (online ? ' dot-pulse' : '') + '"></i>' + (online ? '在线' : '离线 / 心跳超时') + '</span></div>'
                + '<div class="detail-metrics">'
                + '<div class="dm-item"><span>可借充电宝</span><b class="num">' + occ + '</b></div>'
                + '<div class="dm-item"><span>可还空槽</span><b class="num">' + d.emptySlots + '</b></div>'
                + '<div class="dm-item"><span>槽位总数</span><b class="num">' + d.slotTotal + '</b></div>'
                + '<div class="dm-item"><span>最后心跳</span><b style="font-size:13px">' + (d.lastHeartbeat ? esc(timeAgo(d.lastHeartbeat)) : '—') + '</b></div>'
                + '</div>'
                + '<div class="panel-head" style="padding:0 0 10px"><h3>' + icon('cabinet', 16) + ' 槽位明细</h3><span class="ph-sub">Redis Hash cab:slots:' + esc(d.cabinetNo) + '</span></div>'
                + '<div class="slot-table">' + d.slots.map(s =>
                    '<div class="slot-cell ' + (s.empty ? 'empty' : 'has') + '"><span class="sc-no">' + s.slotNo + ' 号槽</span><span class="sc-bao">' + (s.empty ? '空槽' : esc(s.baoId)) + '</span></div>').join('') + '</div>'
                + '<div class="form-actions">'
                + '<button class="btn btn-primary btn-sm" type="button" data-cab-act="heartbeat">' + icon('clock', 15) + ' 上报心跳</button>'
                + '<button class="btn btn-outline btn-sm" type="button" data-cab-act="snapshot">' + icon('server', 15) + ' 上报全量快照</button>'
                + '</div>'
                + '<p class="sheet-note">「上报全量快照」取当前槽位明细整体上报，随后可在「兜底对账」里执行对账。</p>';
        }
        const m = openModal({
            title: '柜机详情 · ' + cabinetNo,
            html,
            onMount(modal, close) {
                modal.classList.add('wide');
                $$('[data-cab-act]', modal).forEach(btn => btn.addEventListener('click', async () => {
                    const act = btn.dataset.cabAct;
                    let res;
                    if (act === 'heartbeat') {
                        res = await execAction('上报心跳', () => api.post('/api/mock/cabinet/' + encodeURIComponent(cabinetNo) + '/heartbeat'),
                            r => '柜机 ' + r.cabinetNo + ' 心跳时间已更新', btn);
                    } else if (act === 'snapshot') {
                        const slots = (d ? d.slots : []).map(s => ({slotNo: s.slotNo, baoId: s.baoId}));
                        res = await execAction('上报全量快照', () => api.post('/api/mock/cabinet/' + encodeURIComponent(cabinetNo) + '/snapshot', {slots}),
                            r => '已上报 ' + r.reported + ' 个槽位', btn);
                    }
                    if (res) {
                        close();
                        if (state.route === 'cabinets') render();
                    }
                }));
            }
        });
        return m;
    }

    /* ======================= 订单查询 ======================= */
    function adminTimeline(o) {
        const steps = [];
        steps.push({t: fmtDateTime(o.startTime), title: '借出成功', desc: '从 ' + cabinetName(o.outCabinetNo) + ' ' + o.outSlotNo + ' 号槽取出充电宝 ' + o.baoId, cls: 'done'});
        if (o.status === 'WAIT_RETURN') {
            steps.push({t: fmtDateTime(o.lastHeartbeat), title: '已申请归还', desc: '已分配 ' + cabinetName(o.inCabinetNo) + ' ' + o.inSlotNo + ' 号槽，等待柜机确认入柜', cls: 'on'});
        }
        if (o.status === 'FINISHED') {
            steps.push({t: fmtDateTime(o.endTime), title: '归还入柜', desc: '已放入 ' + cabinetName(o.inCabinetNo) + ' ' + o.inSlotNo + ' 号槽', cls: 'done'});
            steps.push({t: fmtDateTime(o.endTime), title: '结单完成', desc: '实付 ¥' + fmtMoney(o.amount) + ' · ' + (CLOSE_TYPE[o.closeType] || o.closeType || '用户归还'), cls: 'done'});
        }
        if (o.status === 'CLOSED') {
            steps.push({t: fmtDateTime(o.endTime), title: '订单关闭', desc: (CLOSE_TYPE[o.closeType] || o.closeType || '系统关闭') + ' · 充电宝转为待核对' + (o.couponRecordId ? '，时长券已退回' : ''), cls: 'off'});
        }
        return '<div class="timeline">' + steps.map(s =>
            '<div class="tl-item ' + s.cls + '"><i></i><div><b>' + esc(s.title) + '</b><span>' + esc(s.t) + '</span><p>' + esc(s.desc) + '</p></div></div>').join('') + '</div>';
    }

    async function renderOrdersPage(seq, content) {
        const uid = state.ordersUser || '';
        const kw = state.ordersKeyword || '';
        const filters = [['ALL', '全部'], ['ACTIVE', '进行中'], ['FINISHED', '已完成'], ['CLOSED', '已关闭']];
        const presets = [['', '全部'], ['1001', '1001'], ['2001', '2001'], ['3001', '3001'], ['4001', '4001']];
        content.innerHTML =
            '<div class="toolbar">'
            + '<div class="search-box">'
            + '<input class="input num" id="orderUserInput" inputmode="numeric" value="' + esc(uid) + '" placeholder="用户 ID（可空）">'
            + '<input class="input wide" id="orderKeywordInput" autocomplete="off" value="' + esc(kw) + '" placeholder="订单号 / 柜机编号 / 充电宝 ID">'
            + '<button class="btn btn-primary btn-sm" id="btnOrderSearch" type="button">' + icon('search', 14) + ' 查询</button>'
            + '</div>'
            + '<div class="preset-row">用户：' + presets.map(p =>
                '<button class="chip' + (p[0] === uid ? ' on' : '') + '" type="button" data-uid="' + p[0] + '">' + p[1] + '</button>').join('') + '</div>'
            + '<div class="spacer"></div>'
            + '<div class="seg" id="orderSeg">' + filters.map(f => '<button type="button" data-filter="' + f[0] + '" class="' + (state.ordersFilter === f[0] ? 'on' : '') + '">' + f[1] + '</button>').join('') + '</div>'
            + '</div>'
            + '<div class="hint-line">' + icon('info', 15) + '<span>调用 <b class="mono">GET /api/admin/orders</b> 查询，最多返回最近 100 条；用户 ID 留空表示全部用户，关键字匹配订单号、柜机编号，纯数字时同时匹配充电宝 ID。</span></div>'
            + '<div id="ordersTableWrap"><div class="skeleton" style="height:220px"></div></div>';

        const doSearch = () => {
            state.ordersUser = $('#orderUserInput').value.replace(/\D/g, '');
            state.ordersKeyword = $('#orderKeywordInput').value.trim();
            $$('.preset-row .chip').forEach(c => c.classList.toggle('on', c.dataset.uid === state.ordersUser));
            loadOrders(seq);
        };
        $('#btnOrderSearch').addEventListener('click', doSearch);
        $('#orderUserInput').addEventListener('keydown', e => {
            if (e.key === 'Enter') doSearch();
        });
        $('#orderKeywordInput').addEventListener('keydown', e => {
            if (e.key === 'Enter') doSearch();
        });
        $$('.preset-row .chip').forEach(chip => chip.addEventListener('click', () => {
            $('#orderUserInput').value = chip.dataset.uid;
            doSearch();
        }));
        $('#orderSeg').addEventListener('click', e => {
            const btn = e.target.closest('[data-filter]');
            if (!btn) return;
            state.ordersFilter = btn.dataset.filter;
            $$('#orderSeg button').forEach(b => b.classList.toggle('on', b === btn));
            renderOrdersTable();
        });

        await loadOrders(seq);
    }

    async function loadOrders(seq) {
        const wrap = $('#ordersTableWrap');
        if (!wrap) return;
        wrap.innerHTML = '<div class="skeleton" style="height:220px"></div>';
        try {
            let path = '/api/admin/orders?limit=100';
            if (state.ordersUser) path += '&userId=' + encodeURIComponent(state.ordersUser);
            if (state.ordersKeyword) path += '&keyword=' + encodeURIComponent(state.ordersKeyword);
            const [orders] = await Promise.all([
                api.get(path),
                getCabinetIndex().catch(() => null)
            ]);
            if (seq !== state.seq) return;
            state.orders = orders || [];
            renderOrdersTable();
        } catch (e) {
            if (seq !== state.seq) return;
            wrap.innerHTML = '<div class="conn-error"><b>查询失败</b><p>' + esc(e.message || '未知错误') + '</p></div>';
        }
    }

    function renderOrdersTable() {
        const wrap = $('#ordersTableWrap');
        if (!wrap) return;
        const list = (state.orders || []).filter(o => {
            if (state.ordersFilter === 'ACTIVE') return o.status === 'RENTING' || o.status === 'WAIT_RETURN';
            if (state.ordersFilter === 'FINISHED') return o.status === 'FINISHED';
            if (state.ordersFilter === 'CLOSED') return o.status === 'CLOSED';
            return true;
        });
        if (!list.length) {
            const scope = (state.ordersUser ? '用户 ' + esc(state.ordersUser) : '全部用户')
                + (state.ordersKeyword ? ' · 关键字「' + esc(state.ordersKeyword) + '」' : '');
            wrap.innerHTML = '<div class="panel">' + emptyState('orders', '没有符合条件的订单',
                (state.orders || []).length ? '切换上方状态筛选看看' : '查询范围：' + scope + '，可以换个条件再试') + '</div>';
            return;
        }
        wrap.innerHTML = '<div class="table-wrap"><table class="tbl"><thead><tr>'
            + '<th>订单号</th><th>用户</th><th>充电宝</th><th>借出</th><th>归还</th><th>状态</th><th>金额</th><th>借出时间</th><th></th>'
            + '</tr></thead><tbody>' + list.map(o => {
                const active = o.status === 'RENTING' || o.status === 'WAIT_RETURN';
                const amount = active
                    ? '<span class="num">预估 ¥' + fmtMoney(calcFee(o.startTime, new Date())) + '</span>'
                    : '<span class="num">¥' + fmtMoney(o.amount) + '</span>';
                const inCell = o.inCabinetNo
                    ? esc(o.inCabinetNo) + ' · ' + esc(o.inSlotNo) + ' 号槽<span class="cell-sub">' + esc(cabinetName(o.inCabinetNo)) + '</span>'
                    : '—';
                return '<tr>'
                    + '<td><span class="mono" style="font-size:12px">' + esc(o.orderNo) + '</span></td>'
                    + '<td class="num">' + esc(o.userId) + '</td>'
                    + '<td class="mono">' + esc(o.baoId) + '</td>'
                    + '<td>' + esc(o.outCabinetNo) + ' · ' + esc(o.outSlotNo) + ' 号槽<span class="cell-sub">' + esc(cabinetName(o.outCabinetNo)) + '</span></td>'
                    + '<td>' + inCell + '</td>'
                    + '<td>' + orderBadge(o.status) + '</td>'
                    + '<td>' + amount + '</td>'
                    + '<td>' + esc(fmtDateTime(o.startTime)) + '</td>'
                    + '<td><button class="btn btn-outline btn-sm" type="button" data-order="' + esc(o.orderNo) + '">详情</button></td>'
                    + '</tr>';
            }).join('') + '</tbody></table></div>';

        $$('[data-order]', wrap).forEach(btn => btn.addEventListener('click', () => openOrderDetail(btn.dataset.order)));
    }

    function openOrderDetail(orderNo) {
        const o = (state.orders || []).find(x => x.orderNo === orderNo);
        if (!o) return;
        const original = calcFee(o.startTime, o.endTime || new Date());
        const discount = Math.max(0, Math.round((original - Number(o.amount || 0)) * 100) / 100);
        const finished = o.status === 'FINISHED' || o.status === 'CLOSED';
        const rows = [
            ['订单号', '<span class="mono" style="font-size:12px">' + esc(o.orderNo) + '</span>'],
            ['状态', orderBadge(o.status)],
            ['用户 ID', esc(o.userId)],
            ['充电宝', '<span class="mono">' + esc(o.baoId) + '</span>'],
            ['借出柜机', esc(cabinetName(o.outCabinetNo)) + '（' + esc(o.outCabinetNo) + ' · ' + esc(o.outSlotNo) + ' 号槽）'],
            ['归还柜机', o.inCabinetNo ? esc(cabinetName(o.inCabinetNo)) + '（' + esc(o.inCabinetNo) + ' · ' + esc(o.inSlotNo) + ' 号槽）' : '—'],
            ['开始时间', esc(fmtDateTime(o.startTime))],
            ['结束时间', o.endTime ? esc(fmtDateTime(o.endTime)) : '—'],
            ['优惠券记录', o.couponRecordId ? '#' + esc(o.couponRecordId) : '未使用'],
            ['关闭方式', o.closeType ? esc(CLOSE_TYPE[o.closeType] || o.closeType) : '—'],
            ['最后心跳', esc(fmtDateTime(o.lastHeartbeat))]
        ];
        const html = (finished
            ? '<div class="fee-box" style="margin-top:0;margin-bottom:14px">'
            + '<div class="kv"><span>租借时长</span><b>' + fmtDuration((toDate(o.endTime) || new Date()) - toDate(o.startTime)) + '</b></div>'
            + '<div class="kv"><span>按时长计算</span><b>¥' + fmtMoney(original) + '</b></div>'
            + (discount > 0 ? '<div class="kv"><span>时长券抵扣</span><b class="cut">-¥' + fmtMoney(discount) + '</b></div>' : '')
            + '<div class="kv total"><span>' + (o.status === 'FINISHED' ? '实付金额' : '订单金额') + '</span><b><small>¥</small>' + fmtMoney(o.amount) + '</b></div></div>'
            : '')
            + adminTimeline(o)
            + '<div style="margin-top:14px">' + rows.map(r => '<div class="kv"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>').join('') + '</div>'
            + '<div class="modal-actions"><button class="btn btn-outline btn-block" type="button" data-act="close">关闭</button></div>';
        openModal({
            title: '订单详情',
            html,
            onMount(modal, close) {
                modal.classList.add('wide');
                $('[data-act="close"]', modal).addEventListener('click', close);
            }
        });
    }

    /* ======================= 优惠券管理 ======================= */
    async function renderCouponsPage(seq, content) {
        const [coupons, stats] = await Promise.all([api.get('/api/coupon/list'), api.get('/api/admin/stats')]);
        if (seq !== state.seq) return;
        state.coupons = coupons || [];
        state.stats = stats;
        renderCouponsView(content);
    }

    function renderCouponsView(content) {
        const s = state.stats || {};
        const list = state.coupons || [];
        const onlineCount = list.filter(c => Number(c.status) === 1).length;
        content.innerHTML =
            '<div class="toolbar">'
            + '<button class="btn btn-primary btn-sm" id="btnCreateCoupon" type="button">' + icon('gift', 14) + ' 新建券活动</button>'
            + '<div class="spacer"></div>'
            + '<span class="updated">共 ' + list.length + ' 个活动 · 生效中 ' + onlineCount + ' 个</span>'
            + '</div>'
            + '<div class="panel"><div class="panel-head"><h3>' + icon('chart', 16) + ' 领取概览</h3><span class="ph-sub">来自 /api/admin/stats</span></div>'
            + '<div class="panel-body"><div class="coupon-sum" style="margin-top:0">'
            + '<div class="cs-item"><span>已领取</span><b class="num">' + (s.couponClaimed || 0) + '</b></div>'
            + '<div class="cs-item"><span>未使用</span><b class="num" style="color:var(--green)">' + (s.couponUnused || 0) + '</b></div>'
            + '<div class="cs-item"><span>锁定中</span><b class="num" style="color:var(--amber)">' + (s.couponLocked || 0) + '</b></div>'
            + '<div class="cs-item"><span>已使用</span><b class="num" style="color:var(--muted)">' + (s.couponUsed || 0) + '</b></div>'
            + '</div></div></div>'
            + (list.length
                ? '<div class="coupon-grid">' + list.map(c => {
                    const total = Number(c.totalStock || 0);
                    const remain = Number(c.remainStock || 0);
                    const pct = total > 0 ? Math.max(0, Math.min(100, remain * 100 / total)) : 0;
                    const on = Number(c.status) === 1;
                    return '<div class="coupon-admin">'
                        + '<div class="ca-head"><div><h3>' + esc(c.name) + '</h3><div class="ca-id">COUPON #' + esc(c.id) + ' · 每人限领 1 张</div></div>'
                        + '<span class="badge ' + (on ? 'badge-green' : 'badge-gray') + '">' + (on ? '生效中' : '已下线') + '</span></div>'
                        + '<div class="ca-metrics">'
                        + '<div class="ca-metric"><span>剩余库存</span><b class="num">' + remain + '</b></div>'
                        + '<div class="ca-metric"><span>总库存</span><b class="num">' + total + '</b></div>'
                        + '<div class="ca-metric"><span>抵扣面额</span><b class="num"><small>¥</small>' + fmtMoney(c.discountAmount) + '</b></div>'
                        + '<div class="ca-metric"><span>有效时长</span><b class="num">' + esc(c.validHours) + '<small>小时</small></b></div>'
                        + '</div>'
                        + '<div class="ca-progress"><div class="bar"><i style="width:' + pct + '%"></i></div><span class="num">' + remain + ' / ' + total + '</span></div>'
                        + '<div class="ca-window">活动时间：' + esc(fmtDateTime(c.beginTime)) + ' 至 ' + esc(fmtDateTime(c.endTime)) + '</div>'
                        + '<div class="ca-actions">'
                        + '<button class="btn btn-outline btn-sm" type="button" data-toggle="' + c.id + '" data-next="' + (on ? 0 : 1) + '">'
                        + icon(on ? 'close' : 'check', 14) + (on ? ' 下架活动' : ' 上架活动') + '</button>'
                        + '<button class="btn btn-ghost btn-sm" type="button" data-reset="' + c.id + '">' + icon('refresh', 14) + ' 复位库存</button>'
                        + '</div>'
                        + '</div>';
                }).join('') + '</div>'
                : '<div class="panel">' + emptyState('ticket', '暂无优惠券活动', '点击上方「新建券活动」创建第一张时长券') + '</div>')
            + '<div class="panel" style="margin-top:14px"><div class="panel-head"><h3>' + icon('clock', 16) + ' 过期券清理</h3></div>'
            + '<div class="panel-body"><p class="mini-note" style="margin-top:0">把超过 <b>expireAt</b> 且仍为 UNUSED 的券批量标记为 EXPIRED（接口 <b class="mono">POST /api/admin/coupon/expire</b>）。</p>'
            + '<div class="form-actions"><button class="btn btn-outline btn-sm" type="button" data-act="expire">' + icon('clock', 14) + ' 清理过期券</button></div></div></div>';

        const createBtn = $('#btnCreateCoupon', content);
        if (createBtn) createBtn.addEventListener('click', openCreateCouponModal);

        $$('[data-toggle]', content).forEach(btn => btn.addEventListener('click', async () => {
            const c = list.find(x => String(x.id) === String(btn.dataset.toggle));
            if (!c) return;
            const next = Number(btn.dataset.next);
            const ok = await confirmDialog({
                title: next === 1 ? '上架券活动' : '下架券活动',
                message: next === 1
                    ? '上架后用户可以在领券中心领取「' + c.name + '」。'
                    : '下架后用户不能再领取「' + c.name + '」，已领取的券不受影响，可以继续使用。',
                confirmText: next === 1 ? '确认上架' : '确认下架'
            });
            if (!ok) return;
            const res = await execAction(next === 1 ? '上架活动' : '下架活动',
                () => api.post('/api/admin/coupon/status?couponId=' + encodeURIComponent(c.id) + '&status=' + next),
                r => '券 #' + r.couponId + (Number(r.status) === 1 ? ' 已上架' : ' 已下架'), btn);
            if (res && state.route === 'coupons') render();
        }));

        $$('[data-reset]', content).forEach(btn => btn.addEventListener('click', () => {
            const c = list.find(x => String(x.id) === String(btn.dataset.reset));
            if (c) openResetModal(c);
        }));
        $$('[data-act="expire"]', content).forEach(btn => btn.addEventListener('click', async () => {
            const res = await runAction('expire', btn);
            if (res && state.route === 'coupons') render();
        }));
    }

    function openCreateCouponModal() {
        openModal({
            title: '新建券活动',
            html: '<div class="form-grid">'
                + '<div class="field full"><label>活动名称</label><input class="input" id="ccName" maxlength="30" placeholder="例如：周末骑行券 3 元"></div>'
                + '<div class="field"><label>抵扣面额（元）</label><input class="input num" id="ccAmount" inputmode="decimal" value="2"></div>'
                + '<div class="field"><label>总库存（张）</label><input class="input num" id="ccStock" inputmode="numeric" value="1000"></div>'
                + '<div class="field"><label>领取后有效时长（小时）</label><input class="input num" id="ccHours" inputmode="numeric" value="720"></div>'
                + '<div class="field"><label>活动持续天数</label><input class="input num" id="ccDays" inputmode="numeric" value="30"></div>'
                + '</div>'
                + '<p class="sheet-note">新建后立即上架并预热 Redis 库存；活动从当前时间开始计算，每个用户限领 1 张。</p>'
                + '<div class="modal-actions"><button class="btn btn-outline" type="button" data-act="cancel">取消</button>'
                + '<button class="btn btn-primary" type="button" data-act="ok">创建活动</button></div>',
            onMount(modal, close) {
                $('[data-act="cancel"]', modal).addEventListener('click', close);
                $('[data-act="ok"]', modal).addEventListener('click', async () => {
                    const name = $('#ccName', modal).value.trim();
                    const amount = Number($('#ccAmount', modal).value);
                    const stock = Number($('#ccStock', modal).value);
                    const hours = Number($('#ccHours', modal).value);
                    const days = Number($('#ccDays', modal).value);
                    if (!name) {
                        toast('请输入活动名称', 'warn');
                        return;
                    }
                    if (!(amount >= 0.01 && amount <= 20)) {
                        toast('抵扣面额需在 0.01 ~ 20 元之间', 'warn');
                        return;
                    }
                    if (!Number.isInteger(stock) || stock < 1 || stock > 100000) {
                        toast('总库存需为 1 ~ 100000 的整数', 'warn');
                        return;
                    }
                    if (!Number.isInteger(hours) || hours < 1 || hours > 2160) {
                        toast('有效时长需为 1 ~ 2160 的整数小时', 'warn');
                        return;
                    }
                    if (!Number.isInteger(days) || days < 1 || days > 365) {
                        toast('活动天数需为 1 ~ 365 的整数', 'warn');
                        return;
                    }
                    const okBtn = $('[data-act="ok"]', modal);
                    const res = await execAction('新建券活动',
                        () => api.post('/api/admin/coupon/create', {
                            name,
                            discountAmount: amount,
                            totalStock: stock,
                            validHours: hours,
                            validDays: days
                        }),
                        r => '已创建「' + r.name + '」（#' + r.id + '），库存 ' + r.totalStock + ' 张', okBtn);
                    if (res) {
                        close();
                        if (state.route === 'coupons') render();
                    }
                });
            }
        });
    }

    function openResetModal(c) {
        openModal({
            title: '复位库存 · ' + c.name,
            html: '<div class="hint-line" style="background:var(--red-soft);color:var(--red);margin-bottom:12px">' + icon('alert', 15)
                + '<span>复位会清空该券的全部领取记录、重置库存并删除 Redis 前置缓存，仅用于压测或演示复位。</span></div>'
                + '<div class="field"><label>复位后的库存</label><input class="input num" id="resetStock" inputmode="numeric" value="' + esc(c.totalStock || 1000) + '"></div>'
                + '<div class="modal-actions"><button class="btn btn-outline" type="button" data-act="cancel">取消</button>'
                + '<button class="btn btn-danger" type="button" data-act="ok">确认复位</button></div>',
            onMount(modal, close) {
                $('[data-act="cancel"]', modal).addEventListener('click', close);
                $('[data-act="ok"]', modal).addEventListener('click', async () => {
                    const stock = Number($('#resetStock', modal).value);
                    if (!Number.isInteger(stock) || stock < 0) {
                        toast('请输入非负整数库存', 'warn');
                        return;
                    }
                    const okBtn = $('[data-act="ok"]', modal);
                    const res = await execAction('复位库存',
                        () => api.post('/api/admin/coupon/reset?couponId=' + encodeURIComponent(c.id) + '&stock=' + stock),
                        r => '券 #' + r.couponId + ' 库存复位为 ' + r.stock + '，清除领取记录 ' + r.removedRecords + ' 条', okBtn);
                    if (res) {
                        close();
                        if (state.route === 'coupons') render();
                    }
                });
            }
        });
    }

    /* ======================= 兜底对账 ======================= */
    async function renderReconcilePage(seq, content) {
        const s = await api.get('/api/admin/stats');
        if (seq !== state.seq) return;
        state.stats = s;
        renderReconcileView(content);
    }

    function renderReconcileView(content) {
        const s = state.stats || {};
        const kpis = [
            {label: '卡单订单', val: s.stuckOrders, color: Number(s.stuckOrders) > 0 ? 'var(--red)' : 'var(--green)', soft: 'var(--amber-soft)', icon: 'alert', sub: '超过 <b>' + s.stuckMinutes + '</b> 分钟无心跳'},
            {label: '卡单率', val: s.stuckRate + '%', color: 'var(--amber)', soft: 'var(--amber-soft)', icon: 'chart', sub: '卡单订单 / 累计订单'},
            {label: '对账自动结单', val: s.reconcileAuto, color: 'var(--green)', soft: 'var(--green-soft)', icon: 'shield', sub: 'DEVICE_HAS_BAO / SLOT_MISMATCH 自动处理'},
            {label: '对账转人工', val: s.reconcileManual, color: 'var(--violet)', soft: 'var(--violet-soft)', icon: 'user', sub: '需人工核实的差异'}
        ];
        content.innerHTML =
            '<div class="kpi-grid">' + kpis.map(k =>
                '<div class="kpi" style="--kpi-color:' + k.color + ';--kpi-soft:' + k.soft + '">'
                + '<div class="kpi-top"><span class="kpi-label">' + k.label + '</span><span class="kpi-ico">' + icon(k.icon, 18) + '</span></div>'
                + '<div class="kpi-val num">' + k.val + '</div><div class="kpi-sub">' + k.sub + '</div></div>').join('') + '</div>'

            + '<div class="action-grid">'
            + '<div class="action-card amber"><div class="ac-ico">' + icon('clock', 22) + '</div><h3>超时关单</h3>'
            + '<div class="ac-path">POST /api/admin/close-orders</div>'
            + '<p>扫描 RENTING / WAIT_RETURN 且超过阈值无心跳的订单，统一置为 CLOSED：充电宝转为「待核对」，已锁定的时长券自动退回。</p>'
            + '<button class="btn btn-primary btn-block" type="button" data-act="close">' + icon('play', 15) + ' 执行超时关单</button></div>'

            + '<div class="action-card"><div class="ac-ico">' + icon('shield', 22) + '</div><h3>快照对账</h3>'
            + '<div class="ac-path">POST /api/admin/reconcile</div>'
            + '<p>以柜机最新快照为准核对本地槽位：DEVICE_HAS_BAO 自动结单，DEVICE_SLOT_EMPTY 转人工核对，SLOT_MISMATCH 自动修正或转人工，并留痕到 reconcile_log。</p>'
            + '<button class="btn btn-primary btn-block" type="button" data-act="reconcile">' + icon('play', 15) + ' 执行快照对账</button></div>'

            + '<div class="action-card blue"><div class="ac-ico">' + icon('refresh', 22) + '</div><h3>重建缓存</h3>'
            + '<div class="ac-path">POST /api/admin/cache/rebuild</div>'
            + '<p>重建柜机 GEO 地理索引（cab:geo）与全部柜机的槽位占用表（cab:slots:*）。Redis 数据丢失或压测复位后使用。</p>'
            + '<button class="btn btn-primary btn-block" type="button" data-act="rebuild">' + icon('play', 15) + ' 重建缓存</button></div>'
            + '</div>'

            + '<div class="toolbar" style="margin-top:14px">'
            + '<div class="hint-line" style="margin:0;flex:1">' + icon('info', 15) + '<span>典型顺序：先「超时关单」再「快照对账」，最后「重建缓存」把 Redis 槽位与数据库对齐。</span></div>'
            + '<button class="btn btn-dark btn-sm" id="btnRunAll" type="button">' + icon('bolt', 15) + ' 按顺序全部执行</button>'
            + '</div>'

            + '<div class="two-col even">'
            + '<div class="panel result-panel" style="margin-top:0"><div class="panel-head"><h3>' + icon('doc', 16) + ' 最近一次执行结果</h3></div>'
            + '<div class="panel-body" id="resultBody">' + resultHtml() + '</div></div>'
            + '<div class="panel result-panel" style="margin-top:0"><div class="panel-head"><h3>' + icon('clock', 16) + ' 操作日志</h3><span class="ph-sub">本次会话</span></div>'
            + '<div class="panel-body"><div class="log-list" id="logList">' + logHtml() + '</div></div></div>'
            + '</div>';

        const refreshAfterAction = async () => {
            try {
                state.stats = await api.get('/api/admin/stats');
            } catch (e) {
                /* 忽略统计刷新失败，保留上次结果 */
            }
            if (state.route === 'reconcile') renderReconcileView(content);
        };

        $$('.action-card [data-act]', content).forEach(btn => btn.addEventListener('click', async () => {
            const res = await runAction(btn.dataset.act, btn);
            if (res) refreshAfterAction();
        }));

        $('#btnRunAll').addEventListener('click', async function () {
            if (state.busy) return;
            const btn = this;
            btn.disabled = true;
            btn.innerHTML = '<span class="spinner" style="width:14px;height:14px"></span> 执行中';
            for (const kind of ['close', 'reconcile', 'rebuild']) {
                await runAction(kind, null);
            }
            await refreshAfterAction();
        });
    }

    /* ======================= 柜机模拟 ======================= */
    async function renderMockPage(seq, content) {
        const index = await getCabinetIndex().catch(() => null);
        if (seq !== state.seq) return;
        const cabs = index ? Object.values(index).sort((a, b) => a.cabinetNo.localeCompare(b.cabinetNo)) : [];
        const options = cabs.map(c => '<option value="' + esc(c.cabinetNo) + '">' + esc(c.cabinetNo) + ' · ' + esc(c.name) + '</option>').join('');

        content.innerHTML =
            '<div class="hint-line">' + icon('info', 15) + '<span>本页直接调用 <b class="mono">/api/mock/cabinet/**</b> 模拟柜机侧行为：心跳、单槽 / 全量快照上报、还宝回调，用于演示兜底对账与故障注入。</span></div>'
            + '<div class="mock-grid">'
            + '<div class="panel"><div class="panel-head"><h3>' + icon('cabinet', 16) + ' 柜机上报</h3><span class="ph-sub">/api/mock/cabinet/{no}/*</span></div>'
            + '<div class="panel-body"><div class="form-grid">'
            + '<div class="field"><label>柜机</label><select class="select" id="mockCab">' + options + '</select></div>'
            + '<div class="field"><label>槽位号（0-11）</label><input class="input num" id="mockSlot" inputmode="numeric" value="0"></div>'
            + '<div class="field full"><label>充电宝 ID（留空表示空槽）</label><input class="input num" id="mockBao" inputmode="numeric" placeholder="例如 1001"></div>'
            + '</div>'
            + '<div class="form-actions">'
            + '<button class="btn btn-primary btn-sm" id="btnSlotReport" type="button">上报单槽</button>'
            + '<button class="btn btn-outline btn-sm" id="btnHeartbeat" type="button">上报心跳</button>'
            + '<button class="btn btn-outline btn-sm" id="btnSnapshot" type="button">上报全量快照</button>'
            + '</div>'
            + '<p class="sheet-note">「上报全量快照」会读取该柜机当前槽位明细并整体上报，供「快照对账」使用。</p>'
            + '</div></div>'

            + '<div class="panel"><div class="panel-head"><h3>' + icon('plug', 16) + ' 还宝回调模拟</h3><span class="ph-sub">/api/mock/cabinet/return-callback</span></div>'
            + '<div class="panel-body"><div class="form-grid">'
            + '<div class="field full"><label>订单号</label><input class="input mono" id="cbOrderNo" placeholder="R2026..."></div>'
            + '<div class="field"><label>柜机</label><select class="select" id="cbCab">' + options + '</select></div>'
            + '<div class="field"><label>槽位号（可空）</label><input class="input num" id="cbSlot" inputmode="numeric" placeholder="留空按订单已分配槽位"></div>'
            + '<div class="field full"><label>充电宝 ID（可空）</label><input class="input num" id="cbBao" inputmode="numeric" placeholder="回调被丢弃时用于上报槽位"></div>'
            + '</div>'
            + '<div class="form-actions"><button class="btn btn-primary btn-sm" id="btnCallback" type="button">发送还宝回调</button></div>'
            + '<p class="sheet-note">故障注入由后端 <b class="mono">application.yml</b> 的 <b class="mono">powerbank.mock.drop-rate</b> 控制（默认 0）。设为 0.3 重启后，约 30% 回调被丢弃，订单停在 WAIT_RETURN，可到「兜底对账」体验自动结单。</p>'
            + '</div></div>'
            + '</div>'

            + '<div class="panel result-panel"><div class="panel-head"><h3>' + icon('doc', 16) + ' 最近一次执行结果</h3></div>'
            + '<div class="panel-body" id="mockResult">' + resultHtml() + '</div></div>';

        const showResult = () => {
            const box = $('#mockResult');
            if (box) box.innerHTML = resultHtml();
        };

        $('#btnSlotReport').addEventListener('click', async function () {
            const no = $('#mockCab').value;
            const slot = Number($('#mockSlot').value);
            const baoRaw = $('#mockBao').value.trim();
            if (!Number.isInteger(slot) || slot < 0) {
                toast('槽位号需为非负整数', 'warn');
                return;
            }
            const res = await execAction('上报单槽', () => api.post('/api/mock/cabinet/' + encodeURIComponent(no) + '/slot-report', {
                slotNo: slot,
                baoId: baoRaw ? Number(baoRaw) : null
            }), r => '柜机 ' + no + ' 已上报单槽（reported=' + r.reported + '）', this);
            showResult();
            if (res) toast('已上报：' + no + ' 槽位 ' + slot + (baoRaw ? ' · 充电宝 ' + baoRaw : ' · 空槽'), 'ok');
        });

        $('#btnHeartbeat').addEventListener('click', async function () {
            const no = $('#mockCab').value;
            const res = await execAction('上报心跳', () => api.post('/api/mock/cabinet/' + encodeURIComponent(no) + '/heartbeat'),
                r => '柜机 ' + r.cabinetNo + ' 心跳时间已更新', this);
            showResult();
            if (res) toast('心跳已上报：' + no, 'ok');
        });

        $('#btnSnapshot').addEventListener('click', async function () {
            const no = $('#mockCab').value;
            const btn = this;
            if (state.busy) return;
            state.busy = true;
            btn.disabled = true;
            try {
                const d = await api.get('/api/cabinet/' + encodeURIComponent(no));
                const slots = d.slots.map(s => ({slotNo: s.slotNo, baoId: s.baoId}));
                const res = await api.post('/api/mock/cabinet/' + encodeURIComponent(no) + '/snapshot', {slots});
                const msg = '已上报 ' + res.reported + ' 个槽位';
                state.lastResult = {label: '上报全量快照', ok: true, res, msg, at: new Date()};
                addLog('上报全量快照', true, msg);
                toast('全量快照：' + msg, 'ok', 3000);
            } catch (e) {
                state.lastResult = {label: '上报全量快照', ok: false, res: {code: e.code, message: e.message}, msg: e.message, at: new Date()};
                addLog('上报全量快照', false, e.message || '失败');
                toast('上报全量快照失败：' + (e.message || '未知错误'), 'err');
            } finally {
                state.busy = false;
                btn.disabled = false;
                showResult();
            }
        });

        $('#btnCallback').addEventListener('click', async function () {
            const orderNo = $('#cbOrderNo').value.trim();
            const cabinetNo = $('#cbCab').value;
            const slotRaw = $('#cbSlot').value.trim();
            const baoRaw = $('#cbBao').value.trim();
            if (!orderNo) {
                toast('请输入订单号', 'warn');
                return;
            }
            const body = {
                orderNo,
                cabinetNo,
                slotNo: slotRaw ? Number(slotRaw) : null,
                baoId: baoRaw ? Number(baoRaw) : null
            };
            const res = await execAction('还宝回调', () => api.post('/api/mock/cabinet/return-callback', body),
                r => r.dropped ? 'dropped=true：回调被故障注入丢弃，订单停在 WAIT_RETURN' : 'dropped=false：订单已结单，状态 ' + (r.ticket && r.ticket.status), this);
            showResult();
            if (res && res.dropped) toast('回调被丢弃（dropped=true），订单会停在「待归还确认」', 'warn', 3200);
        });
    }

    /* ======================= 启动 ======================= */
    function init() {
        $$('[data-icon]').forEach(el => {
            el.innerHTML = icon(el.dataset.icon, Number(el.dataset.size || 18));
        });
        $('#btnRefresh').addEventListener('click', () => render());
        $$('#sideNav a').forEach(a => a.addEventListener('click', () => {
            if (a.getAttribute('href') === '#' + state.route) render();
        }));
        window.addEventListener('hashchange', render);
        render();
    }

    init();
})();
