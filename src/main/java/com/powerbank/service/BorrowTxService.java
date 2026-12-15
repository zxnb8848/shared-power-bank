package com.powerbank.service;

import com.powerbank.common.BizException;
import com.powerbank.common.OrderStatus;
import com.powerbank.entity.Cabinet;
import com.powerbank.entity.CouponRecord;
import com.powerbank.entity.Powerbank;
import com.powerbank.entity.RentOrder;
import com.powerbank.mapper.CouponRecordMapper;
import com.powerbank.mapper.PowerbankMapper;
import com.powerbank.mapper.RentOrderMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.concurrent.ThreadLocalRandom;

@Service
public class BorrowTxService {

    private static final DateTimeFormatter ORDER_NO_FORMAT = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");

    private final RentOrderMapper rentOrderMapper;
    private final PowerbankMapper powerbankMapper;
    private final CouponRecordMapper couponRecordMapper;
    private final CouponService couponService;

    public BorrowTxService(RentOrderMapper rentOrderMapper,
                           PowerbankMapper powerbankMapper,
                           CouponRecordMapper couponRecordMapper,
                           CouponService couponService) {
        this.rentOrderMapper = rentOrderMapper;
        this.powerbankMapper = powerbankMapper;
        this.couponRecordMapper = couponRecordMapper;
        this.couponService = couponService;
    }

    @Transactional(rollbackFor = Exception.class)
    public RentOrder create(Long userId, Cabinet cabinet, Integer slotNo, Powerbank powerbank, Long couponRecordId) {
        LocalDateTime now = LocalDateTime.now();
        RentOrder order = new RentOrder();
        order.setOrderNo(nextOrderNo());
        order.setUserId(userId);
        order.setBaoId(powerbank.getBaoId());
        order.setOutCabinetNo(cabinet.getCabinetNo());
        order.setOutSlotNo(slotNo);
        order.setStatus(OrderStatus.RENTING);
        order.setStartTime(now);
        order.setLastHeartbeat(now);
        rentOrderMapper.insert(order);

        int rows = powerbankMapper.markBorrowed(powerbank.getBaoId());
        if (rows != 1) {
            throw new BizException("充电宝状态已变更，请重新扫码");
        }

        if (couponRecordId != null) {
            CouponRecord record = couponRecordMapper.selectById(couponRecordId);
            if (record == null || !record.getUserId().equals(userId)) {
                throw new BizException("券不可用");
            }
            if (record.getExpireAt() != null && record.getExpireAt().isBefore(now)) {
                throw new BizException("券已过期");
            }
            if (!couponService.lockForOrder(couponRecordId, order.getOrderNo())) {
                throw new BizException("券已被使用");
            }
            order.setCouponRecordId(couponRecordId);
            rentOrderMapper.updateById(order);
        }
        return order;
    }

    private String nextOrderNo() {
        return "R" + ORDER_NO_FORMAT.format(LocalDateTime.now())
                + String.format("%04d", ThreadLocalRandom.current().nextInt(10000));
    }
}
