package com.powerbank;

import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
@MapperScan("com.powerbank.mapper")
public class PowerbankApplication {

    public static void main(String[] args) {
        SpringApplication.run(PowerbankApplication.class, args);
    }
}
