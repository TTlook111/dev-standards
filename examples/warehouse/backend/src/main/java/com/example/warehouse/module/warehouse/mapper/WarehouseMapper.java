package com.example.warehouse.module.warehouse.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.example.warehouse.module.warehouse.entity.po.WarehousePO;
import com.example.warehouse.module.warehouse.entity.query.WarehouseQuery;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/**
 * 复用单表读写和条件更新。
 */
@Mapper
public interface WarehouseMapper extends BaseMapper<WarehousePO> {
    /**
     * 由 XML 声明跨字段字面搜索，分页插件按同一条件计数并校正页码。
     */
    Page<WarehousePO> selectWarehouses(Page<WarehousePO> page, @Param("query") WarehouseQuery query);
}
