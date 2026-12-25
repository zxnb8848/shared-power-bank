# 共享充电宝服务平台（含租赁优惠券）

一个可本地运行的共享充电宝后端：扫码借出、按小时计费、就近归还到有空槽的柜机，平台定期发放时长券抵扣租金。

后端技术栈：JDK 17、Spring Boot 3.2.5、MyBatis-Plus 3.5.5、MySQL 8、Redis 7.2、Lua、Spring `@Scheduled`。

前端技术栈：Vue 3.5（`<script setup>` SFC）、Vue Router 4（hash 路由）、Pinia 3（状态管理）、Axios（统一请求封装与拦截器）、Element Plus 2（弹窗 / 抽屉 / 表格 / 表单 / 消息提示）、ECharts 5（按需引入的饼图与柱状图）、Vite 7（多页构建，产物直接输出到 Spring Boot 静态目录）。

## 一、快速开始

```bash
docker compose up -d
mvn spring-boot:run
```

启动后打开 <http://localhost:8080> 使用用户端 H5（运营后台 <http://localhost:8080/admin.html>，原联调台 <http://localhost:8080/debug.html>），也可以直接调接口：

```bash
curl "http://localhost:8080/api/cabinet/nearby?lng=116.4612&lat=39.9085&radius=800"
```

**一键启动（Windows：双击 `powerbank.exe`）**

项目根目录的 `powerbank.exe` 是一个无控制台窗口的启动器（用法类似 `nginx.exe`），双击后依次：

1. 检查本机 MySQL（3306）和 Redis（6379），未启动会弹窗提醒；
2. 检查后端 8080，未启动则后台执行 `mvn -o spring-boot:run`（日志写 `logs/backend.log`）；
3. 检查前端 5173（Vite 开发服务器），未启动则后台执行 `npm run dev`，首次会自动 `npm install`（日志写 `logs/frontend.log`）；
4. 端口就绪后自动用默认浏览器打开 <http://localhost:5173/>（后台为 <http://localhost:5173/admin.html>，`/api` 自动代理到 8080）。

已运行的服务会自动跳过，可重复双击；运行日志与启动记录都在 `logs/` 目录（`launcher.log` / `backend.log` / `frontend.log`）。启动器源码见 `launcher/powerbank.c`。

也可以手动执行：

```bash
cd frontend
npm install     # 首次
npm start       # = vite --open，启动并打开浏览器
```

MySQL 首次启动会自动执行 `sql/schema.sql`，建 7 张表并灌入 10 台柜机、100 个充电宝（每柜 10 个在柜、2 个空槽）、1 个券活动。

如果本机已有 MySQL 和 Redis，改 `src/main/resources/application.yml` 里的连接信息，再手动执行一次 `sql/schema.sql` 即可。

**nginx 部署（前后端分离形态）**

不想用 Vite 开发服务器时，可以让 nginx 托管 Vue 构建产物，并把 `/api` 反向代理到 8080 后端——运行时只需要 nginx + 后端，不需要 Node 进程。

`deploy/nginx/` 是一个可直接使用的 nginx 目录（自带 Windows 版 `nginx.exe`、`conf/nginx.conf`、`logs/`、`temp/`）：

1. 启动后端（`mvn spring-boot:run`，或先双击 `powerbank.exe` 起好后端后关掉 5173 亦可）；
2. 进入 `deploy/nginx/` 双击 `nginx.exe`（等价于 `nginx -p deploy/nginx -c conf/nginx.conf`）；
3. 打开 <http://localhost/>（运营后台 <http://localhost/admin.html>，联调台 <http://localhost/debug.html>）。

配置要点：`root` 指向 `src/main/resources/static`（`npm run build` 产物，带 hash 的 `assets/` 长缓存 + gzip），`location /api/` 反代 `http://127.0.0.1:8080`（同源无跨域），`listen 80`。停止在 `deploy/nginx/` 下执行 `nginx.exe -s quit`。改了前端代码需重新 `npm run build`。

## 二、目录结构

