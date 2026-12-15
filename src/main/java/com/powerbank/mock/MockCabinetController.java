package com.powerbank.mock;

import com.powerbank.common.ApiResult;
import com.powerbank.dto.ReturnTicket;
import com.powerbank.entity.CabinetSnapshot;
import com.powerbank.service.CabinetService;
import com.powerbank.service.ReturnService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/mock/cabinet")
public class MockCabinetController {

    private final CabinetService cabinetService;
    private final ReturnService returnService;
    private final FaultInjector faultInjector;

    public MockCabinetController(CabinetService cabinetService,
                                 ReturnService returnService,
                                 FaultInjector faultInjector) {
        this.cabinetService = cabinetService;
        this.returnService = returnService;
        this.faultInjector = faultInjector;
    }

    public record SlotState(@NotNull Integer slotNo, Long baoId) {
    }

    public record SnapshotRequest(List<SlotState> slots) {
    }

    public record ReturnCallback(@NotBlank String orderNo,
                                 @NotBlank String cabinetNo,
                                 Integer slotNo,
                                 Long baoId) {
    }

    @PostMapping("/{cabinetNo}/heartbeat")
    public ApiResult<Map<String, Object>> heartbeat(@PathVariable String cabinetNo) {
        cabinetService.heartbeat(cabinetNo);
        return ApiResult.ok(Map.of("cabinetNo", cabinetNo, "heartbeat", true));
    }

    @PostMapping("/{cabinetNo}/slot-report")
    public ApiResult<Map<String, Object>> slotReport(@PathVariable String cabinetNo,
                                                     @RequestBody SlotState state) {
        cabinetService.reportSlot(cabinetNo, state.slotNo(), state.baoId());
        return ApiResult.ok(Map.of("reported", true));
    }

    @PostMapping("/{cabinetNo}/snapshot")
    public ApiResult<Map<String, Object>> snapshot(@PathVariable String cabinetNo,
                                                   @RequestBody @Valid SnapshotRequest request) {
        List<CabinetSnapshot> rows = new ArrayList<>();
        if (request.slots() != null) {
            for (SlotState state : request.slots()) {
                CabinetSnapshot row = new CabinetSnapshot();
                row.setSlotNo(state.slotNo());
                row.setBaoId(state.baoId());
                rows.add(row);
            }
        }
        cabinetService.reportSnapshot(cabinetNo, rows);
        return ApiResult.ok(Map.of("reported", rows.size()));
    }

    @PostMapping("/return-callback")
    public ApiResult<Map<String, Object>> returnCallback(@RequestBody @Valid ReturnCallback callback) {
        if (faultInjector.shouldDrop()) {
            if (callback.baoId() != null && callback.slotNo() != null) {
                cabinetService.reportSlot(callback.cabinetNo(), callback.slotNo(), callback.baoId());
            }
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("dropped", true);
            result.put("orderNo", callback.orderNo());
            return ApiResult.ok(result);
        }
        ReturnTicket ticket = returnService.confirm(callback.orderNo(),
                callback.cabinetNo(), callback.slotNo());
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dropped", false);
        result.put("ticket", ticket);
        return ApiResult.ok(result);
    }
}
