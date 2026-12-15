package com.powerbank.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@TableName("coupon")
public class Coupon {

    @TableId(type = IdType.INPUT)
    private Long id;

    private String name;

    private Integer totalStock;

    private Integer remainStock;

    private BigDecimal discountAmount;

    private Integer validHours;

    private Integer status;

    private LocalDateTime beginTime;

    private LocalDateTime endTime;
}
