package com.powerbank.service;

import com.powerbank.common.BizException;
import com.powerbank.common.OrderStatus;
import com.powerbank.dto.ReturnTicket;
import com.powerbank.entity.Cabinet;
import com.powerbank.entity.RentOrder;
import com.powerbank.mapper.CabinetMapper;
import com.powerbank.mapper.RentOrderMapper;
import org.springframework.stereotype.Service;

@Service
public class ReturnService {

    private final RentOrderMapper rentOrderMapper;
    private final CabinetMapper cabinetMapper;
    private final SlotCacheService slotCacheService;
    private final ReturnTxService returnTxService;

    public ReturnService(RentOrderMapper rentOrderMapper,
                         CabinetMapper cabinetMapper,
                         SlotCacheService slotCacheService,
                         ReturnTxService returnTxService) {
        this.rentOrderMapper = rentOrderMapper;
        this.cabinetMapper = cabinetMapper;
        this.slotCacheService = slotCacheService;
        this.returnTxService = returnTxService;
    }

    public ReturnTicket requestReturn(Long userId, String cabinetNo) {
        RentOrder order = rentOrderMapper.selectActiveByUser(userId);
        if (order == null) {
            throw new BizException("没有进行中的订单");
        }
        if (OrderStatus.WAIT_RETURN.equals(order.getStatus())) {
            return new ReturnTicket(order.getOrderNo(), order.getInCabinetNo(),
                    order.getInSlotNo(), order.getStatus());
        }

        Cabinet cabinet = cabinetMapper.selectById(cabinetNo);
        if (cabinet == null || cabinet.getStatus() == null || cabinet.getStatus() == 0) {
            throw new BizException("柜机不可用");
        }

        int slotNo = slotCacheService.alloc(cabinetNo, order.getBaoId(), cabinet.getSlotTotal());
        if (slotNo < 0) {
            throw new BizException(409, "该柜机已满，请选择附近其他柜机");
        }

        try {
            returnTxService.markWaitReturn(order.getId(), cabinetNo, slotNo);
        } catch (RuntimeException e) {
            slotCacheService.release(cabinetNo, slotNo, order.getBaoId());
            throw e;
        }
        return new ReturnTicket(order.getOrderNo(), cabinetNo, slotNo, OrderStatus.WAIT_RETURN);
    }

    public ReturnTicket confirm(String orderNo, String cabinetNo, Integer slotNo) {
        RentOrder order = rentOrderMapper.selectByOrderNo(orderNo);
        if (order == null) {
            throw new BizException("订单不存在");
        }
        Cabinet cabinet = cabinetMapper.selectById(cabinetNo);
        if (cabinet == null) {
            throw new BizException("柜机不存在");
        }

        Integer target = slotNo;
        if (target == null) {
            if (order.getInSlotNo() != null && cabinetNo.equals(order.getInCabinetNo())) {
                target = order.getInSlotNo();
            } else {
                target = slotCacheService.alloc(cabinetNo, order.getBaoId(), cabinet.getSlotTotal());
                if (target < 0) {
                    throw new BizException(409, "该柜机已满");
                }
            }
        }

        if (!slotCacheService.put(cabinetNo, target, order.getBaoId())) {
            throw new BizException(409, "槽位已被占用");
        }
        return returnTxService.confirm(orderNo, cabinetNo, target, OrderStatus.CLOSE_USER);
    }
}
