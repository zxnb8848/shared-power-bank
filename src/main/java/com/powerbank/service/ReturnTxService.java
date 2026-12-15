package com.powerbank.service;

import com.powerbank.common.BizException;
import com.powerbank.common.OrderStatus;
import com.powerbank.config.PowerbankProperties;
import com.powerbank.dto.ReturnTicket;
import com.powerbank.entity.RentOrder;
import com.powerbank.mapper.PowerbankMapper;
import com.powerbank.mapper.RentOrderMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;

@Service
public class ReturnTxService {

    private final RentOrderMapper rentOrderMapper;
    private final PowerbankMapper powerbankMapper;
    private final CouponService couponService;
    private final FeeCalculator feeCalculator;
    private final PowerbankProperties properties;

    public ReturnTxService(RentOrderMapper rentOrderMapper,
                           PowerbankMapper powerbankMapper,
                           CouponService couponService,
                           FeeCalculator feeCalculator,
                           PowerbankProperties properties) {
        this.rentOrderMapper = rentOrderMapper;
        this.powerbankMapper = powerbankMapper;
        this.couponService = couponService;
        this.feeCalculator = feeCalculator;
        this.properties = properties;
    }

    @Transactional(rollbackFor = Exception.class)
    public void markWaitReturn(Long orderId, String cabinetNo, Integer slotNo) {
        RentOrder order = rentOrderMapper.selectById(orderId);
        if (order == null) {
            throw new BizException("订单不存在");
        }
        if (!OrderStatus.RENTING.equals(order.getStatus())) {
            throw new BizException("订单状态不允许归还");
        }
        order.setStatus(OrderStatus.WAIT_RETURN);
        order.setInCabinetNo(cabinetNo);
        order.setInSlotNo(slotNo);
        order.setLastHeartbeat(LocalDateTime.now());
        rentOrderMapper.updateById(order);
    }

    @Transactional(rollbackFor = Exception.class)
    public ReturnTicket confirm(String orderNo, String cabinetNo, Integer slotNo, String closeType) {
        RentOrder order = rentOrderMapper.selectByOrderNo(orderNo);
        if (order == null) {
            throw new BizException("订单不存在");
        }
        if (OrderStatus.FINISHED.equals(order.getStatus())) {
            return new ReturnTicket(orderNo, order.getInCabinetNo(), order.getInSlotNo(), order.getStatus());
        }
        if (!OrderStatus.RENTING.equals(order.getStatus()) && !OrderStatus.WAIT_RETURN.equals(order.getStatus())) {
            throw new BizException("订单状态不允许归还");
        }

        LocalDateTime end = LocalDateTime.now();
        BigDecimal amount = feeCalculator.calc(order.getStartTime(), end);
        BigDecimal discount = BigDecimal.ZERO;
        if (order.getCouponRecordId() != null && couponService.useForOrder(orderNo)) {
            discount = couponService.discountOf(order.getCouponRecordId());
        }
        BigDecimal payable = amount.subtract(discount).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);

        order.setStatus(OrderStatus.FINISHED);
        order.setEndTime(end);
        order.setInCabinetNo(cabinetNo);
        order.setInSlotNo(slotNo);
        order.setAmount(payable);
        order.setCloseType(closeType);
        order.setLastHeartbeat(end);
        rentOrderMapper.updateById(order);

        powerbankMapper.markReturned(order.getBaoId(), cabinetNo, slotNo);
        return new ReturnTicket(orderNo, cabinetNo, slotNo, OrderStatus.FINISHED);
    }

    @Transactional(rollbackFor = Exception.class)
    public void forceClose(String orderNo, String closeType) {
        RentOrder order = rentOrderMapper.selectByOrderNo(orderNo);
        if (order == null) {
            return;
        }
        if (OrderStatus.FINISHED.equals(order.getStatus()) || OrderStatus.CLOSED.equals(order.getStatus())) {
            return;
        }

        LocalDateTime now = LocalDateTime.now();
        LocalDateTime end = order.getLastHeartbeat() == null ? now : order.getLastHeartbeat();
        end = end.plusMinutes(properties.getOrder().getCloseGraceMinutes());
        if (end.isAfter(now)) {
            end = now;
        }
        BigDecimal amount = feeCalculator.calc(order.getStartTime(), end);

        if (order.getCouponRecordId() != null) {
            couponService.releaseForOrder(orderNo);
        }

        order.setStatus(OrderStatus.CLOSED);
        order.setEndTime(end);
        order.setAmount(amount);
        order.setCloseType(closeType);
        rentOrderMapper.updateById(order);

        powerbankMapper.markPendingCheck(order.getBaoId());
    }
}
