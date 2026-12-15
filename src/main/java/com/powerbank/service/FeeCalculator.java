package com.powerbank.service;

import com.powerbank.config.PowerbankProperties;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.LocalDateTime;

@Component
public class FeeCalculator {

    private final PowerbankProperties properties;

    public FeeCalculator(PowerbankProperties properties) {
        this.properties = properties;
    }

    public BigDecimal calc(LocalDateTime start, LocalDateTime end) {
        if (start == null) {
            return BigDecimal.ZERO;
        }
        if (end == null || end.isBefore(start)) {
            end = start;
        }
        PowerbankProperties.Fee fee = properties.getFee();
        long minutes = Duration.between(start, end).toMinutes();
        BigDecimal amount = fee.getBaseAmount();
        if (minutes > fee.getBaseMinutes()) {
            long over = minutes - fee.getBaseMinutes();
            long steps = (over + fee.getStepMinutes() - 1) / fee.getStepMinutes();
            amount = amount.add(fee.getStepAmount().multiply(BigDecimal.valueOf(steps)));
        }
        if (amount.compareTo(fee.getMaxAmount()) > 0) {
            amount = fee.getMaxAmount();
        }
        return amount.setScale(2, RoundingMode.HALF_UP);
    }
}
