package com.powerbank.dto;

import java.time.LocalDateTime;

public record ClaimResult(Long recordId,
                          Long couponId,
                          String status,
                          LocalDateTime expireAt,
                          boolean firstClaim) {
}
