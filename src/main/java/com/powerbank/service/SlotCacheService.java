package com.powerbank.service;

import com.powerbank.entity.Cabinet;
import com.powerbank.entity.Powerbank;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Service;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class SlotCacheService {

    public static final String SLOT_KEY_PREFIX = "cab:slots:";

    private final StringRedisTemplate redis;
    private final DefaultRedisScript<Long> slotAllocScript;
    private final DefaultRedisScript<Long> slotReleaseScript;
    private final DefaultRedisScript<Long> slotTakeScript;
    private final DefaultRedisScript<Long> slotPutScript;

    public SlotCacheService(StringRedisTemplate redis,
                            DefaultRedisScript<Long> slotAllocScript,
                            DefaultRedisScript<Long> slotReleaseScript,
                            DefaultRedisScript<Long> slotTakeScript,
                            DefaultRedisScript<Long> slotPutScript) {
        this.redis = redis;
        this.slotAllocScript = slotAllocScript;
        this.slotReleaseScript = slotReleaseScript;
        this.slotTakeScript = slotTakeScript;
        this.slotPutScript = slotPutScript;
    }

    public static String key(String cabinetNo) {
        return SLOT_KEY_PREFIX + cabinetNo;
    }

    public Integer alloc(String cabinetNo, Long baoId, int slotTotal) {
        Long result = redis.execute(slotAllocScript,
                Collections.singletonList(key(cabinetNo)),
                String.valueOf(baoId), String.valueOf(slotTotal));
        return result == null ? -1 : result.intValue();
    }

    public boolean release(String cabinetNo, Integer slotNo, Long baoId) {
        Long result = redis.execute(slotReleaseScript,
                Collections.singletonList(key(cabinetNo)),
                String.valueOf(slotNo), String.valueOf(baoId));
        return result != null && result == 1L;
    }

    public boolean take(String cabinetNo, Integer slotNo, Long baoId) {
        Long result = redis.execute(slotTakeScript,
                Collections.singletonList(key(cabinetNo)),
                String.valueOf(slotNo), String.valueOf(baoId));
        return result != null && result == 1L;
    }

    public boolean put(String cabinetNo, Integer slotNo, Long baoId) {
        Long result = redis.execute(slotPutScript,
                Collections.singletonList(key(cabinetNo)),
                String.valueOf(slotNo), String.valueOf(baoId));
        return result != null && result == 1L;
    }

    public long occupied(String cabinetNo) {
        Long size = redis.opsForHash().size(key(cabinetNo));
        return size == null ? 0 : size;
    }

    public int emptySlots(Cabinet cabinet) {
        int total = cabinet.getSlotTotal() == null ? 0 : cabinet.getSlotTotal();
        return (int) Math.max(0, total - occupied(cabinet.getCabinetNo()));
    }

    public Map<Integer, Long> slots(String cabinetNo) {
        Map<Object, Object> entries = redis.opsForHash().entries(key(cabinetNo));
        Map<Integer, Long> result = new LinkedHashMap<>();
        entries.forEach((k, v) -> {
            try {
                result.put(Integer.parseInt(String.valueOf(k)), Long.parseLong(String.valueOf(v)));
            } catch (NumberFormatException ignored) {
            }
        });
        return result;
    }

    public void rebuild(String cabinetNo, List<Powerbank> inCabinetList) {
        redis.delete(key(cabinetNo));
        for (Powerbank powerbank : inCabinetList) {
            if (powerbank.getSlotNo() != null) {
                redis.opsForHash().put(key(cabinetNo),
                        String.valueOf(powerbank.getSlotNo()),
                        String.valueOf(powerbank.getBaoId()));
            }
        }
    }
}
