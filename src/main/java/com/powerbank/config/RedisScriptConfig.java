package com.powerbank.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.redis.core.script.DefaultRedisScript;

@Configuration
public class RedisScriptConfig {

    @Bean
    public DefaultRedisScript<Long> couponClaimScript() {
        return script("lua/coupon_claim.lua");
    }

    @Bean
    public DefaultRedisScript<Long> couponRollbackScript() {
        return script("lua/coupon_rollback.lua");
    }

    @Bean
    public DefaultRedisScript<Long> slotAllocScript() {
        return script("lua/slot_alloc.lua");
    }

    @Bean
    public DefaultRedisScript<Long> slotReleaseScript() {
        return script("lua/slot_release.lua");
    }

    @Bean
    public DefaultRedisScript<Long> slotTakeScript() {
        return script("lua/slot_take.lua");
    }

    @Bean
    public DefaultRedisScript<Long> slotPutScript() {
        return script("lua/slot_put.lua");
    }

    private DefaultRedisScript<Long> script(String location) {
        DefaultRedisScript<Long> script = new DefaultRedisScript<>();
        script.setLocation(new ClassPathResource(location));
        script.setResultType(Long.class);
        return script;
    }
}
