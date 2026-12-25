package com.powerbank.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.powerbank.common.BizException;
import com.powerbank.common.CouponStatus;
import com.powerbank.dto.ClaimResult;
import com.powerbank.entity.Coupon;
import com.powerbank.entity.CouponRecord;
import com.powerbank.mapper.CouponMapper;
import com.powerbank.mapper.CouponRecordMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class CouponService {

    private static final Logger log = LoggerFactory.getLogger(CouponService.class);

    private static final String STOCK_KEY_PREFIX = "coupon:stock:";
    private static final String USER_KEY_PREFIX = "coupon:users:";
    private static final String INIT_LOCK_PREFIX = "coupon:init:lock:";
    private static final String CLAIM_LOCK_PREFIX = "coupon:claim:lock:";
    private static final long COUPON_CACHE_TTL_MS = 60_000L;
    private static final long LOCK_WAIT_MS = 30_000L;

    /** 释放锁必须校验 token，否则 A 的锁可能被 B 删掉，出现两人同时持锁。 */
    private static final DefaultRedisScript<Long> UNLOCK_SCRIPT = new DefaultRedisScript<>(
            "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
            Long.class);

    private final Map<Long, CachedCoupon> couponCache = new ConcurrentHashMap<>();

    private record CachedCoupon(Coupon coupon, long expireAt) {
    }

    private final CouponMapper couponMapper;
    private final CouponRecordMapper couponRecordMapper;
    private final StringRedisTemplate redis;
    private final DefaultRedisScript<Long> couponClaimScript;
    private final DefaultRedisScript<Long> couponRollbackScript;
    private final CouponClaimBuffer claimBuffer;

    public CouponService(CouponMapper couponMapper,
                         CouponRecordMapper couponRecordMapper,
                         StringRedisTemplate redis,
                         DefaultRedisScript<Long> couponClaimScript,
                         DefaultRedisScript<Long> couponRollbackScript,
                         CouponClaimBuffer claimBuffer) {
        this.couponMapper = couponMapper;
        this.couponRecordMapper = couponRecordMapper;
        this.redis = redis;
        this.couponClaimScript = couponClaimScript;
        this.couponRollbackScript = couponRollbackScript;
        this.claimBuffer = claimBuffer;
    }

    public ClaimResult claim(Long userId, Long couponId) {
        Coupon coupon = loadCoupon(couponId);
        if (coupon == null || coupon.getStatus() == null || coupon.getStatus() != 1) {
            throw new BizException("活动不存在或已下线");
        }
        LocalDateTime now = LocalDateTime.now();
        if (coupon.getBeginTime() != null && now.isBefore(coupon.getBeginTime())) {
            throw new BizException("活动尚未开始");
        }
        if (coupon.getEndTime() != null && now.isAfter(coupon.getEndTime())) {
            throw new BizException("活动已结束");
        }

        // 快路径：库存与「是否已领」都由 Lua 原子判断，命中即返回，不碰数据库。
        long result = claimInRedis(coupon, userId);
        if (result == -1) {
            initStock(coupon);
            result = claimInRedis(coupon, userId);
        }
        if (result == -1) {
            throw new BizException(503, "券库存正在初始化，请稍后重试");
        }
        if (result == 0) {
            throw new BizException(409, "券已抢完");
        }
        if (result == -2) {
            CouponRecord record = findRecord(couponId, userId);
            if (record == null) {
                throw new BizException(409, "您已领取过该券");
            }
            return toResult(record, false);
        }

        try {
            CouponRecord record = new CouponRecord();
            record.setCouponId(couponId);
            record.setUserId(userId);
            record.setStatus(CouponStatus.UNUSED);
            record.setExpireAt(now.plusHours(coupon.getValidHours() == null ? 24 : coupon.getValidHours()));
            couponRecordMapper.insert(record);
            couponMapper.decreaseStock(couponId);
            return toResult(record, true);
        } catch (DuplicateKeyException e) {
            rollback(couponId, userId);
            CouponRecord record = findRecord(couponId, userId);
            if (record == null) {
                throw new BizException(409, "您已领取过该券");
            }
            return toResult(record, false);
        }
    }

    /**
     * 对照组：不经过 Redis 前置，直接靠「条件 UPDATE + 唯一键」兜底。
     * 只用于压测对比，生产走 {@link #claim}。
     */
    public ClaimResult claimNaive(Long userId, Long couponId) {
        Coupon coupon = couponMapper.selectById(couponId);
        if (coupon == null || coupon.getStatus() == null || coupon.getStatus() != 1) {
            throw new BizException("活动不存在或已下线");
        }
        LocalDateTime now = LocalDateTime.now();
        if (coupon.getBeginTime() != null && now.isBefore(coupon.getBeginTime())) {
            throw new BizException("活动尚未开始");
        }
        if (coupon.getEndTime() != null && now.isAfter(coupon.getEndTime())) {
            throw new BizException("活动已结束");
        }
        CouponRecord exist = findRecord(couponId, userId);
        if (exist != null) {
            return toResult(exist, false);
        }
        if (couponMapper.decreaseStock(couponId) == 0) {
            throw new BizException(409, "券已抢完");
        }
        try {
            CouponRecord record = new CouponRecord();
            record.setCouponId(couponId);
            record.setUserId(userId);
            record.setStatus(CouponStatus.UNUSED);
            record.setExpireAt(now.plusHours(coupon.getValidHours() == null ? 24 : coupon.getValidHours()));
            couponRecordMapper.insert(record);
            return toResult(record, true);
        } catch (DuplicateKeyException e) {
            couponMapper.increaseStock(couponId);
            CouponRecord record = findRecord(couponId, userId);
            if (record == null) {
                throw new BizException(409, "您已领取过该券");
            }
            return toResult(record, false);
        }
    }

    /**
     * 对照组：Redis 分布式锁串行化。SETNX 拿锁 + 自旋等待，锁内完成查重、扣减、落库。
     * 只用于压测对比，生产走 {@link #claim}。
     */
    public ClaimResult claimLock(Long userId, Long couponId) {
        Coupon coupon = loadCoupon(couponId);
        if (coupon == null || coupon.getStatus() == null || coupon.getStatus() != 1) {
            throw new BizException("活动不存在或已下线");
        }
        LocalDateTime now = LocalDateTime.now();
        if (coupon.getBeginTime() != null && now.isBefore(coupon.getBeginTime())) {
            throw new BizException("活动尚未开始");
        }
        if (coupon.getEndTime() != null && now.isAfter(coupon.getEndTime())) {
            throw new BizException("活动已结束");
        }

        String lockKey = CLAIM_LOCK_PREFIX + couponId;
        String token = UUID.randomUUID().toString();
        long deadline = System.currentTimeMillis() + LOCK_WAIT_MS;
        boolean locked = false;
        while (System.currentTimeMillis() < deadline) {
            if (Boolean.TRUE.equals(redis.opsForValue().setIfAbsent(lockKey, token, Duration.ofSeconds(10)))) {
                locked = true;
                break;
            }
            try {
                Thread.sleep(2L);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            }
        }
        if (!locked) {
            throw new BizException(503, "当前领券人数过多，请稍后重试");
        }

        try {
            CouponRecord exist = findRecord(couponId, userId);
            if (exist != null) {
                return toResult(exist, false);
            }
            if (couponMapper.decreaseStock(couponId) == 0) {
                throw new BizException(409, "券已抢完");
            }
            CouponRecord record = new CouponRecord();
            record.setCouponId(couponId);
            record.setUserId(userId);
            record.setStatus(CouponStatus.UNUSED);
            record.setExpireAt(now.plusHours(coupon.getValidHours() == null ? 24 : coupon.getValidHours()));
            try {
                couponRecordMapper.insert(record);
            } catch (DuplicateKeyException e) {
                couponMapper.increaseStock(couponId);
                throw new BizException(409, "您已领取过该券");
            }
            return toResult(record, true);
        } finally {
            redis.execute(UNLOCK_SCRIPT, List.of(lockKey), token);
        }
    }

    /** 活动配置是低频变更的静态数据，进程内缓存 60 秒，让领取快路径完全不查库。 */
    private Coupon loadCoupon(Long couponId) {
        CachedCoupon cached = couponCache.get(couponId);
        if (cached != null && cached.expireAt() > System.currentTimeMillis()) {
            return cached.coupon();
        }
        Coupon coupon = couponMapper.selectById(couponId);
        if (coupon != null) {
            couponCache.put(couponId, new CachedCoupon(coupon, System.currentTimeMillis() + COUPON_CACHE_TTL_MS));
        }
        return coupon;
    }

    /** 压测复位：清空领取记录、重置库存、删掉 Redis 前置缓存。 */
    public int reset(Long couponId, int stock) {
        int removed = couponRecordMapper.delete(new LambdaQueryWrapper<CouponRecord>()
                .eq(CouponRecord::getCouponId, couponId));
        Coupon coupon = couponMapper.selectById(couponId);
        if (coupon != null) {
            coupon.setTotalStock(stock);
            coupon.setRemainStock(stock);
            couponMapper.updateById(coupon);
        }
        redis.delete(Arrays.asList(stockKey(couponId), userKey(couponId), CLAIM_LOCK_PREFIX + couponId));
        couponCache.remove(couponId);
        if (coupon != null) {
            initStock(coupon);   // 复位后立刻预热，避免压测首屏请求走冷启动分支
        }
        log.info("coupon reset, couponId={}, stock={}, removedRecords={}", couponId, stock, removed);
        return removed;
    }

    /**
     * 后台新建券活动：coupon.id 没有自增，这里取 max(id)+1；创建后立刻预热 Redis 库存，
     * 避免第一位领取的用户走冷启动分支。
     */
    public Coupon create(String name, BigDecimal discountAmount, int totalStock, int validHours, int validDays) {
        LocalDateTime now = LocalDateTime.now().withNano(0);
        Coupon coupon = new Coupon();
        coupon.setId(couponMapper.selectMaxId() + 1);
        coupon.setName(name.trim());
        coupon.setTotalStock(totalStock);
        coupon.setRemainStock(totalStock);
        coupon.setDiscountAmount(discountAmount);
        coupon.setValidHours(validHours);
        coupon.setStatus(1);
        coupon.setBeginTime(now);
        coupon.setEndTime(now.plusDays(validDays));
        couponMapper.insert(coupon);
        couponCache.remove(coupon.getId());
        initStock(coupon);
        log.info("coupon created, couponId={}, name={}, stock={}", coupon.getId(), coupon.getName(), totalStock);
        return coupon;
    }

    /** 后台上架 / 下架券活动：status = 1 上架，0 下架；改完清掉进程内缓存，领取接口立刻生效。 */
    public Coupon changeStatus(Long couponId, int status) {
        Coupon coupon = couponMapper.selectById(couponId);
        if (coupon == null) {
            throw new BizException(404, "券活动不存在");
        }
        coupon.setStatus(status);
        couponMapper.updateById(coupon);
        couponCache.remove(couponId);
        if (status == 1) {
            initStock(coupon);
        }
        log.info("coupon status changed, couponId={}, status={}", couponId, status);
        return coupon;
    }

    /**
     * 生产路径：Redis 预扣成功即返回，记录进本地队列批量落库，请求线程不碰数据库。
     * 主键由应用侧预生成，所以能立刻把 recordId 返回给客户端用于下单抵扣。
     */
    public ClaimResult claimAsync(Long userId, Long couponId) {
        Coupon coupon = loadCoupon(couponId);
        if (coupon == null || coupon.getStatus() == null || coupon.getStatus() != 1) {
            throw new BizException("活动不存在或已下线");
        }
        LocalDateTime now = LocalDateTime.now();
        if (coupon.getBeginTime() != null && now.isBefore(coupon.getBeginTime())) {
            throw new BizException("活动尚未开始");
        }
        if (coupon.getEndTime() != null && now.isAfter(coupon.getEndTime())) {
            throw new BizException("活动已结束");
        }
        long result = claimInRedis(coupon, userId);
        if (result == -1) {
            initStock(coupon);
            result = claimInRedis(coupon, userId);
        }
        if (result == -1) {
            throw new BizException(503, "券库存正在初始化，请稍后重试");
        }
        if (result == 0) {
            throw new BizException(409, "券已抢完");
        }
        if (result == -2) {
            CouponRecord record = findRecord(couponId, userId);
            if (record == null) {
                throw new BizException(409, "您已领取过该券");
            }
            return toResult(record, false);
        }
        CouponRecord record = new CouponRecord();
        record.setId(claimBuffer.nextId());
        record.setCouponId(couponId);
        record.setUserId(userId);
        record.setStatus(CouponStatus.UNUSED);
        record.setExpireAt(now.plusHours(coupon.getValidHours() == null ? 24 : coupon.getValidHours()));
        claimBuffer.offer(record);
        return toResult(record, true);
    }

    public List<CouponRecord> listByUser(Long userId) {        return couponRecordMapper.selectList(new LambdaQueryWrapper<CouponRecord>()
                .eq(CouponRecord::getUserId, userId)
                .orderByDesc(CouponRecord::getId));
    }

    public boolean lockForOrder(Long recordId, String orderNo) {
        return couponRecordMapper.changeStatus(recordId, CouponStatus.UNUSED, CouponStatus.LOCKED, orderNo) == 1;
    }

    public boolean useForOrder(String orderNo) {
        return couponRecordMapper.changeStatusByOrder(orderNo, CouponStatus.LOCKED, CouponStatus.USED) == 1;
    }

    public boolean releaseForOrder(String orderNo) {
        return couponRecordMapper.changeStatusByOrder(orderNo, CouponStatus.LOCKED, CouponStatus.UNUSED) == 1;
    }

    public BigDecimal discountOf(Long recordId) {
        if (recordId == null) {
            return BigDecimal.ZERO;
        }
        CouponRecord record = couponRecordMapper.selectById(recordId);
        if (record == null) {
            return BigDecimal.ZERO;
        }
        Coupon coupon = couponMapper.selectById(record.getCouponId());
        if (coupon == null || coupon.getDiscountAmount() == null) {
            return BigDecimal.ZERO;
        }
        return coupon.getDiscountAmount();
    }

    public int expireUnused() {
        return couponRecordMapper.expireUnused();
    }

    public void initStock(Coupon coupon) {
        Long couponId = coupon.getId();
        String lockKey = INIT_LOCK_PREFIX + couponId;
        String token = UUID.randomUUID().toString();
        Boolean locked = redis.opsForValue().setIfAbsent(lockKey, token, Duration.ofSeconds(10));
        if (!Boolean.TRUE.equals(locked)) {
            awaitStock(couponId);
            return;
        }
        try {
            if (Boolean.TRUE.equals(redis.hasKey(stockKey(couponId)))) {
                return;
            }
            int remain = coupon.getRemainStock() == null ? 0 : coupon.getRemainStock();
            String tmpStockKey = stockKey(couponId) + ":init";
            String tmpUserKey = userKey(couponId) + ":init";
            redis.delete(tmpStockKey);
            redis.delete(tmpUserKey);
            redis.opsForValue().set(tmpStockKey, String.valueOf(remain));
            List<CouponRecord> records = couponRecordMapper.selectList(new LambdaQueryWrapper<CouponRecord>()
                    .eq(CouponRecord::getCouponId, couponId));
            if (records.isEmpty()) {
                redis.delete(userKey(couponId));
            } else {
                String[] userIds = records.stream()
                        .map(record -> String.valueOf(record.getUserId()))
                        .toArray(String[]::new);
                redis.opsForSet().add(tmpUserKey, userIds);
                redis.rename(tmpUserKey, userKey(couponId));
            }
            redis.rename(tmpStockKey, stockKey(couponId));
            log.info("coupon stock initialized, couponId={}, stock={}, claimed={}", couponId, remain, records.size());
        } finally {
            releaseLock(lockKey, token);
        }
    }

    private void awaitStock(Long couponId) {
        for (int i = 0; i < 20; i++) {
            if (Boolean.TRUE.equals(redis.hasKey(stockKey(couponId)))) {
                return;
            }
            try {
                Thread.sleep(100L);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return;
            }
        }
    }

    private void releaseLock(String lockKey, String token) {
        if (token.equals(redis.opsForValue().get(lockKey))) {
            redis.delete(lockKey);
        }
    }

    private long claimInRedis(Coupon coupon, Long userId) {
        Long result = redis.execute(couponClaimScript,
                Arrays.asList(stockKey(coupon.getId()), userKey(coupon.getId())),
                String.valueOf(userId));
        return result == null ? -1 : result;
    }

    private void rollback(Long couponId, Long userId) {
        redis.execute(couponRollbackScript,
                Arrays.asList(stockKey(couponId), userKey(couponId)),
                String.valueOf(userId));
    }

    private CouponRecord findRecord(Long couponId, Long userId) {
        return couponRecordMapper.selectOne(new LambdaQueryWrapper<CouponRecord>()
                .eq(CouponRecord::getCouponId, couponId)
                .eq(CouponRecord::getUserId, userId)
                .last("limit 1"));
    }

    private ClaimResult toResult(CouponRecord record, boolean firstClaim) {
        return new ClaimResult(record.getId(), record.getCouponId(), record.getStatus(),
                record.getExpireAt(), firstClaim);
    }

    private String stockKey(Long couponId) {
        return STOCK_KEY_PREFIX + couponId;
    }

    private String userKey(Long couponId) {
        return USER_KEY_PREFIX + couponId;
    }
}
