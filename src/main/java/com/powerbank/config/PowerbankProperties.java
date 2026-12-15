package com.powerbank.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;

@Data
@Component
@ConfigurationProperties(prefix = "powerbank")
public class PowerbankProperties {

    private Fee fee = new Fee();
    private Order order = new Order();
    private Geo geo = new Geo();
    private Mock mock = new Mock();

    @Data
    public static class Fee {
        private BigDecimal baseAmount = new BigDecimal("2.00");
        private int baseMinutes = 30;
        private BigDecimal stepAmount = new BigDecimal("1.50");
        private int stepMinutes = 30;
        private BigDecimal maxAmount = new BigDecimal("20.00");
    }

    @Data
    public static class Order {
        private int heartbeatTimeoutMinutes = 30;
        private int stuckMinutes = 120;
        private int closeGraceMinutes = 2;
    }

    @Data
    public static class Geo {
        private String key = "cab:geo";
        private double defaultRadius = 500;
        private int maxCabinets = 20;
    }

    @Data
    public static class Mock {
        private double dropRate = 0.0;
    }
}