```
powerbank-server
├── pom.xml
├── docker-compose.yml
├── powerbank.exe                  一键启动器（双击运行，无控制台窗口）
├── launcher/powerbank.c           启动器源码（Windows gcc 编译，见文件头注释）
├── deploy/nginx                   nginx 部署目录（自带 nginx.exe，conf/nginx.conf 托管前端并反代 /api）
├── sql/schema.sql
├── bench                         自研压测器（JDK 单文件，java 直接运行）
│   ├── CouponBench.java          券四档入口对比：分位数 / TPS / 成功失败计数
│   └── SlotRace.java             并发占槽：同一柜机同一槽位 N 线程齐射
├── jmeter                        JMeter 压测脚本与原始数据
│   ├── coupon-press.jmx          券接口四档压测计划（setUp 自动复位库存）
│   ├── userIds.csv               3000 个压测用户 ID（CSV Data Set）
│   ├── c4-claim-*.jtl            四档 × 3 轮原始结果（每轮 3000 请求，共 12 个文件）
│   ├── smoke.jtl                 冒烟结果（1000 请求）
│   └── jm-c4.log                 12 轮运行的 JMeter 日志
├── frontend                       前端工程（Vue 3 + Vite 多页）
│   ├── package.json               依赖与 dev / build / preview 脚本
│   ├── vite.config.js             多页入口 index / admin，outDir 指向 ../src/main/resources/static
│   ├── index.html                 用户端 H5 入口
│   ├── admin.html                 运营后台入口
│   ├── public/                    debug.html、favicon.svg（构建时原样拷入产物）
│   └── src
│       ├── shared                 共享层
│       │   ├── http.js            Axios 实例 + 拦截器（统一拆包 ApiResult）
│       │   ├── api.js             全部后端接口方法
│       │   ├── format.js          时间 / 金额 / 距离 / 费用计算等工具
│       │   ├── constants.js       状态字典、计费参数、导航配置
│       │   ├── icons.js           SVG 图标路径表
│       │   ├── styles/base.css    白底蓝字基础样式 + Element Plus 主题变量覆盖
│       │   ├── stores/meta.js     Pinia：柜机索引
│       │   └── components/        PbIcon / PbEmpty / PbBadge / PbTimeline / PbSheet / EChart
│       ├── user                   用户端：main.js / router.js / App.vue / user.css
│       │   ├── stores/            useUserStore（uid / 收藏 / 进行中订单）、useUiStore
│       │   └── views/             Home / Cabinet / Orders / Return / Coupons / Me
│       └── admin                  运营后台：main.js / router.js / App.vue / admin.css
│           ├── stores/admin.js    KPI / 运维动作 / 操作日志 / 刷新信号
│           └── views/             Overview / Cabinets / Orders / Coupons / Reconcile / Mock
└── src/main
    ├── java/com/powerbank
    │   ├── common        统一返回、异常、状态常量
    │   ├── config        Redis 脚本、跨域、费用与任务参数
    │   ├── controller    券、柜机、租借、运维接口
    │   ├── dto           出入参
    │   ├── entity        7 张表实体
    │   ├── mapper        MyBatis-Plus Mapper
    │   ├── mock          模拟柜机与故障注入
    │   ├── service       核心业务
    │   └── task          三个定时任务
    └── resources
        ├── application.yml
        ├── lua           6 个原子脚本
        └── static        前端构建产物（npm run build 生成，勿手改）
            ├── index.html / admin.html / debug.html / favicon.svg
            └── assets/   带 hash 的 js / css
```

压测数据怎么读见 `jmeter/` 下的数据说明（`压测数据说明.md`），摘要表格见本文 §七。

### 前端页面

前端为 **Vue 3 工程**（源码在 `frontend/`），用 Vite 构建为多页静态资源后由 Spring Boot 直接托管，无外部 CDN 依赖。界面统一为白底蓝字（主色 `#2563eb`）：不用阴影、渐变、毛玻璃和复杂动画，只用细边框、圆角卡片和色块标签区分层级。

