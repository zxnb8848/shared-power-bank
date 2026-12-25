package com.powerbank.controller;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.powerbank.common.ApiResult;
import com.powerbank.common.BizException;
import com.powerbank.common.OrderStatus;
import com.powerbank.entity.Coupon;
import com.powerbank.entity.Powerbank;
import com.powerbank.entity.RentOrder;
import com.powerbank.mapper.PowerbankMapper;
import com.powerbank.mapper.RentOrderMapper;
import com.powerbank.service.CabinetGeoService;
import com.powerbank.service.CabinetService;
import com.powerbank.service.CouponService;
import com.powerbank.service.OrderCloseService;
import com.powerbank.service.ReconcileService;
import com.powerbank.service.SlotCacheService;
import com.powerbank.service.StatsService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/admin")
public class AdminController {

    private final StatsService statsService;
    private final ReconcileService reconcileService;
    private final OrderCloseService orderCloseService;
    private final CouponService couponService;
    private final CabinetGeoService cabinetGeoService;
    private final CabinetService cabinetService;
    private final SlotCacheService slotCacheService;
    private final PowerbankMapper powerbankMapper;
    private final RentOrderMapper rentOrderMapper;

    public AdminController(StatsService statsService,
                           ReconcileService reconcileService,
                           OrderCloseService orderCloseService,
                           CouponService couponService,
                           CabinetGeoService cabinetGeoService,
                           CabinetService cabinetService,
                           SlotCacheService slotCacheService,
                           PowerbankMapper powerbankMapper,
                           RentOrderMapper rentOrderMapper) {
        this.statsService = statsService;
        this.reconcileService = reconcileService;
        this.orderCloseService = orderCloseService;
        this.couponService = couponService;
        this.cabinetGeoService = cabinetGeoService;
        this.cabinetService = cabinetService;
        this.slotCacheService = slotCacheService;
        this.powerbankMapper = powerbankMapper;
        this.rentOrderMapper = rentOrderMapper;
    }

    @GetMapping("/stats")
    public ApiResult<Map<String, Object>> stats() {
        return ApiResult.ok(statsService.overview());
    }

    @PostMapping("/reconcile")
    public ApiResult<Map<String, Object>> reconcile() {
        return ApiResult.ok(reconcileService.run());
    }

    @PostMapping("/close-orders")
    public ApiResult<Map<String, Object>> closeOrders() {
        int closed = orderCloseService.closeTimeoutOrders();
        return ApiResult.ok(Map.of("closed", closed));
    }

    @PostMapping("/coupon/expire")
    public ApiResult<Map<String, Object>> expireCoupon() {
        int expired = couponService.expireUnused();
        return ApiResult.ok(Map.of("expired", expired));
    }

    @PostMapping("/coupon/reset")
    public ApiResult<Map<String, Object>> resetCoupon(@RequestParam Long couponId,
                                                      @RequestParam(defaultValue = "1000") int stock) {
        int removed = couponService.reset(couponId, stock);
        return ApiResult.ok(Map.of("couponId", couponId, "stock", stock, "removedRecords", removed));
    }

    /**
     * 重建两类缓存：柜机地理索引（GEO）+ 槽位占用表（Redis Hash）。
     * 之前只重建 GEO，导致 Redis 里没有槽位的柜机全部借出失败并返回 409，是压测暴露的真实缺陷。
     */
    @PostMapping("/cache/rebuild")
    public ApiResult<Map<String, Object>> rebuildCache() {
        cabinetGeoService.rebuildAll();
        List<Powerbank> inCabinet = powerbankMapper.selectList(
                new LambdaQueryWrapper<Powerbank>().eq(Powerbank::getStatus, Powerbank.IN_CABINET));
        Map<String, List<Powerbank>> byCabinet = inCabinet.stream()
                .filter(p -> p.getCabinetNo() != null && p.getSlotNo() != null)
                .collect(Collectors.groupingBy(Powerbank::getCabinetNo));
        byCabinet.forEach((cabinetNo, list) -> slotCacheService.rebuild(cabinetNo, list));
        return ApiResult.ok(Map.of("rebuilt", true,
                "cabinets", byCabinet.size(),
                "slots", inCabinet.size()));
    }

