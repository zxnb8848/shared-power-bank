package com.powerbank.controller;

import com.powerbank.common.ApiResult;
import com.powerbank.dto.NearbyCabinet;
import com.powerbank.service.CabinetGeoService;
import com.powerbank.service.CabinetService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/cabinet")
public class CabinetController {

    private final CabinetGeoService cabinetGeoService;
    private final CabinetService cabinetService;

    public CabinetController(CabinetGeoService cabinetGeoService, CabinetService cabinetService) {
        this.cabinetGeoService = cabinetGeoService;
        this.cabinetService = cabinetService;
    }

    @GetMapping("/nearby")
    public ApiResult<List<NearbyCabinet>> nearby(@RequestParam double lng,
                                                 @RequestParam double lat,
                                                 @RequestParam(required = false) Double radius,
                                                 @RequestParam(defaultValue = "false") boolean includeFull) {
        return ApiResult.ok(cabinetGeoService.nearby(lng, lat, radius, includeFull));
    }

    @GetMapping("/{cabinetNo}")
    public ApiResult<Map<String, Object>> detail(@PathVariable String cabinetNo) {
        return ApiResult.ok(cabinetService.detail(cabinetNo));
    }
}