| 技术 | 版本 | 用在哪里 |
|---|---|---|
| Vue 3 | 3.5 | 全部页面为 `<script setup>` 单文件组件（`ref / computed / watch / onMounted`），无 Options API |
| Vue Router 4 | 4.6 | 用户端与后台各一套 hash 路由；子页顶栏、返回按钮、滚动回顶由路由 `meta` 驱动 |
| Pinia 3 | 3.0 | `useUserStore`（用户身份 / 收藏 / 进行中订单）、`useUiStore`、`useAdminStore`（KPI / 运维动作 / 操作日志）、`useMetaStore`（柜机索引） |
| Axios | 1.x | 统一实例 + 响应拦截器：拆包 `{code,message,data}`，`code !== 0` 抛 `ApiError`，页面只写 `try/catch` |
| Element Plus | 2.x | `el-dialog`（底部抽屉 / 表单弹窗）、`el-drawer`（柜机详情）、`el-table`（订单查询）、`el-select / el-input / el-button`、`ElMessage`、`ElMessageBox.confirm`；主色通过 CSS 变量覆盖为 `#2563eb` |
| ECharts 5 | 5.6 | 按需引入 `PieChart / BarChart / CanvasRenderer` 等，封装 `EChart.vue` 并用 `ResizeObserver` 自适应 |
| Vite 7 | 7.3 | `@vitejs/plugin-vue`，多页入口 `index.html` + `admin.html`，`outDir` 直接输出到 `src/main/resources/static`，dev 代理 `/api → localhost:8080` |

**前端工程命令**

```bash
cd frontend
npm install            # 首次安装依赖（约 99 个包）
npm run dev            # 开发模式：http://localhost:5173/index.html、/admin.html（/api 代理到 8080）
npm start              # 开发模式并自动打开浏览器（= vite --open）
npm run build          # 生产构建，产物输出到 ../src/main/resources/static
```

> 日常开发直接双击 `powerbank.exe`（或 `npm start`）即可：页面由 Vite 在 5173 提供，改 `.vue` 立即热更新，接口经代理打到 8080 后端；`npm run build` 只在需要「后端 8080 直接托管前端」或打包交付时执行。运行期间产生的 `logs/` 目录不提交到仓库。

> 用 `mvn spring-boot:run` 运行时，构建后还需把 `src/main/resources/static` 同步到 `target/classes/static`（或执行 `mvn resources:resources` / 重启）；`mvn package` 会自动打进 jar。

**入口**

| 入口 | 地址 | 说明 |
|---|---|---|
| 用户端 H5 | `/`（即 `/index.html`） | 移动端优先（最大 460px 居中），也可在桌面浏览器打开 |
| 运营后台 | `/admin.html` | 桌面端布局，窄屏自动折叠为顶部导航 |
| 接口联调台 | `/debug.html` | 原 `index.html` 联调面板，保留全部原始接口调试能力 |

**用户端路由（Vue Router · hash）**

| 路由 | 页面 | 主要能力 |
|---|---|---|
| `#/home` | 附近柜机 | 定位条、关键字搜索（柜机名称 / 编号）、半径筛选（300m / 500m / 800m / 1.5km）、收藏（`☆ 收藏`，存本地 `pb.favs`，收藏的柜机排在列表最前）、列表与示意地图切换、可借 / 可还标签、槽位占用条 |
| `#/cabinet/{cabinetNo}` | 柜机详情 | 12 槽位可视化选槽、可用时长券选择（不选 / 指定券）、计费规则、确认借出与成功回执 |
| `#/orders` | 我的订单 | 全部 / 进行中 / 已完成 / 已关闭筛选，进行中订单实时计时与预估费用，订单详情时间线与费用明细 |
| `#/return` | 归还充电宝 | 三步流程：选柜机（已满置灰）→ 展示分配的槽位票据 → 模拟柜机回调结单；回调被故障注入丢弃时展示兜底指引 |
| `#/coupons` | 领券中心 | 活动券库存进度、立即领取、我的券（可使用 / 锁定 / 已使用 / 已过期）与用券规则 |
| `#/me` | 我的 | 用户身份切换（本地存储 `pb.uid`，默认 `2001`）、订单 / 券统计、**累计节省卡片**（已完成订单中使用时长券抵扣的金额合计）、帮助中心（6 条常见问题）、计费规则、运营后台与联调台入口 |

**运营后台路由（Vue Router · hash）**

