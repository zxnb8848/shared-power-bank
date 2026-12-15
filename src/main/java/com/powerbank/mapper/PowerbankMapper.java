package com.powerbank.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.powerbank.entity.Powerbank;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Update;

public interface PowerbankMapper extends BaseMapper<Powerbank> {

    @Update("update powerbank set status = 1, cabinet_no = null, slot_no = null, version = version + 1 "
            + "where bao_id = #{baoId} and status = 0")
    int markBorrowed(@Param("baoId") Long baoId);

    @Update("update powerbank set status = 0, cabinet_no = #{cabinetNo}, slot_no = #{slotNo}, version = version + 1 "
            + "where bao_id = #{baoId}")
    int markReturned(@Param("baoId") Long baoId,
                     @Param("cabinetNo") String cabinetNo,
                     @Param("slotNo") Integer slotNo);

    @Update("update powerbank set status = 2, cabinet_no = null, slot_no = null, version = version + 1 "
            + "where bao_id = #{baoId}")
    int markPendingCheck(@Param("baoId") Long baoId);
}
