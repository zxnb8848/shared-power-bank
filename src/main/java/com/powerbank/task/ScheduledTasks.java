package com.powerbank.task;

import com.powerbank.service.CouponService;
import com.powerbank.service.OrderCloseService;
import com.powerbank.service.ReconcileService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class ScheduledTasks {

    private static final Logger log = LoggerFactory.getLogger(ScheduledTasks.class);

    private final OrderCloseService orderCloseService;
    private final ReconcileService reconcileService;
    private final CouponService couponService;

    public ScheduledTasks(OrderCloseService orderCloseService,
                          ReconcileService reconcileService,
                          CouponService couponService) {
        this.orderCloseService = orderCloseService;
        this.reconcileService = reconcileService;
        this.couponService = couponService;
    }

    @Scheduled(initialDelay = 60000, fixedDelay = 60000)
    public void closeTimeoutOrders() {
        orderCloseService.closeTimeoutOrders();
    }

    @Scheduled(initialDelay = 120000, fixedDelay = 300000)
    public void reconcile() {
        reconcileService.run();
    }

    @Scheduled(initialDelay = 180000, fixedDelay = 600000)
    public void expireCoupon() {
        int expired = couponService.expireUnused();
        if (expired > 0) {
            log.info("coupon expired, count={}", expired);
        }
    }
}