    /**
     * 后台订单查询：用户 ID 可空（不传即全部用户），支持状态与关键字（订单号 / 柜机编号 / 充电宝 ID）。
     * 关键字命中订单号、借出柜机、归还柜机任一列即可；纯数字时额外匹配充电宝 ID。
     */
    @GetMapping("/orders")
    public ApiResult<List<RentOrder>> orders(@RequestParam(required = false) Long userId,
                                             @RequestParam(required = false) String status,
                                             @RequestParam(required = false) String keyword,
                                             @RequestParam(defaultValue = "50") int limit) {
        int size = Math.max(1, Math.min(limit, 200));
        LambdaQueryWrapper<RentOrder> qw = new LambdaQueryWrapper<>();
        if (userId != null) {
            qw.eq(RentOrder::getUserId, userId);
        }
        if (status != null && !status.isBlank()) {
            switch (status) {
                case "ACTIVE" -> qw.in(RentOrder::getStatus, OrderStatus.RENTING, OrderStatus.WAIT_RETURN);
                case OrderStatus.RENTING, OrderStatus.WAIT_RETURN, OrderStatus.FINISHED, OrderStatus.CLOSED ->
                        qw.eq(RentOrder::getStatus, status);
                default -> throw new BizException("不支持的状态：" + status);
            }
        }
        if (keyword != null && !keyword.isBlank()) {
            String kw = keyword.trim();
            boolean numeric = kw.matches("\\d{1,18}");
            qw.and(w -> {
                w.like(RentOrder::getOrderNo, kw)
                        .or().like(RentOrder::getOutCabinetNo, kw)
                        .or().like(RentOrder::getInCabinetNo, kw);
                if (numeric) {
                    w.or().eq(RentOrder::getBaoId, Long.parseLong(kw));
                }
            });
        }
        qw.orderByDesc(RentOrder::getId).last("limit " + size);
        return ApiResult.ok(rentOrderMapper.selectList(qw));
    }

    public record CouponCreateRequest(
            @NotBlank(message = "不能为空") @Size(max = 30, message = "最多 30 个字") String name,
            @NotNull(message = "不能为空") @DecimalMin(value = "0.01", message = "至少 0.01 元")
            @DecimalMax(value = "20.00", message = "不能超过 20 元") BigDecimal discountAmount,
            @NotNull(message = "不能为空") @Min(value = 1, message = "至少 1 张")
            @Max(value = 100000, message = "最多 100000 张") Integer totalStock,
            @NotNull(message = "不能为空") @Min(value = 1, message = "至少 1 小时")
            @Max(value = 2160, message = "最多 2160 小时") Integer validHours,
            @NotNull(message = "不能为空") @Min(value = 1, message = "至少 1 天")
            @Max(value = 365, message = "最多 365 天") Integer validDays) {
    }

    /** 新建券活动：创建后立即生效（上架状态）并预热 Redis 库存。 */
    @PostMapping("/coupon/create")
    public ApiResult<Coupon> createCoupon(@RequestBody @Valid CouponCreateRequest request) {
        Coupon coupon = couponService.create(request.name(), request.discountAmount(),
                request.totalStock(), request.validHours(), request.validDays());
        return ApiResult.ok(coupon);
    }

    /** 上架 / 下架券活动：status = 1 上架，0 下架。 */
    @PostMapping("/coupon/status")
    public ApiResult<Map<String, Object>> couponStatus(@RequestParam Long couponId,
                                                       @RequestParam int status) {
        if (status != 0 && status != 1) {
            throw new BizException("status 只能是 0 或 1");
        }
        Coupon coupon = couponService.changeStatus(couponId, status);
        return ApiResult.ok(Map.of("couponId", coupon.getId(), "status", coupon.getStatus()));
    }
}
