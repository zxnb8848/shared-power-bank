import { FEE } from './constants'

export function toDate(value) {
    if (!value) return null
    if (value instanceof Date) return value
    if (typeof value === 'number') return new Date(value)
    const d = new Date(String(value).replace(' ', 'T'))
    return isNaN(d.getTime()) ? null : d
}

const pad2 = n => String(n).padStart(2, '0')

export function fmtDateTime(value) {
    const d = toDate(value)
    if (!d) return '—'
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes())
}

export function fmtTime(value) {
    const d = toDate(value)
    if (!d) return '—'
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes())
}

export function fmtDate(value) {
    const d = toDate(value)
    if (!d) return '—'
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes())
}

export function fmtMoney(n) {
    const v = Number(n || 0)
    return (Math.round(v * 100) / 100).toFixed(2)
}

export function fmtDistance(m) {
    const v = Number(m || 0)
    if (v < 1000) return Math.max(1, Math.round(v)) + ' m'
    return (v / 1000).toFixed(1) + ' km'
}

export function fmtDuration(ms) {
    if (ms < 0) ms = 0
    const totalMin = Math.floor(ms / 60000)
    const h = Math.floor(totalMin / 60)
    const m = totalMin % 60
    if (h > 0) return h + ' 小时 ' + m + ' 分'
    if (m > 0) return m + ' 分钟'
    return '不足 1 分钟'
}

export function fmtHMS(ms) {
    if (ms < 0) ms = 0
    const total = Math.floor(ms / 1000)
    const h = Math.floor(total / 3600)
    const m = Math.floor((total % 3600) / 60)
    const s = total % 60
    return pad2(h) + ':' + pad2(m) + ':' + pad2(s)
}

export function timeAgo(value) {
    const d = toDate(value)
    if (!d) return '—'
    const diff = Date.now() - d.getTime()
    if (diff < 60000) return '刚刚'
    if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前'
    if (diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前'
    return Math.floor(diff / 86400000) + ' 天前'
}

/** 与后端 FeeCalculator 同一口径：30 分钟内 2 元，之后每满 30 分钟 +1.5 元，封顶 20 元 */
export function calcFee(start, end) {
    const s = toDate(start)
    if (!s) return 0
    let e = end ? toDate(end) : new Date()
    if (!e || e < s) e = s
    const minutes = Math.floor((e.getTime() - s.getTime()) / 60000)
    let amount = FEE.baseAmount
    if (minutes > FEE.baseMinutes) {
        const steps = Math.ceil((minutes - FEE.baseMinutes) / FEE.stepMinutes)
        amount += FEE.stepAmount * steps
    }
    return Math.round(Math.min(amount, FEE.maxAmount) * 100) / 100
}

export function shortDay(v) {
    const d = toDate(v)
    return d ? (d.getMonth() + 1) + '.' + d.getDate() : '—'
}

export function couponAmt(c) {
    const n = Number((c && c.discountAmount) || 0)
    return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100)
}

export function isActiveOrder(o) {
    return !!o && (o.status === 'RENTING' || o.status === 'WAIT_RETURN')
}

export function distanceM(lng1, lat1, lng2, lat2) {
    const R = 6371000
    const rad = d => d * Math.PI / 180
    const dLat = rad(lat2 - lat1)
    const dLng = rad(lng2 - lng1)
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2
    return 2 * R * Math.asin(Math.sqrt(a))
}

export function isOnline(hb) {
    const d = toDate(hb)
    return !!d && (Date.now() - d.getTime() < 10 * 60 * 1000)
}
