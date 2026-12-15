package com.powerbank.controller;

import com.powerbank.common.ApiResult;
import com.powerbank.dto.ClaimResult;
import com.powerbank.entity.Coupon;
import com.powerbank.entity.CouponRecord;
import com.powerbank.mapper.CouponMapper;
import com.powerbank.service.CouponService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/coupon")
public class CouponController {

    private final CouponService couponService;
    private final CouponMapper couponMapper;

    public CouponController(CouponService couponService, CouponMapper couponMapper) {
        this.couponService = couponService;
        this.couponMapper = couponMapper;
    }

    public record ClaimRequest(@NotNull Long userId, @NotNull Long couponId) {
    }

    @PostMapping("/claim")
    public ApiResult<ClaimResult> claim(@RequestBody @Valid ClaimRequest request) {
        return ApiResult.ok(couponService.claim(request.userId(), request.couponId()));
    }

    /** 生产路径：Redis 预扣 + 本地队列异步批量落库。 */
    @PostMapping("/claim-async")
    public ApiResult<ClaimResult> claimAsync(@RequestBody @Valid ClaimRequest request) {
        return ApiResult.ok(couponService.claimAsync(request.userId(), request.couponId()));
    }

    /** 压测对照组：同样的业务规则，但不走 Redis 前置，直接压数据库。 */
    @PostMapping("/claim-naive")
    public ApiResult<ClaimResult> claimNaive(@RequestBody @Valid ClaimRequest request) {
        return ApiResult.ok(couponService.claimNaive(request.userId(), request.couponId()));
    }

    /** 压测对照组：Redis 分布式锁串行化，锁内查重 + 扣减 + 落库。 */
    @PostMapping("/claim-lock")
    public ApiResult<ClaimResult> claimLock(@RequestBody @Valid ClaimRequest request) {
        return ApiResult.ok(couponService.claimLock(request.userId(), request.couponId()));
    }

    @GetMapping("/mine")
    public ApiResult<List<CouponRecord>> mine(@RequestParam Long userId) {
        return ApiResult.ok(couponService.listByUser(userId));
    }

    @GetMapping("/list")
    public ApiResult<List<Coupon>> list() {
        return ApiResult.ok(couponMapper.selectList(null));
    }
}
