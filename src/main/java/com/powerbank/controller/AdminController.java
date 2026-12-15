package com.powerbank.controller;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.powerbank.common.ApiResult;
import com.powerbank.entity.Powerbank;
import com.powerbank.mapper.PowerbankMapper;
import com.powerbank.service.CabinetGeoService;
import com.powerbank.service.CabinetService;
import com.powerbank.service.CouponService;
import com.powerbank.service.OrderCloseService;
import com.powerbank.service.ReconcileService;
import com.powerbank.service.SlotCacheService;
import com.powerbank.service.StatsService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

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

    public AdminController(StatsService statsService,
                           ReconcileService reconcileService,
                           OrderCloseService orderCloseService,
                           CouponService couponService,
                           CabinetGeoService cabinetGeoService,
                           CabinetService cabinetService,
                           SlotCacheService slotCacheService,
                           PowerbankMapper powerbankMapper) {
        this.statsService = statsService;
        this.reconcileService = reconcileService;
        this.orderCloseService = orderCloseService;
        this.couponService = couponService;
        this.cabinetGeoService = cabinetGeoService;
        this.cabinetService = cabinetService;
        this.slotCacheService = slotCacheService;
        this.powerbankMapper = powerbankMapper;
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
}
