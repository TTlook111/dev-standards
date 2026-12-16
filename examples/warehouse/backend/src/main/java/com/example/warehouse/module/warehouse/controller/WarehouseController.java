package com.example.warehouse.module.warehouse.controller;

import com.example.warehouse.common.PageVO;
import com.example.warehouse.common.Result;
import com.example.warehouse.module.warehouse.entity.dto.WarehouseDTO;
import com.example.warehouse.module.warehouse.entity.query.WarehouseQuery;
import com.example.warehouse.module.warehouse.entity.vo.WarehouseVO;
import com.example.warehouse.module.warehouse.service.WarehouseService;

import jakarta.validation.Valid;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import lombok.RequiredArgsConstructor;

/**
 * 仅供本地示例使用的仓库接口。
 */
@RestController
@RequestMapping("/api/warehouses")
@RequiredArgsConstructor
public class WarehouseController {
    /**
     * 仓库业务服务。
     */
    private final WarehouseService service;

    /**
     * 分页读取仓库列表。
     */
    @GetMapping
    public Result<PageVO<WarehouseVO>> list(@Valid WarehouseQuery query) {
        return Result.success(service.list(query));
    }

    /**
     * 首次创建返回资源和初始版本。
     */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Result<WarehouseVO> create(@Valid @RequestBody WarehouseDTO data) {
        return Result.success(service.create(data));
    }

    /**
     * 以读取时的版本为前提替换可编辑字段。
     */
    @PutMapping("/{id}")
    public Result<WarehouseVO> update(
            @PathVariable long id, @RequestParam int expectedVersion, @Valid @RequestBody WarehouseDTO data) {
        return Result.success(service.update(id, expectedVersion, data));
    }

    /**
     * 删除成功后客户端按当前条件重新读取有效页。
     */
    @DeleteMapping("/{id}")
    public Result<Void> delete(@PathVariable long id, @RequestParam int expectedVersion) {
        service.delete(id, expectedVersion);
        return Result.success(null);
    }
}
