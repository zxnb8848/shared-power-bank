package com.powerbank.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.powerbank.entity.Coupon;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

public interface CouponMapper extends BaseMapper<Coupon> {

    /** 后台新建券活动时取最大 id + 1（coupon.id 没有自增）。 */
    @Select("select coalesce(max(id), 0) from coupon")
    long selectMaxId();

    @Update("update coupon set remain_stock = remain_stock - 1 where id = #{id} and remain_stock > 0")
    int decreaseStock(@Param("id") Long id);

    /** 对照组回滚用：唯一键冲突时把库存还回去。 */
    @Update("update coupon set remain_stock = remain_stock + 1 where id = #{id} and remain_stock < total_stock")
    int increaseStock(@Param("id") Long id);

    /** 异步落库用：一批记录只对库存行做一次扣减。 */
    @Update("update coupon set remain_stock = remain_stock - #{n} where id = #{id} and remain_stock >= #{n}")
    int decreaseStockBy(@Param("id") Long id, @Param("n") int n);
}
