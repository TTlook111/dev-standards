package com.example.warehouse;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * 本地仓库管理示例入口。
 */
@SpringBootApplication
public class WarehouseApplication {
    /**
     * 启动应用和内存数据库。
     */
    public static void main(String[] args) {
        SpringApplication.run(WarehouseApplication.class, args);
    }
}
