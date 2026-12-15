package com.powerbank.dto;

import java.math.BigDecimal;

public record NearbyCabinet(String cabinetNo,
                            String name,
                            double distance,
                            int emptySlots,
                            BigDecimal lng,
                            BigDecimal lat) {
}
