package com.powerbank.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.powerbank.entity.CouponRecord;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

public interface CouponRecordMapper extends BaseMapper<CouponRecord> {

    @Update("update coupon_record set status = #{to}, order_no = #{orderNo} "
            + "where id = #{id} and status = #{from}")
    int changeStatus(@Param("id") Long id,
                     @Param("from") String from,
                     @Param("to") String to,
                     @Param("orderNo") String orderNo);

    @Update("update coupon_record set status = #{to} where order_no = #{orderNo} and status = #{from}")
    int changeStatusByOrder(@Param("orderNo") String orderNo,
                            @Param("from") String from,
                            @Param("to") String to);

    @Update("update coupon_record set status = 'EXPIRED' where status = 'UNUSED' and expire_at < now()")
    int expireUnused();

    /** 异步落库用：一批领取记录一条 INSERT，主键由应用侧预生成。 */
    @Insert("<script>insert into coupon_record (id, coupon_id, user_id, status, expire_at) values "
            + "<foreach collection='list' item='it' separator=','>"
            + "(#{it.id}, #{it.couponId}, #{it.userId}, #{it.status}, #{it.expireAt})"
            + "</foreach></script>")
    int insertBatch(@Param("list") List<CouponRecord> records);

    @Select("select coalesce(max(id), 0) from coupon_record")
    long maxId();
}
