package com.powerbank.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.powerbank.entity.Cabinet;
import com.powerbank.entity.Coupon;
import com.powerbank.entity.Powerbank;
import com.powerbank.mapper.CabinetMapper;
import com.powerbank.mapper.CouponMapper;
import com.powerbank.mapper.PowerbankMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
public class DataInitializer implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DataInitializer.class);

    private final CabinetMapper cabinetMapper;
    private final PowerbankMapper powerbankMapper;
    private final CouponMapper couponMapper;
    private final CabinetGeoService cabinetGeoService;
    private final SlotCacheService slotCacheService;
    private final CouponService couponService;

    public DataInitializer(CabinetMapper cabinetMapper,
                           PowerbankMapper powerbankMapper,
                           CouponMapper couponMapper,
                           CabinetGeoService cabinetGeoService,
                           SlotCacheService slotCacheService,
                           CouponService couponService) {
        this.cabinetMapper = cabinetMapper;
        this.powerbankMapper = powerbankMapper;
        this.couponMapper = couponMapper;
        this.cabinetGeoService = cabinetGeoService;
        this.slotCacheService = slotCacheService;
        this.couponService = couponService;
    }

    @Override
    public void run(ApplicationArguments args) {
        cabinetGeoService.rebuildAll();

        List<Cabinet> cabinets = cabinetMapper.selectList(null);
        for (Cabinet cabinet : cabinets) {
            List<Powerbank> list = powerbankMapper.selectList(new LambdaQueryWrapper<Powerbank>()
                    .eq(Powerbank::getCabinetNo, cabinet.getCabinetNo())
                    .eq(Powerbank::getStatus, Powerbank.IN_CABINET));
            slotCacheService.rebuild(cabinet.getCabinetNo(), list);
        }

        List<Coupon> coupons = couponMapper.selectList(null);
        for (Coupon coupon : coupons) {
            couponService.initStock(coupon);
        }
        log.info("cache warm up finished, cabinets={}, coupons={}", cabinets.size(), coupons.size());
    }
}
