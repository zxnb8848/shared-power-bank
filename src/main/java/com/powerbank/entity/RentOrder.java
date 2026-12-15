package com.powerbank.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@TableName("rent_order")
public class RentOrder {

    @TableId(type = IdType.AUTO)
    private Long id;

    private String orderNo;

    private Long userId;

    private Long baoId;

    private String outCabinetNo;

    private Integer outSlotNo;

    private String inCabinetNo;

    private Integer inSlotNo;

    private String status;

    private LocalDateTime startTime;

    private LocalDateTime endTime;

    private LocalDateTime lastHeartbeat;

    private BigDecimal amount;

    private String closeType;

    private Long couponRecordId;

    private LocalDateTime createdAt;

    private LocalDateTime updatedAt;
}
