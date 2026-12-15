package com.powerbank.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.powerbank.common.CouponStatus;
import com.powerbank.common.OrderStatus;
import com.powerbank.config.PowerbankProperties;
import com.powerbank.entity.CouponRecord;
import com.powerbank.entity.ReconcileLog;
import com.powerbank.entity.RentOrder;
import com.powerbank.mapper.CabinetMapper;
import com.powerbank.mapper.CouponRecordMapper;
import com.powerbank.mapper.PowerbankMapper;
import com.powerbank.mapper.ReconcileLogMapper;
import com.powerbank.mapper.RentOrderMapper;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

@Service
public class StatsService {

    private final RentOrderMapper rentOrderMapper;
    private final CouponRecordMapper couponRecordMapper;
    private final ReconcileLogMapper reconcileLogMapper;
    private final CabinetMapper cabinetMapper;
    private final PowerbankMapper powerbankMapper;
    private final PowerbankProperties properties;

    public StatsService(RentOrderMapper rentOrderMapper,
                        CouponRecordMapper couponRecordMapper,
                        ReconcileLogMapper reconcileLogMapper,
                        CabinetMapper cabinetMapper,
                        PowerbankMapper powerbankMapper,
                        PowerbankProperties properties) {
        this.rentOrderMapper = rentOrderMapper;
        this.couponRecordMapper = couponRecordMapper;
        this.reconcileLogMapper = reconcileLogMapper;
        this.cabinetMapper = cabinetMapper;
        this.powerbankMapper = powerbankMapper;
        this.properties = properties;
    }

    public Map<String, Object> overview() {
        long total = rentOrderMapper.selectCount(null);
        long renting = countOrder(OrderStatus.RENTING);
        long waitReturn = countOrder(OrderStatus.WAIT_RETURN);
        long finished = countOrder(OrderStatus.FINISHED);
        long closed = countOrder(OrderStatus.CLOSED);
        long stuck = rentOrderMapper.selectCount(new LambdaQueryWrapper<RentOrder>()
                .in(RentOrder::getStatus, OrderStatus.RENTING, OrderStatus.WAIT_RETURN)
                .lt(RentOrder::getLastHeartbeat,
                        LocalDateTime.now().minusMinutes(properties.getOrder().getStuckMinutes())));

        long couponClaimed = couponRecordMapper.selectCount(null);
        long couponUsed = couponRecordMapper.selectCount(new LambdaQueryWrapper<CouponRecord>()
                .eq(CouponRecord::getStatus, CouponStatus.USED));
        long couponLocked = couponRecordMapper.selectCount(new LambdaQueryWrapper<CouponRecord>()
                .eq(CouponRecord::getStatus, CouponStatus.LOCKED));
        long couponUnused = couponRecordMapper.selectCount(new LambdaQueryWrapper<CouponRecord>()
                .eq(CouponRecord::getStatus, CouponStatus.UNUSED));

        long autoHandled = reconcileLogMapper.selectCount(new LambdaQueryWrapper<ReconcileLog>()
                .eq(ReconcileLog::getHandleType, ReconcileLog.AUTO));
        long manualHandled = reconcileLogMapper.selectCount(new LambdaQueryWrapper<ReconcileLog>()
                .eq(ReconcileLog::getHandleType, ReconcileLog.MANUAL));

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("cabinetCount", cabinetMapper.selectCount(null));
        result.put("powerbankCount", powerbankMapper.selectCount(null));
        result.put("totalOrders", total);
        result.put("renting", renting);
        result.put("waitReturn", waitReturn);
        result.put("finished", finished);
        result.put("closed", closed);
        result.put("stuckOrders", stuck);
        result.put("stuckRate", total == 0 ? 0 : Math.round(stuck * 10000.0 / total) / 100.0);
        result.put("couponClaimed", couponClaimed);
        result.put("couponUnused", couponUnused);
        result.put("couponLocked", couponLocked);
        result.put("couponUsed", couponUsed);
        result.put("reconcileAuto", autoHandled);
        result.put("reconcileManual", manualHandled);
        result.put("stuckMinutes", properties.getOrder().getStuckMinutes());
        return result;
    }

    private long countOrder(String status) {
        return rentOrderMapper.selectCount(new LambdaQueryWrapper<RentOrder>()
                .eq(RentOrder::getStatus, status));
    }
}
