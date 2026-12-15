package com.powerbank.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("reconcile_log")
public class ReconcileLog {

    public static final String DEVICE_HAS_BAO = "DEVICE_HAS_BAO";
    public static final String DEVICE_SLOT_EMPTY = "DEVICE_SLOT_EMPTY";
    public static final String SLOT_MISMATCH = "SLOT_MISMATCH";

    public static final String AUTO = "AUTO";
    public static final String MANUAL = "MANUAL";

    @TableId(type = IdType.AUTO)
    private Long id;

    private String cabinetNo;

    private Integer slotNo;

    private Long baoId;

    private String orderNo;

    private String diffType;

    private String handleType;

    private LocalDateTime createdAt;
}
