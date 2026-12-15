package com.powerbank.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.powerbank.common.BizException;
import com.powerbank.entity.Cabinet;
import com.powerbank.entity.Powerbank;
import com.powerbank.entity.RentOrder;
import com.powerbank.mapper.CabinetMapper;
import com.powerbank.mapper.PowerbankMapper;
import com.powerbank.mapper.RentOrderMapper;
import org.springframework.stereotype.Service;

@Service
public class BorrowService {

    private final CabinetMapper cabinetMapper;
    private final PowerbankMapper powerbankMapper;
    private final RentOrderMapper rentOrderMapper;
    private final SlotCacheService slotCacheService;
    private final BorrowTxService borrowTxService;

    public BorrowService(CabinetMapper cabinetMapper,
                         PowerbankMapper powerbankMapper,
                         RentOrderMapper rentOrderMapper,
                         SlotCacheService slotCacheService,
                         BorrowTxService borrowTxService) {
        this.cabinetMapper = cabinetMapper;
        this.powerbankMapper = powerbankMapper;
        this.rentOrderMapper = rentOrderMapper;
        this.slotCacheService = slotCacheService;
        this.borrowTxService = borrowTxService;
    }

    public RentOrder borrow(Long userId, String cabinetNo, Integer slotNo, Long couponRecordId) {
        RentOrder active = rentOrderMapper.selectActiveByUser(userId);
        if (active != null) {
            throw new BizException("存在未完成的订单：" + active.getOrderNo());
        }

        Cabinet cabinet = cabinetMapper.selectById(cabinetNo);
        if (cabinet == null || cabinet.getStatus() == null || cabinet.getStatus() == 0) {
            throw new BizException("柜机不可用");
        }

        Powerbank powerbank = powerbankMapper.selectOne(new LambdaQueryWrapper<Powerbank>()
                .eq(Powerbank::getCabinetNo, cabinetNo)
                .eq(Powerbank::getSlotNo, slotNo)
                .eq(Powerbank::getStatus, Powerbank.IN_CABINET)
                .last("limit 1"));
        if (powerbank == null) {
            throw new BizException("该槽位没有可借出的充电宝");
        }

        if (!slotCacheService.take(cabinetNo, slotNo, powerbank.getBaoId())) {
            throw new BizException(409, "该槽位已被占用，请重新选择");
        }

        try {
            return borrowTxService.create(userId, cabinet, slotNo, powerbank, couponRecordId);
        } catch (RuntimeException e) {
            slotCacheService.put(cabinetNo, slotNo, powerbank.getBaoId());
            throw e;
        }
    }
}
