package com.powerbank.common;

public final class OrderStatus {

    public static final String RENTING = "RENTING";
    public static final String WAIT_RETURN = "WAIT_RETURN";
    public static final String FINISHED = "FINISHED";
    public static final String CLOSED = "CLOSED";

    public static final String CLOSE_USER = "USER";
    public static final String CLOSE_AUTO = "AUTO";
    public static final String CLOSE_RECON = "RECON";
    public static final String CLOSE_MANUAL = "MANUAL";

    private OrderStatus() {
    }
}
