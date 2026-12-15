package com.powerbank.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@TableName("cabinet")
public class Cabinet {

    @TableId(value = "cabinet_no", type = IdType.INPUT)
    private String cabinetNo;

    private String name;

    private BigDecimal lng;

    private BigDecimal lat;

    private Integer slotTotal;

    private Integer status;

    private LocalDateTime lastHeartbeat;
}
