package com.powerbank.mock;

import com.powerbank.config.PowerbankProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.concurrent.ThreadLocalRandom;

@Component
public class FaultInjector {

    private static final Logger log = LoggerFactory.getLogger(FaultInjector.class);

    private final PowerbankProperties properties;

    public FaultInjector(PowerbankProperties properties) {
        this.properties = properties;
    }

    public boolean shouldDrop() {
        double rate = properties.getMock().getDropRate();
        if (rate <= 0) {
            return false;
        }
        boolean drop = ThreadLocalRandom.current().nextDouble() < rate;
        if (drop) {
            log.warn("callback dropped by fault injector, dropRate={}", rate);
        }
        return drop;
    }

    public double dropRate() {
        return properties.getMock().getDropRate();
    }
}
