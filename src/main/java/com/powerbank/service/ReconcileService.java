package com.powerbank.service;

import com.powerbank.common.OrderStatus;
import com.powerbank.entity.Cabinet;
import com.powerbank.entity.Powerbank;
import com.powerbank.entity.ReconcileLog;
import com.powerbank.entity.RentOrder;
import com.powerbank.mapper.CabinetMapper;
import com.powerbank.mapper.PowerbankMapper;
import com.powerbank.mapper.ReconcileLogMapper;
import com.powerbank.mapper.RentOrderMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class ReconcileService {

    private static final Logger log = LoggerFactory.getLogger(ReconcileService.class);

    private final CabinetMapper cabinetMapper;
    private final PowerbankMapper powerbankMapper;
    private final RentOrderMapper rentOrderMapper;
    private final ReconcileLogMapper reconcileLogMapper;
    private final CabinetService cabinetService;
    private final ReturnTxService returnTxService;

    public ReconcileService(CabinetMapper cabinetMapper,
                            PowerbankMapper powerbankMapper,
                            RentOrderMapper rentOrderMapper,
                            ReconcileLogMapper reconcileLogMapper,
                            CabinetService cabinetService,
                            ReturnTxService returnTxService) {
        this.cabinetMapper = cabinetMapper;
        this.powerbankMapper = powerbankMapper;
        this.rentOrderMapper = rentOrderMapper;
        this.reconcileLogMapper = reconcileLogMapper;
        this.cabinetService = cabinetService;
        this.returnTxService = returnTxService;
    }

    public Map<String, Object> run() {
        int auto = 0;
        int manual = 0;
        int cabinets = 0;

        List<Cabinet> all = cabinetMapper.selectList(null);
        for (Cabinet cabinet : all) {
            Map<Integer, Long> snapshot = cabinetService.latestSnapshot(cabinet.getCabinetNo());
            if (snapshot.isEmpty()) {
                continue;
            }
            cabinets++;
            Map<Integer, Long> local = cabinetService.localSlots(cabinet.getCabinetNo());

            for (Map.Entry<Integer, Long> entry : snapshot.entrySet()) {
                Integer slotNo = entry.getKey();
                Long baoId = entry.getValue();
                if (baoId != null) {
                    auto += handleDeviceHasBao(cabinet, slotNo, baoId);
                    manual += handleManualOnly(cabinet, slotNo, baoId);
                } else {
                    Long localBao = local.get(slotNo);
                    if (localBao != null) {
                        Powerbank powerbank = powerbankMapper.selectById(localBao);
                        if (powerbank != null && powerbank.getStatus() != null
                                && powerbank.getStatus() == Powerbank.IN_CABINET) {
                            powerbankMapper.markPendingCheck(localBao);
                        }
                        saveLog(cabinet.getCabinetNo(), slotNo, localBao, null,
                                ReconcileLog.DEVICE_SLOT_EMPTY, ReconcileLog.MANUAL);
                        manual++;
                    }
                }
            }
            cabinetService.rebuildSlotCache(cabinet.getCabinetNo());
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("cabinets", cabinets);
        result.put("autoHandled", auto);
        result.put("manualHandled", manual);
        result.put("totalDiff", auto + manual);
        log.info("reconcile finished, cabinets={}, auto={}, manual={}", cabinets, auto, manual);
        return result;
    }

    private int handleDeviceHasBao(Cabinet cabinet, Integer slotNo, Long baoId) {
        Powerbank powerbank = powerbankMapper.selectById(baoId);
        if (powerbank == null) {
            return 0;
        }
        boolean inPlace = powerbank.getStatus() != null
                && powerbank.getStatus() == Powerbank.IN_CABINET
                && cabinet.getCabinetNo().equals(powerbank.getCabinetNo())
                && slotNo.equals(powerbank.getSlotNo());
        if (inPlace) {
            return 0;
        }

        if (powerbank.getStatus() != null && powerbank.getStatus() == Powerbank.BORROWED) {
            RentOrder order = rentOrderMapper.selectActiveByBao(baoId);
            if (order != null) {
                try {
                    returnTxService.confirm(order.getOrderNo(), cabinet.getCabinetNo(),
                            slotNo, OrderStatus.CLOSE_RECON);
                    saveLog(cabinet.getCabinetNo(), slotNo, baoId, order.getOrderNo(),
                            ReconcileLog.DEVICE_HAS_BAO, ReconcileLog.AUTO);
                    return 1;
                } catch (RuntimeException e) {
                    saveLog(cabinet.getCabinetNo(), slotNo, baoId, order.getOrderNo(),
                            ReconcileLog.DEVICE_HAS_BAO, ReconcileLog.MANUAL);
                    return 0;
                }
            }
        }

        try {
            powerbankMapper.markReturned(baoId, cabinet.getCabinetNo(), slotNo);
            saveLog(cabinet.getCabinetNo(), slotNo, baoId, null,
                    ReconcileLog.SLOT_MISMATCH, ReconcileLog.AUTO);
            return 1;
        } catch (DuplicateKeyException e) {
            saveLog(cabinet.getCabinetNo(), slotNo, baoId, null,
                    ReconcileLog.SLOT_MISMATCH, ReconcileLog.MANUAL);
            return 0;
        }
    }

    private int handleManualOnly(Cabinet cabinet, Integer slotNo, Long baoId) {
        Powerbank powerbank = powerbankMapper.selectById(baoId);
        if (powerbank != null) {
            return 0;
        }
        saveLog(cabinet.getCabinetNo(), slotNo, baoId, null,
                ReconcileLog.SLOT_MISMATCH, ReconcileLog.MANUAL);
        return 1;
    }

    private void saveLog(String cabinetNo, Integer slotNo, Long baoId, String orderNo,
                         String diffType, String handleType) {
        ReconcileLog entity = new ReconcileLog();
        entity.setCabinetNo(cabinetNo);
        entity.setSlotNo(slotNo);
        entity.setBaoId(baoId);
        entity.setOrderNo(orderNo);
        entity.setDiffType(diffType);
        entity.setHandleType(handleType);
        entity.setCreatedAt(LocalDateTime.now());
        reconcileLogMapper.insert(entity);
    }
}