| 路由 | 页面 | 主要能力 |
|---|---|---|
| `#/overview` | 数据总览 | 4 个 KPI、订单状态环形图（ECharts）、券状态柱状图（ECharts）、对账概览、快捷操作（超时关单 / 对账 / 重建缓存 / 过期券清理） |
| `#/cabinets` | 柜机监控 | 10 台柜机槽位缩略图、在线状态、搜索与筛选；点击打开抽屉查看槽位明细，可上报心跳 / 全量快照 |
| `#/orders` | 订单查询 | 用户 ID（可留空表示全部用户，支持 1001 / 2001 / 3001 / 4001 预设）、关键字（订单号 / 柜机编号 / 充电宝 ID）、状态筛选组合查询，`el-table` 列表 + 订单详情弹层 |
| `#/coupons` | 优惠券管理 | 领取统计、券库存与活动时间、**新建券活动**（名称 / 面额 / 库存 / 有效时长 / 活动天数）、**上架 / 下架活动**（`ElMessageBox` 确认）、复位库存、过期券清理 |
| `#/reconcile` | 兜底对账 | 卡单 / 对账 KPI、超时关单 / 快照对账 / 重建缓存三个动作、结果 JSON 与本次会话操作日志 |
| `#/mock` | 柜机模拟 | 单槽上报、心跳、全量快照、还宝回调模拟，并展示接口返回 |

**约定与说明**

- 页面通过 `src/shared/api.js`（基于 Axios）统一请求后端：由 8080 端口托管时走同源；`npm run dev` 时由 Vite 代理 `/api` 到 `http://localhost:8080`；从 IDE 预览（如 63342）或 `file://` 打开时自动指向 `http://localhost:8080`，依赖后端已有的 CORS 配置。
- 后端未接入登录，用户身份保存在浏览器 `localStorage` 的 `pb.uid`（默认 `2001`），右上角头像可随时切换；切换后订单、优惠券按新用户重新加载。收藏的柜机保存在 `localStorage` 的 `pb.favs`（仅本机有效）。
- 前端费用预估与后端 `FeeCalculator` 同一口径（前 30 分钟 2 元，之后每 30 分钟 +1.5 元，封顶 20 元），最终金额以后端结单结果为准。
- 样式分三层：`src/shared/styles/base.css`（变量、通用组件、Element Plus 主题覆盖）→ `src/user/user.css`（用户端）→ `src/admin/admin.css`（后台）；改颜色只动 `base.css` 顶部的 CSS 变量即可。

## 三、三个核心模块

### 1. 优惠券原子扣减

- 券库存预热到 `coupon:stock:{couponId}`，已领用户放在 `coupon:users:{couponId}`；
- `coupon_claim.lua` 一次完成「库存是否充足 → 是否已领 → 扣减 → 记人」，中间不插入其他命令；
- 落库由 `uk_coupon_user` 兜底，重复插入时回滚 Redis 并返回已领结果，保证幂等；
- 券状态机：`UNUSED → LOCKED → USED`，订单超时关单时 `LOCKED → UNUSED` 回补。

### 2. 归还槽位分配

- 柜机坐标存 `cab:geo`，`GEORADIUS` 按半径召回候选，再过滤空槽并按距离升序；
- 槽位状态存 `cab:slots:{cabinetNo}` 这个 Hash，field 是槽位号、value 是宝 ID；
- `slot_alloc.lua` 在服务端扫第一个空位并原子占位，一次往返完成；
- 落库由 `uk_slot (cabinet_no, slot_no)` 与主键 `bao_id` 双重兜底，Redis 丢失也不会一槽两宝。

### 3. 借还状态兜底

- 订单状态机：`RENTING → WAIT_RETURN → FINISHED`，异常分支进 `CLOSED`；
- 宝状态机：`0 在柜 / 1 借出中 / 2 待核对`；
- 归还分两步：App 申请归还只分配槽位并把订单置为 `WAIT_RETURN`，柜机回调确认后才结单计费；
- 回调丢失时订单停在 `WAIT_RETURN`，由「超时关单」与「快照对账」两条兜底收尾，能自动结的自动结，结不了的转人工并留痕。

## 四、Redis Key

