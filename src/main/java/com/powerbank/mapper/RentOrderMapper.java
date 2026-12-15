package com.powerbank.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.powerbank.entity.RentOrder;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

public interface RentOrderMapper extends BaseMapper<RentOrder> {

    @Select("select * from rent_order where order_no = #{orderNo} limit 1")
    RentOrder selectByOrderNo(@Param("orderNo") String orderNo);

    @Select("select * from rent_order where bao_id = #{baoId} and status in ('RENTING','WAIT_RETURN') "
            + "order by id desc limit 1")
    RentOrder selectActiveByBao(@Param("baoId") Long baoId);

    @Select("select * from rent_order where user_id = #{userId} and status in ('RENTING','WAIT_RETURN') "
            + "order by id desc limit 1")
    RentOrder selectActiveByUser(@Param("userId") Long userId);
}
