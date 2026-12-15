package com.powerbank.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("cabinet_snapshot")
public class CabinetSnapshot {

    @TableId(type = IdType.AUTO)
    private Long id;

    private String cabinetNo;

    private Integer slotNo;

    private Long baoId;

    private LocalDateTime reportTime;
}