| Key | 类型 | 用途 |
|---|---|---|
| `coupon:stock:{couponId}` | String | 券剩余库存，`DECR` 在 Lua 内完成 |
| `coupon:users:{couponId}` | Set | 已领用户，一人一张 |
| `cab:slots:{cabinetNo}` | Hash | 槽位占用，field 槽位号、value 宝 ID |
| `cab:geo` | GEO | 柜机坐标，按半径召回 |

## 五、接口

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/coupon/claim` | 领券（Redis 前置 + 同步落库），body `{userId, couponId}` |
| POST | `/api/coupon/claim-async` | 领券（Redis 预扣 + 异步批量落库），生产口径 |
| POST | `/api/coupon/claim-naive` | 领券（直连 DB，仅压测对照组） |
| POST | `/api/coupon/claim-lock` | 领券（Redis 分布式锁，仅压测对照组） |
| GET | `/api/coupon/list` | 领券中心的活动列表（含剩余库存） |
| GET | `/api/coupon/mine?userId=` | 我的券 |
| GET | `/api/cabinet/nearby?lng=&lat=&radius=` | 附近有余宝的柜机 |
| GET | `/api/cabinet/{cabinetNo}` | 柜机槽位详情 |
| POST | `/api/rent/borrow` | 借宝，body `{userId, cabinetNo, slotNo, couponRecordId}` |
| POST | `/api/rent/return` | 申请归还，返回分配的槽位 |
| GET | `/api/rent/orders?userId=` | 我的订单 |
| POST | `/api/mock/cabinet/{no}/heartbeat` | 模拟柜机心跳 |
| POST | `/api/mock/cabinet/{no}/slot-report` | 模拟柜机上报单槽，body `{slotNo, baoId}` |
| POST | `/api/mock/cabinet/{no}/snapshot` | 模拟柜机上报全量快照 |
| POST | `/api/mock/cabinet/return-callback` | 模拟柜机还宝回调，body `{orderNo, cabinetNo, slotNo, baoId}` |
| GET | `/api/admin/stats` | 订单、券、卡单、对账统计 |
| GET | `/api/admin/orders?userId=&status=&keyword=&limit=` | 后台订单查询：`userId` 可空（空为全部用户）；`status` 取 `ACTIVE`（租借中 + 待归还确认）或 `RENTING / WAIT_RETURN / FINISHED / CLOSED`；`keyword` 匹配订单号、借出 / 归还柜机编号，纯数字时同时匹配充电宝 ID；`limit` 默认 50、最大 200，按 ID 倒序 |
| POST | `/api/admin/coupon/create` | 新建券活动并立即上架，body `{name, discountAmount, totalStock, validHours, validDays}`（面额 0.01–20 元、库存 1–100000、有效时长 1–2160 小时、活动天数 1–365 天），创建后预热 Redis 库存 |
| POST | `/api/admin/coupon/status?couponId=&status=` | 券活动上架（`1`）/ 下架（`0`）；下架后不可再领取，已领取的券不受影响；上架时重新预热 Redis 库存 |
| POST | `/api/admin/close-orders` | 手动触发超时关单 |
| POST | `/api/admin/reconcile` | 手动触发对账 |
| POST | `/api/admin/coupon/reset?couponId=&stock=` | 压测复位：清记录、重置库存、预热 Redis |

## 六、故障注入

`application.yml` 里的 `powerbank.mock.drop-rate` 控制回调丢失概率，默认 0。

```yaml
powerbank:
  mock:
    drop-rate: 0.01
