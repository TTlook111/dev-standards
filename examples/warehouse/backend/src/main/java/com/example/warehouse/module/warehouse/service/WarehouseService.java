package com.example.warehouse.module.warehouse.service;

import com.example.warehouse.common.PageVO;
import com.example.warehouse.module.warehouse.entity.dto.WarehouseDTO;
import com.example.warehouse.module.warehouse.entity.query.WarehouseQuery;
import com.example.warehouse.module.warehouse.entity.vo.WarehouseVO;

/**
 * 仓库档案的查询和版本化写入。
 */
public interface WarehouseService {
    /**
     * 按当前条件和稳定顺序读取一页。
     */
    PageVO<WarehouseVO> list(WarehouseQuery query);

    /**
     * 创建档案并返回首次版本。
     */
    WarehouseVO create(WarehouseDTO data);

    /**
     * 只修改用户已核对的版本。
     */
    WarehouseVO update(long id, int expectedVersion, WarehouseDTO data);

    /**
     * 拒绝误删已经发生变化的记录。
     */
    void delete(long id, int expectedVersion);
}
