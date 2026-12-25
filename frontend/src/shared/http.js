import axios from 'axios'

export const API_ORIGIN = 'http://localhost:8080'
// 由后端 8080 直接托管时走同源；由 Vite 开发服务器（5173 代理）或其它端口打开时指向本机 8080（后端已放行 CORS）
export const BASE = /^https?:$/.test(location.protocol) && location.port === '8080' ? '' : ''

export class ApiError extends Error {
    constructor(message, code) {
        super(message)
        this.name = 'ApiError'
        this.code = code
    }
}

const instance = axios.create({
    baseURL: BASE,
    timeout: 12000,
    headers: { 'Content-Type': 'application/json' }
})

// 统一拆包 ApiResult{code,message,data}：code !== 0 视为业务错误
instance.interceptors.response.use(
    res => {
        const json = res.data
        if (!json || typeof json !== 'object' || !('code' in json)) {
            throw new ApiError('接口返回格式异常（HTTP ' + res.status + '）', res.status)
        }
        if (json.code !== 0) throw new ApiError(json.message || '请求失败', json.code)
        return json.data
    },
    err => {
        if (err instanceof ApiError) return Promise.reject(err)
        if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
            return Promise.reject(new ApiError('请求超时，请确认后端服务已启动', 0))
        }
        const resp = err.response
        if (resp && resp.data && typeof resp.data === 'object' && 'code' in resp.data) {
            return Promise.reject(new ApiError(resp.data.message || '请求失败', resp.data.code))
        }
        return Promise.reject(new ApiError('无法连接后端服务（' + API_ORIGIN + '），请先启动 powerbank-server', 0))
    }
)

export default instance