```

改成 0.01 后，每 100 次还宝回调约丢 1 次，订单会停在 `WAIT_RETURN`，可以用这个开关跑卡单实验：

1. 关掉定时任务（或把 `stuck-minutes` 调大），连续跑 10000 单借还，统计停在 `WAIT_RETURN` 且超过 2 小时的订单数；
2. 打开兜底（`POST /api/admin/close-orders` 或等定时任务），再统计一次；
3. `POST /api/admin/reconcile` 会以柜机快照为准自动结单，统计里 `reconcileAuto` / `reconcileManual` 分别是自动与转人工的条数。

## 七、压测口径

| 目标 | 做法 | 产出 |
|---|---|---|
| 券超发 0 | 库存 1000，3000 个不同 userId 并发领取 | `coupon_record` 总数 ≤ 1000，`GROUP BY user_id HAVING COUNT(*) > 1` 为空 |
| 券接口 P99 | 300 并发 / 3000 请求，四个入口各跑 3 轮取中位 | `bench/CouponBench.java` |
| 重复占槽 0 | 同一台柜机 200 线程并发归还不同宝 | `SELECT slot_no, COUNT(*) FROM powerbank WHERE cabinet_no='C001' GROUP BY slot_no HAVING COUNT(*)>1` 为空 |
| 卡单数 | `drop-rate=0.01` 跑 10000 单 | `stuckOrders` 前后对比 + `reconcileAuto` |

**本轮实测（插电 + JMeter）**

占槽：200 并发齐射同一槽位，三个槽位各跑一轮 —— 槽 0：`0=1 / 400=187 / 409=12`；槽 1：`0=1 / 400=178 / 409=21`；槽 2：`0=1 / 400=162 / 409=37`。`rent_order` 按 `out_slot_no` 分组，0/1/2 各恰好 1 单。**重复占槽 0。**

兜底：`--powerbank.mock.drop-rate=0.3` 跑 30 单借还，30 次归还回执回调**丢弃 8 次（26.7%）**，20 单正常结单、**10 单停在 `WAIT_RETURN`（33%）**；调 `/api/admin/reconcile` 返回 `totalDiff=8 / autoHandled=8 / manualHandled=0`，一次补齐 8 单，最终 `FINISHED=28 / WAIT_RETURN=2`。**兜底覆盖率 80%。**

剩余 2 单的成因：宝 1104、1105 的 `status` 仍是 `1`（借出中）、`cabinet_no` 为 NULL —— 归还时槽位分配冲突导致宝没真正入柜，设备快照里也不存在这两条，所以对账的差异集合里没有它们。属于「设备侧状态本身就是错的」，只能人工核实，不是对账漏处理。

### 券接口四档实现实测（插电 + 高性能模式 / JMeter / 库存 1000 / 3000 人 / 300 并发 / 3 轮中位）

| 入口 | 并发控制 | 落库 | 300 并发 TPS | P50 | P99 |
|---|---|---|---|---|---|
| `claim-lock` | Redis 分布式锁（SETNX + 自旋） | 同步，锁内完成 | 130 | **1,192ms** | **16,648ms** |
| `claim-naive` | DB 条件更新 | 同步 | 690 | 171ms | **1,502ms** |
| `claim` | Redis Lua | 同步 | 935 | 2ms | **1,834ms** |
| `claim-async` | Redis Lua | 本地队列 + 100ms 批量 | **2,655** | 123ms | **229ms** |

三轮原始 P99（ms）：锁 19,756 / 16,648 / 14,657；条件更新 1,622 / 1,475 / 1,502；Lua 同步 1,993 / 1,797 / 1,834；异步 218 / 241 / 229。

跑法（JMeter）：

```bash
# 每档跑 3 轮，setUp 线程组会自动调 coupon/reset 复位（在项目根目录执行）
java -jar $JMETER_HOME/bin/ApacheJMeter.jar -n \
  -t jmeter/coupon-press.jmx -l jmeter/c4-claim-lock-1.jtl \
  -Jcsv=jmeter/userIds.csv \
  -Jthreads=300 -Jloops=10 -Jstock=1000 -Jpath=/api/coupon/claim-lock
```

四个 `-Jpath` 取值：`/api/coupon/claim-lock`、`/api/coupon/claim-naive`、`/api/coupon/claim`、`/api/coupon/claim-async`。`jmeter/压测数据说明.md` 有每个 JTL 文件的含义与结论摘要。

也可以继续用自研压测器做交叉验证（数字会比 JMeter 低 10%~20%，因为少了 JMeter 引擎开销）：

```bash
MSYS_NO_PATHCONV=1 java -Xmx512m bench/CouponBench.java --threads=300 --users=3000 --stock=1000 --rounds=3 \
  --paths=/api/coupon/claim-lock,/api/coupon/claim-naive,/api/coupon/claim,/api/coupon/claim-async
