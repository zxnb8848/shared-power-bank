package com.powerbank.controller;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.powerbank.common.ApiResult;
import com.powerbank.dto.ReturnTicket;
import com.powerbank.entity.RentOrder;
import com.powerbank.mapper.RentOrderMapper;
import com.powerbank.service.BorrowService;
import com.powerbank.service.ReturnService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/rent")
public class RentController {

    private final BorrowService borrowService;
    private final ReturnService returnService;
    private final RentOrderMapper rentOrderMapper;

    public RentController(BorrowService borrowService,
                          ReturnService returnService,
                          RentOrderMapper rentOrderMapper) {
        this.borrowService = borrowService;
        this.returnService = returnService;
        this.rentOrderMapper = rentOrderMapper;
    }

    public record BorrowRequest(@NotNull Long userId,
                                @NotBlank String cabinetNo,
                                @NotNull Integer slotNo,
                                Long couponRecordId) {
    }

    public record ReturnRequest(@NotNull Long userId, @NotBlank String cabinetNo) {
    }

    @PostMapping("/borrow")
    public ApiResult<RentOrder> borrow(@RequestBody @Valid BorrowRequest request) {
        return ApiResult.ok(borrowService.borrow(request.userId(), request.cabinetNo(),
                request.slotNo(), request.couponRecordId()));
    }

    @PostMapping("/return")
    public ApiResult<ReturnTicket> returnBao(@RequestBody @Valid ReturnRequest request) {
        return ApiResult.ok(returnService.requestReturn(request.userId(), request.cabinetNo()));
    }

    @GetMapping("/orders")
    public ApiResult<List<RentOrder>> orders(@RequestParam Long userId) {
        return ApiResult.ok(rentOrderMapper.selectList(new LambdaQueryWrapper<RentOrder>()
                .eq(RentOrder::getUserId, userId)
                .orderByDesc(RentOrder::getId)));
    }

    @GetMapping("/{orderNo}")
    public ApiResult<RentOrder> detail(@PathVariable String orderNo) {
        return ApiResult.ok(rentOrderMapper.selectByOrderNo(orderNo));
    }
}
