package com.powerbank.service;

import com.powerbank.entity.CouponRecord;
import com.powerbank.mapper.CouponMapper;
import com.powerbank.mapper.CouponRecordMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 领券结果的异步落库缓冲。
 *
 * <p>Redis 预扣成功即视为领取成功，记录先入本地队列、由后台每 100ms 批量写库。
 * 这样请求路径上完全没有数据库写入，P99 由 Redis 往返决定；代价是「已领」在
 * 极短时间内只存在于 Redis 与本地队列，进程崩溃会丢最多一个刷盘窗口的记录，
 * 由 Redis 中的已领集合与 DB 唯一键兜底对账。
 */
@Component
public class CouponClaimBuffer {

    private static final Logger log = LoggerFactory.getLogger(CouponClaimBuffer.class);

    private static final int MAX_BATCH = 1000;

    private final Queue<CouponRecord> queue = new ConcurrentLinkedQueue<>();
    private final CouponRecordMapper recordMapper;
    private final CouponMapper couponMapper;
    private final AtomicLong idGen;

    public CouponClaimBuffer(CouponRecordMapper recordMapper, CouponMapper couponMapper) {
        this.recordMapper = recordMapper;
        this.couponMapper = couponMapper;
        // 主键在应用侧预生成，留出 100 万的安全区间，避免与自增段冲突
        this.idGen = new AtomicLong(recordMapper.maxId() + 1_000_000L);
    }

    public long nextId() {
        return idGen.incrementAndGet();
    }

    public int pending() {
        return queue.size();
    }

    public void offer(CouponRecord record) {
        queue.add(record);
    }

    @Scheduled(fixedDelay = 100)
    public void flush() {
        if (queue.isEmpty()) {
            return;
        }
        List<CouponRecord> batch = new ArrayList<>(Math.min(MAX_BATCH, queue.size()));
        for (int i = 0; i < MAX_BATCH; i++) {
            CouponRecord r = queue.poll();
            if (r == null) {
                break;
            }
            batch.add(r);
        }
        if (batch.isEmpty()) {
            return;
        }
        try {
            recordMapper.insertBatch(batch);
            Map<Long, Integer> byCoupon = new HashMap<>();
            for (CouponRecord r : batch) {
                byCoupon.merge(r.getCouponId(), 1, Integer::sum);
            }
            byCoupon.forEach((couponId, n) -> couponMapper.decreaseStockBy(couponId, n));
            idGen.accumulateAndGet(recordMapper.maxId(), (a, b) -> a > b ? a : b);
            log.info("coupon records flushed, rows={}, pending={}", batch.size(), queue.size());
        } catch (Exception e) {
            // 整批回队首重试，保证不丢
            batch.forEach(queue::add);
            log.error("coupon records flush failed, rows={} requeued", batch.size(), e);
        }
    }
}