```

> Windows 的 Git Bash 会把 `/api/...` 当绝对路径转换掉，需要前置 `MSYS_NO_PATHCONV=1`。

四条结论：

1. **互斥锁的吞吐上限被 `1 / 持锁时间` 锁死**。实测 130 TPS，反推持锁约 7.7ms（查重 + 扣减 + 插入 + 锁开销），跟机器核数无关——300 个线程在门外自旋，串行化的必然代价。解锁必须用 Lua 做 token 校验（`get==token` 才 `del`），否则 A 的锁会被 B 删掉，出现两人同时持锁。
2. **只把库存判断挪进 Redis（`claim`）不解决问题**，请求路径上仍有 2 次查询 + 1 次同步写，P99（1,834ms）反而比直连 DB（1,502ms）更差。Redis 挡得住判断，挡不住写库。
3. **分水岭是请求线程碰不碰数据库**。活动配置 60 秒进程内缓存 + 已领判断交给 Lua + 记录走本地队列批量落库之后，P99 才从 16,648ms（锁）掉到 229ms。代价：最多 100ms 内记录只在 Redis 和队列里，进程崩溃会丢一个刷盘窗口；主键改成应用侧预生成才能立刻返回 `recordId`。
4. **连接池 20 在 300 并发下直接打满**（`request timed out after 3001ms`，有请求被兜底成 500）。券接口这种短事务高并发场景，池子要按并发配。

**`claim` 那档 P50 = 2ms 是陷阱**：3000 人抢 1000 张，2/3 是 409，P50 必然落在快速失败那一侧。所以它的 P50 不代表「成功领取有多快」，要看均值（321ms）和 P99。

四个入口都是 `0=1000 / 409=2000`，`coupon_record` 恰好 1000 行、无重复用户、`remain_stock=0`：**超发 0，重复领取 0**。

校验 SQL：

```sql
SELECT COUNT(*) FROM coupon_record WHERE coupon_id = 1;

SELECT user_id, COUNT(*) c FROM coupon_record WHERE coupon_id = 1 GROUP BY user_id HAVING c > 1;

SELECT slot_no, COUNT(*) c FROM powerbank WHERE cabinet_no = 'C001' GROUP BY slot_no HAVING c > 1;

