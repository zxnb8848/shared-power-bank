package com.powerbank.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.powerbank.common.OrderStatus;
import com.powerbank.config.PowerbankProperties;
import com.powerbank.entity.RentOrder;
import com.powerbank.mapper.RentOrderMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;

@Service
public class OrderCloseService {

    private static final Logger log = LoggerFactory.getLogger(OrderCloseService.class);

    private final RentOrderMapper rentOrderMapper;
    private final ReturnTxService returnTxService;
    private final PowerbankProperties properties;

    public OrderCloseService(RentOrderMapper rentOrderMapper,
                             ReturnTxService returnTxService,
                             PowerbankProperties properties) {
        this.rentOrderMapper = rentOrderMapper;
        this.returnTxService = returnTxService;
        this.properties = properties;
    }

    public int closeTimeoutOrders() {
        LocalDateTime threshold = LocalDateTime.now()
                .minusMinutes(properties.getOrder().getStuckMinutes());
        List<RentOrder> orders = rentOrderMapper.selectList(new LambdaQueryWrapper<RentOrder>()
                .in(RentOrder::getStatus, OrderStatus.RENTING, OrderStatus.WAIT_RETURN)
                .lt(RentOrder::getLastHeartbeat, threshold)
                .orderByAsc(RentOrder::getId));

        int closed = 0;
        for (RentOrder order : orders) {
            try {
                if (OrderStatus.WAIT_RETURN.equals(order.getStatus())
                        && order.getInCabinetNo() != null && order.getInSlotNo() != null) {
                    returnTxService.confirm(order.getOrderNo(), order.getInCabinetNo(),
                            order.getInSlotNo(), OrderStatus.CLOSE_AUTO);
                } else {
                    returnTxService.forceClose(order.getOrderNo(), OrderStatus.CLOSE_AUTO);
                }
                closed++;
            } catch (RuntimeException e) {
                log.warn("close timeout order failed, orderNo={}, reason={}", order.getOrderNo(), e.getMessage());
            }
        }
        if (closed > 0) {
            log.info("timeout close finished, closed={}", closed);
        }
        return closed;
    }
}
