CREATE DATABASE IF NOT EXISTS powerbank DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
USE powerbank;

DROP TABLE IF EXISTS coupon_record;
DROP TABLE IF EXISTS coupon;
DROP TABLE IF EXISTS rent_order;
DROP TABLE IF EXISTS cabinet_snapshot;
DROP TABLE IF EXISTS reconcile_log;
DROP TABLE IF EXISTS powerbank;
DROP TABLE IF EXISTS cabinet;

CREATE TABLE coupon (
    id            BIGINT       NOT NULL,
    name          VARCHAR(64)  NOT NULL,
    total_stock   INT          NOT NULL,
    remain_stock  INT          NOT NULL,
    discount_amount DECIMAL(10, 2) NOT NULL DEFAULT 0,
    valid_hours   INT          NOT NULL,
    status        TINYINT      NOT NULL DEFAULT 1,
    begin_time    DATETIME     NULL,
    end_time      DATETIME     NULL,
    PRIMARY KEY (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE coupon_record (
    id         BIGINT      NOT NULL AUTO_INCREMENT,
    coupon_id  BIGINT      NOT NULL,
    user_id    BIGINT      NOT NULL,
    status     VARCHAR(16) NOT NULL,
    order_no   VARCHAR(40) NULL,
    expire_at  DATETIME    NULL,
    created_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_coupon_user (coupon_id, user_id),
    KEY idx_user_status (user_id, status)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE cabinet (
    cabinet_no     VARCHAR(32)   NOT NULL,
    name           VARCHAR(64)   NOT NULL,
    lng            DECIMAL(10, 7) NOT NULL,
    lat            DECIMAL(10, 7) NOT NULL,
    slot_total     TINYINT       NOT NULL,
    status         TINYINT       NOT NULL DEFAULT 1,
    last_heartbeat DATETIME      NULL,
    PRIMARY KEY (cabinet_no)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE powerbank (
    bao_id     BIGINT      NOT NULL,
    status     TINYINT     NOT NULL DEFAULT 0,
    cabinet_no VARCHAR(32) NULL,
    slot_no    TINYINT     NULL,
    version    INT         NOT NULL DEFAULT 0,
    updated_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (bao_id),
    UNIQUE KEY uk_slot (cabinet_no, slot_no),
    KEY idx_cab_status (cabinet_no, status)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE rent_order (
    id             BIGINT        NOT NULL AUTO_INCREMENT,
    order_no       VARCHAR(40)   NOT NULL,
    user_id        BIGINT        NOT NULL,
    bao_id         BIGINT        NOT NULL,
    out_cabinet_no VARCHAR(32)   NOT NULL,
    out_slot_no    TINYINT       NULL,
    in_cabinet_no  VARCHAR(32)   NULL,
    in_slot_no     TINYINT       NULL,
    status         VARCHAR(16)   NOT NULL,
    start_time     DATETIME      NOT NULL,
    end_time       DATETIME      NULL,
    last_heartbeat DATETIME      NOT NULL,
    amount         DECIMAL(10, 2) NULL,
    close_type     VARCHAR(16)   NULL,
    coupon_record_id BIGINT      NULL,
    created_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_order_no (order_no),
    KEY idx_user_status (user_id, status),
    KEY idx_status_heartbeat (status, last_heartbeat),
    KEY idx_bao_status (bao_id, status)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE cabinet_snapshot (
    id          BIGINT      NOT NULL AUTO_INCREMENT,
    cabinet_no  VARCHAR(32) NOT NULL,
    slot_no     TINYINT     NOT NULL,
    bao_id      BIGINT      NULL,
    report_time DATETIME    NOT NULL,
    PRIMARY KEY (id),
    KEY idx_cab_time (cabinet_no, report_time)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE reconcile_log (
    id          BIGINT      NOT NULL AUTO_INCREMENT,
    cabinet_no  VARCHAR(32) NOT NULL,
    slot_no     TINYINT     NULL,
    bao_id      BIGINT      NULL,
    order_no    VARCHAR(40) NULL,
    diff_type   VARCHAR(32) NOT NULL,
    handle_type VARCHAR(16) NOT NULL,
    created_at  DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_handle (handle_type),
    KEY idx_cab (cabinet_no)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

INSERT INTO coupon (id, name, total_stock, remain_stock, discount_amount, valid_hours, status, begin_time, end_time)
VALUES (1, '骑行时长券 2 元', 1000, 1000, 2.00, 720, 1, DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_ADD(NOW(), INTERVAL 30 DAY));

INSERT INTO cabinet (cabinet_no, name, lng, lat, slot_total, status, last_heartbeat) VALUES
('C001', '国贸地铁站 A 口', 116.4612000, 39.9085000, 12, 1, NOW()),
('C002', '国贸商城 B1 层', 116.4625000, 39.9098000, 12, 1, NOW()),
('C003', '银泰中心大堂', 116.4603000, 39.9102000, 12, 1, NOW()),
('C004', '建国门地铁站 C 口', 116.4510000, 39.9080000, 12, 1, NOW()),
('C005', '华贸购物中心', 116.4660000, 39.9110000, 12, 1, NOW()),
('C006', '财富金融中心', 116.4580000, 39.9125000, 12, 1, NOW()),
('C007', '嘉里中心前台', 116.4640000, 39.9132000, 12, 1, NOW()),
('C008', '金地中心 B 座', 116.4560000, 39.9070000, 12, 1, NOW()),
('C009', 'SOHO 现代城', 116.4680000, 39.9050000, 12, 1, NOW()),
('C010', '大望路地铁站 D 口', 116.4700000, 39.9060000, 12, 1, NOW());

INSERT INTO powerbank (bao_id, status, cabinet_no, slot_no, version)
SELECT 1000 + c.idx * 100 + s.slot_no, 0, c.cabinet_no, s.slot_no, 0
FROM (
    SELECT 'C001' AS cabinet_no, 1 AS idx UNION ALL
    SELECT 'C002', 2 UNION ALL
    SELECT 'C003', 3 UNION ALL
    SELECT 'C004', 4 UNION ALL
    SELECT 'C005', 5 UNION ALL
    SELECT 'C006', 6 UNION ALL
    SELECT 'C007', 7 UNION ALL
    SELECT 'C008', 8 UNION ALL
    SELECT 'C009', 9 UNION ALL
    SELECT 'C010', 10
) c
CROSS JOIN (
    SELECT 0 AS slot_no UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3
    UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7
    UNION ALL SELECT 8 UNION ALL SELECT 9
) s;
