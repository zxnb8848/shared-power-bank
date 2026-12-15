package com.powerbank.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.powerbank.common.BizException;
import com.powerbank.entity.Cabinet;
import com.powerbank.entity.CabinetSnapshot;
import com.powerbank.entity.Powerbank;
import com.powerbank.mapper.CabinetMapper;
import com.powerbank.mapper.CabinetSnapshotMapper;
import com.powerbank.mapper.PowerbankMapper;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class CabinetService {

    private final CabinetMapper cabinetMapper;
    private final PowerbankMapper powerbankMapper;
    private final CabinetSnapshotMapper cabinetSnapshotMapper;
    private final SlotCacheService slotCacheService;

    public CabinetService(CabinetMapper cabinetMapper,
                          PowerbankMapper powerbankMapper,
                          CabinetSnapshotMapper cabinetSnapshotMapper,
                          SlotCacheService slotCacheService) {
        this.cabinetMapper = cabinetMapper;
        this.powerbankMapper = powerbankMapper;
        this.cabinetSnapshotMapper = cabinetSnapshotMapper;
        this.slotCacheService = slotCacheService;
    }

    public Cabinet get(String cabinetNo) {
        Cabinet cabinet = cabinetMapper.selectById(cabinetNo);
        if (cabinet == null) {
            throw new BizException("柜机不存在");
        }
        return cabinet;
    }

    public Map<String, Object> detail(String cabinetNo) {
        Cabinet cabinet = get(cabinetNo);
        Map<Integer, Long> cache = slotCacheService.slots(cabinetNo);
        List<Map<String, Object>> slots = new ArrayList<>();
        int empty = 0;
        for (int i = 0; i < cabinet.getSlotTotal(); i++) {
            Long baoId = cache.get(i);
            if (baoId == null) {
                empty++;
            }
            Map<String, Object> slot = new LinkedHashMap<>();
            slot.put("slotNo", i);
            slot.put("baoId", baoId);
            slot.put("empty", baoId == null);
            slots.add(slot);
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("cabinetNo", cabinet.getCabinetNo());
        result.put("name", cabinet.getName());
        result.put("lng", cabinet.getLng());
        result.put("lat", cabinet.getLat());
        result.put("slotTotal", cabinet.getSlotTotal());
        result.put("emptySlots", empty);
        result.put("lastHeartbeat", cabinet.getLastHeartbeat());
        result.put("slots", slots);
        return result;
    }

    public void heartbeat(String cabinetNo) {
        Cabinet cabinet = get(cabinetNo);
        cabinet.setLastHeartbeat(LocalDateTime.now());
        cabinetMapper.updateById(cabinet);
    }

    public void reportSlot(String cabinetNo, Integer slotNo, Long baoId) {
        get(cabinetNo);
        CabinetSnapshot snapshot = new CabinetSnapshot();
        snapshot.setCabinetNo(cabinetNo);
        snapshot.setSlotNo(slotNo);
        snapshot.setBaoId(baoId);
        snapshot.setReportTime(LocalDateTime.now());
        cabinetSnapshotMapper.insert(snapshot);
        heartbeat(cabinetNo);
    }

    public void reportSnapshot(String cabinetNo, List<CabinetSnapshot> slots) {
        Cabinet cabinet = get(cabinetNo);
        LocalDateTime now = LocalDateTime.now();
        for (CabinetSnapshot slot : slots) {
            slot.setId(null);
            slot.setCabinetNo(cabinetNo);
            slot.setReportTime(now);
            cabinetSnapshotMapper.insert(slot);
        }
        cabinet.setLastHeartbeat(now);
        cabinetMapper.updateById(cabinet);
    }

    public Map<Integer, Long> latestSnapshot(String cabinetNo) {
        List<CabinetSnapshot> rows = cabinetSnapshotMapper.selectList(new LambdaQueryWrapper<CabinetSnapshot>()
                .eq(CabinetSnapshot::getCabinetNo, cabinetNo)
                .orderByDesc(CabinetSnapshot::getReportTime)
                .orderByDesc(CabinetSnapshot::getId)
                .last("limit 500"));
        Map<Integer, Long> latest = new LinkedHashMap<>();
        for (CabinetSnapshot row : rows) {
            latest.putIfAbsent(row.getSlotNo(), row.getBaoId());
        }
        return latest;
    }

    public Map<Integer, Long> localSlots(String cabinetNo) {
        List<Powerbank> list = powerbankMapper.selectList(new LambdaQueryWrapper<Powerbank>()
                .eq(Powerbank::getCabinetNo, cabinetNo)
                .eq(Powerbank::getStatus, Powerbank.IN_CABINET));
        Map<Integer, Long> slots = new LinkedHashMap<>();
        for (Powerbank powerbank : list) {
            if (powerbank.getSlotNo() != null) {
                slots.put(powerbank.getSlotNo(), powerbank.getBaoId());
            }
        }
        return slots;
    }

    public void rebuildSlotCache(String cabinetNo) {
        Cabinet cabinet = cabinetMapper.selectById(cabinetNo);
        if (cabinet == null) {
            return;
        }
        List<Powerbank> list = powerbankMapper.selectList(new LambdaQueryWrapper<Powerbank>()
                .eq(Powerbank::getCabinetNo, cabinetNo)
                .eq(Powerbank::getStatus, Powerbank.IN_CABINET));
        slotCacheService.rebuild(cabinetNo, list);
    }
}
