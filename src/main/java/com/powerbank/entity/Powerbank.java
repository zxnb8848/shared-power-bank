package com.powerbank.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("powerbank")
public class Powerbank {

    public static final int IN_CABINET = 0;
    public static final int BORROWED = 1;
    public static final int PENDING_CHECK = 2;

    @TableId(value = "bao_id", type = IdType.INPUT)
    private Long baoId;

    private Integer status;

    private String cabinetNo;

    private Integer slotNo;

    private Integer version;

    private LocalDateTime updatedAt;
}