SELECT status, COUNT(*) FROM rent_order GROUP BY status;
```

## 八、设计取舍

- **槽位用 Hash 不用 bitmap**：柜机只有 12 槽，bitmap 省不下内存，却要多维护一套「槽位 → 宝」映射；Hash 的 field 天然一槽一行，故障槽写特殊值即可被 `HEXISTS` 跳过。
- **GEO 只做召回，不做过滤**：GEO 底层是 ZSet，score 是 geohash，没有业务字段，所以必须「GEO 召回 → 查空槽 → 排序」两步走。
- **`ReturnTxService` 单独拆类**：`@Transactional` 方法被同类内部调用时不走代理，事务会失效，跨 Bean 调用才能生效。
- **平台状态与柜机快照分开存**：`powerbank` 是平台认为的状态，`cabinet_snapshot` 是柜机上报的状态，两者分开才有得对账；如果上报直接覆盖平台状态，就永远发现不了差异。
- **不上 MQ**：发券峰值在千级 QPS，Redis 直接扛得住，加 MQ 只增加链路延迟，而领券是要求同步返回结果的业务。

## 九、已验证清单

以下结果均在本机实测（JDK 17.0.18 + MySQL 8.0.45 + Redis 8.8，单机），不是估算值。

| 验证项 | 方法 | 结果 |
|---|---|---|
| 编译打包 | `mvn clean package` | 通过，产出 `target/powerbank-server-1.0.0.jar` |
| 建表脚本 | 空库执行 `sql/schema.sql` | 7 张表 + 10 柜机 + 100 宝 + 1 券活动，无报错 |
| 启动 | `java -jar` 默认配置 | 6 秒启动，缓存预热 10 台柜机、券库存 1000 |
| 领券幂等 | 同一 userId 连续两次领取 | 首次 `firstClaim=true`，二次 `false` 且返回同一条记录 |
| 借宝 | 借 C001 slot0 | 订单 `RENTING`，槽位从 Hash 摘除，`emptySlots` 由 2 变 1 |
| 归还分配 | 归还到 C005 | 自动分配空槽 10，订单 `WAIT_RETURN` |
| 回调结单 | 柜机回调 | 订单 `FINISHED`，按 30 分钟起步价计费 2.00 元 |
| 券抵扣 | 借宝带 `couponRecordId` | 2.00 − 2.00 = 0.00 元，券状态 `UNUSED → USED` 并绑定订单号 |
| **并发借同一槽位** | 100 线程同时借 C002 slot5 | **1 成功 / 99 失败**，库中同槽位、同宝订单各 1 条 |
| **并发抢券** | 300 人抢 100 张（缓存被清空后触发重建） | **恰好 100 成功 / 200 提示抢完**，超发 0，一人多领 0 |
| **Redis 与 DB 一致性** | 抢券后比对已领用户集合 | 100 vs 100，完全一致，库存两边都是 0 |
| **故障注入 + 对账** | `drop-rate=0.3` 跑 30 单 | 3 单回调丢失停在 `WAIT_RETURN`；对账后 `reconcileAuto=3`，`waitReturn` 归零，`manual=0` |
| 404 处理 | 请求不存在的路径 | 返回 `code=404` 与路径，不再被兜底成 500 |

### 测试中修掉的两个真实缺陷

**1. 券缓存重建的并发竞态（会导致超发）**

原实现里 `claim()` 发现 Redis 库存键不存在时，直接在请求路径上调 `initStock()`：`SET stock=100` 后 `DEL users` 再回填。并发下多个线程会同时执行，把**已经扣减的库存重置回 100**，并把刚加入已领集合的用户抹掉。实测表现为「DB 有 100 条记录、Redis 只有 99 个用户」。

修复：`initStock()` 加 Redis 锁（`SET NX EX 10`）+ 双重检查，并改为**先建临时键再 `RENAME` 原子换入**（先换 users、后换 stock），彻底消除「重置库存」和「抹掉已领用户」两个窗口；重建超时未完成时返回 503，不再落库。

**2. 丢包时连设备状态一起丢了（对账永远发现不了）**

原实现里故障注入命中时直接 `return`，既不写订单也不写快照，于是对账时 `latestSnapshot` 为空、整台柜机被跳过，`autoHandled` 恒为 0。

修复：丢包时仍以柜机身份上报该槽位快照（`reportSlot`）——设备本来就知道宝插回去了，丢的是发给平台的那条 HTTP 回调，这样对账才有「设备说在柜、平台说在借」的差异可对。

**3. 连接池 20 在 300 并发下打满，请求被兜底成 500**

压测时出现 `CannotGetJdbcConnectionException: request timed out after 3001ms`，被 `GlobalExceptionHandler` 兜成 500。20 个连接扛 300 并发，短事务接口排队直接超时。

修复方向不是加兜底，而是两件事：把请求路径上的数据库往返降到 0（异步落库），以及按并发量配池子（本例 100）。**这条比性能数字更有价值——它是压测压出来的容量问题，不是代码 bug。**

**4. 每轮压测首屏被 `initStock` 拖高 P99**

复位时清掉了 Redis 库存键，前几个请求走冷启动分支，`awaitStock` 最多睡 100ms，把 Redis 路径的 P99 抬到 145ms，看起来像「加 Redis 更慢」。修复：复位后立刻预热，让测量只反映稳态。**测量口径的 bug 比业务 bug 更容易骗自己。**

**5. `/api/admin/cache/rebuild` 只重建了一半缓存（会导致整机借出全部 409）**

原实现只调 `cabinetGeoService.rebuildAll()` 重建地理索引，**没有重建槽位缓存 `cab:slots:{cabinetNo}`**。平时靠借还操作逐步写入，看不出问题；一旦 Redis 重启（本机无持久化），除最近操作过的柜机之外，所有借出都会在 Lua 占槽阶段失败并返回 409。

实测表现：占槽压测第一轮除 C001 外全部 409，`HKEYS cab:slots:C005` 为空。

修复：`rebuildCache()` 追加查在柜宝 → 按柜机分组 → `SlotCacheService.rebuild()` 写 Hash。修复后返回 `{"cabinets":10,"slots":96}`，10 个柜机全部可借。

**这个缺陷很典型：名为「重建缓存」的接口只重建了一半。** 面试可以讲——缓存重建必须覆盖所有依赖方，否则它给人的安全感比没有更危险。

