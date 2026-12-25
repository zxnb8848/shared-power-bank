/* ==========================================================================
   共享充电宝 · 公共脚本：API 封装、格式化、图标、Toast、弹层
   用户端（index.html）与运营后台（admin.html）共用
   ========================================================================== */
(function (global) {
    'use strict';

    /* ---------------- 基础常量 ---------------- */
    const API_ORIGIN = 'http://localhost:8080';
    // 由后端 8080 直接托管时走同源；由 IDE 预览 / file:// 打开时指向本机 8080（后端已放行 CORS）
    const BASE = /^https?:$/.test(location.protocol) && location.port === '8080' ? '' : API_ORIGIN;

    // 与后端 powerbank.fee 配置保持一致（application.yml）
    const FEE = {baseAmount: 2, baseMinutes: 30, stepAmount: 1.5, stepMinutes: 30, maxAmount: 20};
    const CITY_CENTER = {lng: 116.4612, lat: 39.9085, name: '北京 · 国贸'};

    const ORDER_STATUS = {
        RENTING: {label: '租借中', cls: 'badge-blue'},
        WAIT_RETURN: {label: '待归还确认', cls: 'badge-amber'},
        FINISHED: {label: '已完成', cls: 'badge-green'},
        CLOSED: {label: '已关闭', cls: 'badge-gray'}
    };
    const CLOSE_TYPE = {USER: '用户归还', AUTO: '超时关单', RECON: '对账结单', MANUAL: '人工处理'};
    const COUPON_STATUS = {
        UNUSED: {label: '可使用', cls: 'badge-green'},
        LOCKED: {label: '租借中锁定', cls: 'badge-amber'},
        USED: {label: '已使用', cls: 'badge-gray'},
        EXPIRED: {label: '已过期', cls: 'badge-gray'}
    };
    const PB_STATUS = {0: '在柜', 1: '借出中', 2: '待核对'};

    /* ---------------- 图标（线性 SVG） ---------------- */
    const PATHS = {
        home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/>',
        orders: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
        ticket: '<path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z"/><path d="M14.5 7v10" stroke-dasharray="2 2.4"/>',
        user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
        back: '<path d="M15 5l-7 7 7 7"/>',
        right: '<path d="M9 5l7 7-7 7"/>',
        bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
        pin: '<path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/>',
        refresh: '<path d="M20 11a8 8 0 0 0-14.3-4.2L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.3 4.2L20 16"/><path d="M20 20v-4h-4"/>',
        cabinet: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M9 6.5h6M9 10.5h6M9 14.5h3"/><circle cx="15.6" cy="17.4" r="1"/>',
        check: '<path d="M4.5 12.5l5 5 10-11"/>',
        close: '<path d="M6 6l12 12M18 6 6 18"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
        shield: '<path d="M12 3l8 3v6c0 4.6-3.2 8.2-8 9-4.8-.8-8-4.4-8-9V6z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
        chart: '<path d="M4 20V11M10 20V4M16 20v-6M2.5 20h19"/>',
        server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
        database: '<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/><path d="M4 11.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
        tool: '<path d="M14.7 6.3a4.2 4.2 0 0 0 5.6 5.6l-8.8 8.8a2.2 2.2 0 0 1-3.1-3.1z"/><path d="M14.7 6.3 17 4l3 3-2.3 2.3"/>',
        link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
        alert: '<path d="M12 3 2.5 20h19z"/><path d="M12 10v4M12 17.2h.01"/>',
        arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
        wallet: '<path d="M3 7a2 2 0 0 1 2-2h12v4"/><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M16.5 13.5h.01"/>',
        gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13"/><path d="M12 8c-2-4-6-4-6-1.5S9 8 12 8zM12 8c2-4 6-4 6-1.5S15 8 12 8z"/>',
        map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
        list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
        battery: '<rect x="2.5" y="7.5" width="16" height="9" rx="2"/><path d="M21.5 10.5v3"/>',
        plug: '<path d="M9 3v5M15 3v5"/><path d="M6 8h12v3a6 6 0 0 1-12 0z"/><path d="M12 17v4"/>',
        info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
        search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
        swap: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
        play: '<path d="M7 4.5v15l12-7.5z"/>',
        spark: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
        settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
        doc: '<path d="M6 2.5h8l4 4V21.5H6z"/><path d="M14 2.5v4h4M9 12h6M9 16h6"/>'
    };

    function icon(name, size) {
        const s = size || 18;
        return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" '
            + 'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
            + (PATHS[name] || '') + '</svg>';
    }

    /* ---------------- 基础工具 ---------------- */
    const $ = (sel, root) => (root || document).querySelector(sel);
    const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

    function esc(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function toDate(value) {
        if (!value) return null;
        if (value instanceof Date) return value;
        if (typeof value === 'number') return new Date(value);
        const d = new Date(String(value).replace(' ', 'T'));
        return isNaN(d.getTime()) ? null : d;
    }

    const pad2 = n => String(n).padStart(2, '0');

    function fmtDateTime(value) {
        const d = toDate(value);
        if (!d) return '—';
        return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' '
            + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }

    function fmtTime(value) {
        const d = toDate(value);
        if (!d) return '—';
        return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }

    function fmtDate(value) {
        const d = toDate(value);
        if (!d) return '—';
        return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }

    function fmtMoney(n) {
        const v = Number(n || 0);
        return (Math.round(v * 100) / 100).toFixed(2);
    }

    function fmtDistance(m) {
        const v = Number(m || 0);
        if (v < 1000) return Math.max(1, Math.round(v)) + ' m';
        return (v / 1000).toFixed(1) + ' km';
    }

    function fmtDuration(ms) {
        if (ms < 0) ms = 0;
        const totalMin = Math.floor(ms / 60000);
        const h = Math.floor(totalMin / 60);
        const m = totalMin % 60;
        if (h > 0) return h + ' 小时 ' + m + ' 分';
        if (m > 0) return m + ' 分钟';
        return '不足 1 分钟';
    }

    function fmtHMS(ms) {
        if (ms < 0) ms = 0;
        const total = Math.floor(ms / 1000);
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = total % 60;
        return pad2(h) + ':' + pad2(m) + ':' + pad2(s);
    }

    function timeAgo(value) {
        const d = toDate(value);
        if (!d) return '—';
        const diff = Date.now() - d.getTime();
        if (diff < 60000) return '刚刚';
        if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
        if (diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前';
        return Math.floor(diff / 86400000) + ' 天前';
    }

    /** 与后端 FeeCalculator 同一口径：30 分钟内 2 元，之后每满 30 分钟 +1.5 元，封顶 20 元 */
    function calcFee(start, end) {
        const s = toDate(start);
        if (!s) return 0;
        let e = end ? toDate(end) : new Date();
        if (!e || e < s) e = s;
        const minutes = Math.floor((e.getTime() - s.getTime()) / 60000);
        let amount = FEE.baseAmount;
        if (minutes > FEE.baseMinutes) {
            const steps = Math.ceil((minutes - FEE.baseMinutes) / FEE.stepMinutes);
            amount += FEE.stepAmount * steps;
        }
        return Math.round(Math.min(amount, FEE.maxAmount) * 100) / 100;
    }

    function copyText(text) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => toast('已复制：' + text, 'ok')).catch(() => toast('复制失败', 'err'));
        } else {
            toast(text);
        }
    }

    /* ---------------- 请求封装 ---------------- */
    class ApiError extends Error {
        constructor(message, code) {
            super(message);
            this.name = 'ApiError';
            this.code = code;
        }
    }

    async function request(method, path, body, options) {
        const timeout = (options && options.timeout) || 12000;
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), timeout);
        try {
            const init = {method, headers: {'Content-Type': 'application/json'}, signal: ctrl.signal};
            if (body !== undefined) init.body = JSON.stringify(body);
            const res = await fetch(BASE + path, init);
            const text = await res.text();
            let json;
            try {
                json = JSON.parse(text);
            } catch (e) {
                throw new ApiError('接口返回的不是 JSON（HTTP ' + res.status + '）', res.status);
            }
            if (json.code !== 0) throw new ApiError(json.message || '请求失败', json.code);
            return json.data;
        } catch (e) {
            if (e instanceof ApiError) throw e;
            if (e.name === 'AbortError') throw new ApiError('请求超时，请确认后端服务已启动', 0);
            throw new ApiError('无法连接后端服务（' + API_ORIGIN + '），请先启动 powerbank-server', 0);
        } finally {
            clearTimeout(timer);
        }
    }

    const api = {
        base: BASE,
        origin: API_ORIGIN,
        get: (path, options) => request('GET', path, undefined, options),
        post: (path, body, options) => request('POST', path, body, options)
    };

    /* ---------------- 用户身份（本地存储） ---------------- */
    const UID_KEY = 'pb.uid';
    const DEFAULT_UID = '2001';

    function getUser() {
        const v = localStorage.getItem(UID_KEY);
        return /^\d+$/.test(v || '') ? v : DEFAULT_UID;
    }

    function setUser(uid) {
        const clean = String(uid || '').replace(/\D/g, '');
        if (!clean) return false;
        localStorage.setItem(UID_KEY, clean);
        document.dispatchEvent(new CustomEvent('pb:user-changed', {detail: clean}));
        return true;
    }

    /* ---------------- 柜机索引（编号 → 名称/坐标） ---------------- */
    let cabinetIndex = null;

    async function getCabinetIndex(force) {
        if (cabinetIndex && !force) return cabinetIndex;
        const list = await api.get('/api/cabinet/nearby?lng=' + CITY_CENTER.lng + '&lat=' + CITY_CENTER.lat
            + '&radius=50000&includeFull=true');
        const map = {};
        (list || []).forEach(c => { map[c.cabinetNo] = c; });
        cabinetIndex = map;
        return map;
    }

    function cabinetName(no) {
        if (!no) return '—';
        const c = cabinetIndex && cabinetIndex[no];
        return c ? c.name : no;
    }

    /* ---------------- Toast ---------------- */
    function toast(message, type, duration) {
        let wrap = $('.toast-wrap');
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.className = 'toast-wrap';
            document.body.appendChild(wrap);
        }
        const item = document.createElement('div');
        item.className = 'toast ' + (type || '');
        const ico = type === 'err' ? 'alert' : type === 'warn' ? 'info' : 'check';
        item.innerHTML = icon(ico, 16) + '<span>' + esc(message) + '</span>';
        wrap.appendChild(item);
        setTimeout(() => {
            item.classList.add('out');
            setTimeout(() => item.remove(), 220);
        }, duration || 2400);
    }

    /* ---------------- 弹层 ---------------- */
    let overlaySeq = 0;

    function openModal(opts) {
        const id = 'ov' + (++overlaySeq);
        const overlay = document.createElement('div');
        overlay.className = 'overlay' + (opts.sheet ? ' sheet-mode' : '');
        overlay.id = id;
        overlay.innerHTML = '<div class="modal" role="dialog" aria-modal="true">'
            + '<div class="modal-head"><h3>' + esc(opts.title || '') + '</h3>'
            + '<button class="modal-close" type="button" aria-label="关闭">' + icon('close', 16) + '</button></div>'
            + '<div class="modal-body">' + (opts.html || '') + '</div></div>';

        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        document.body.appendChild(overlay);

        let closed = false;

        function close() {
            if (closed) return;
            closed = true;
            overlay.remove();
            document.removeEventListener('keydown', onKey);
            if (!$('.overlay')) document.body.style.overflow = prevOverflow;
            if (typeof opts.onClose === 'function') opts.onClose();
        }

        function onKey(e) {
            if (e.key === 'Escape') close();
        }

        overlay.addEventListener('click', e => {
            if (e.target === overlay && opts.closable !== false) close();
        });
        $('.modal-close', overlay).addEventListener('click', close);
        document.addEventListener('keydown', onKey);

        const modal = $('.modal', overlay);
        if (typeof opts.onMount === 'function') opts.onMount(modal, close);

        return {overlay, modal, close};
    }

    function confirmDialog(opts) {
        return new Promise(resolve => {
            let decided = false;
            const done = v => {
                if (decided) return;
                decided = true;
                resolve(v);
            };
            const m = openModal({
                title: opts.title || '请确认',
                html: '<p style="font-size:14px;color:var(--ink-3);line-height:1.7">' + (opts.html || esc(opts.message || '')) + '</p>'
                    + '<div class="modal-actions">'
                    + '<button class="btn btn-outline" data-act="cancel" type="button">' + esc(opts.cancelText || '取消') + '</button>'
                    + '<button class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-act="ok" type="button">'
                    + esc(opts.confirmText || '确认') + '</button></div>',
                onClose: () => done(false)
            });
            $('[data-act="cancel"]', m.modal).addEventListener('click', () => {
                done(false);
                m.close();
            });
            $('[data-act="ok"]', m.modal).addEventListener('click', () => {
                done(true);
                m.close();
            });
        });
    }

    /* ---------------- 状态徽标 ---------------- */
    function orderBadge(status) {
        const s = ORDER_STATUS[status] || {label: status || '未知', cls: 'badge-gray'};
        return '<span class="badge ' + s.cls + '">' + esc(s.label) + '</span>';
    }

    function couponBadge(status) {
        const s = COUPON_STATUS[status] || {label: status || '未知', cls: 'badge-gray'};
        return '<span class="badge ' + s.cls + '">' + esc(s.label) + '</span>';
    }

    function emptyState(iconName, title, desc, actionHtml) {
        return '<div class="empty"><div class="empty-ico">' + icon(iconName, 30) + '</div>'
            + '<b>' + esc(title) + '</b><p>' + (desc || '') + '</p>' + (actionHtml || '') + '</div>';
    }

    function debounce(fn, wait) {
        let t;
        return function () {
            const args = arguments, ctx = this;
            clearTimeout(t);
            t = setTimeout(() => fn.apply(ctx, args), wait || 200);
        };
    }

    global.PB = {
        BASE, FEE, CITY_CENTER,
        ORDER_STATUS, CLOSE_TYPE, COUPON_STATUS, PB_STATUS,
        icon, $, $$, esc, toDate, fmtDateTime, fmtTime, fmtDate, fmtMoney, fmtDistance, fmtDuration, fmtHMS,
        timeAgo, calcFee, copyText, api, ApiError,
        getUser, setUser, getCabinetIndex, cabinetName,
        toast, openModal, confirmDialog, orderBadge, couponBadge, emptyState, debounce
    };
})(window);
