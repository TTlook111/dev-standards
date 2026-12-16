package com.example.warehouse.module.warehouse.service.impl;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.example.warehouse.common.BizIllegalException;
import com.example.warehouse.common.PageVO;
import com.example.warehouse.module.warehouse.entity.dto.WarehouseDTO;
import com.example.warehouse.module.warehouse.entity.po.WarehousePO;
import com.example.warehouse.module.warehouse.entity.query.WarehouseQuery;
import com.example.warehouse.module.warehouse.entity.vo.WarehouseVO;
import com.example.warehouse.module.warehouse.mapper.WarehouseMapper;
import com.example.warehouse.module.warehouse.service.WarehouseService;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import lombok.RequiredArgsConstructor;

/**
 * 在数据库中完成分页、唯一性和并发约束。
 */
@Service
@RequiredArgsConstructor
public class WarehouseServiceImpl implements WarehouseService {
    /**
     * 仓库持久化入口。
     */
    private final WarehouseMapper mapper;

    /**
     * 按主键倒序，搜索参数绑定为普通文本，不识别 SQL 通配符。
     */
    @Override
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageVO<WarehouseVO> list(WarehouseQuery query) {
        return PageVO.from(mapper.selectWarehouses(query.toMpPage(), query), this::view);
    }

    /**
     * 由数据库唯一键兜底并发创建。
     */
    @Override
    public WarehouseVO create(WarehouseDTO data) {
        var row = new WarehousePO();
        row.setCode(data.getCode());
        row.setName(data.getName().strip());
        row.setEnabled(data.getEnabled());
        row.setVersion(1);
        mapper.insert(row);
        return view(row);
    }

    /**
     * 无变化不刷版本，写操作再按原版本限制，防止检查后被覆盖。
     */
    @Override
    @Transactional
    public WarehouseVO update(long id, int expectedVersion, WarehouseDTO data) {
        WarehousePO row = mapper.selectById(id);
        // 已删除与内容冲突提供不同的恢复提示。
        if (row == null) {
            throw BizIllegalException.missing();
        }
        if (row.getVersion() != expectedVersion) {
            throw BizIllegalException.conflict();
        }
        String name = data.getName().strip();
        // 避免仅因外侧空白产生新的版本。
        if (row.getCode().equals(data.getCode())
                && row.getName().equals(name)
                && row.getEnabled().equals(data.getEnabled())) {
            return view(row);
        }
        row.setName(name);
        row.setCode(data.getCode());
        row.setEnabled(data.getEnabled());
        row.setVersion(expectedVersion + 1);
        // 版本与主键需要同时匹配，影响行数为零时禁止重试覆盖。
        int changed = mapper.update(
                row,
                Wrappers.lambdaUpdate(WarehousePO.class)
                        .eq(WarehousePO::getId, id)
                        .eq(WarehousePO::getVersion, expectedVersion));
        if (changed != 1) {
            throw BizIllegalException.conflict();
        }
        return view(row);
    }

    /**
     * 一次条件删除，失败后区分已移除和版本变化。
     */
    @Override
    @Transactional
    public void delete(long id, int expectedVersion) {
        int changed = mapper.delete(Wrappers.lambdaQuery(WarehousePO.class)
                .eq(WarehousePO::getId, id)
                .eq(WarehousePO::getVersion, expectedVersion));
        if (changed == 0) {
            // 删除过期记录不会授权删除后续版本。
            throw mapper.selectById(id) == null ? BizIllegalException.missing() : BizIllegalException.conflict();
        }
    }

    /**
     * 主键按字符串返回，避免浏览器整数精度损失。
     */
    private WarehouseVO view(WarehousePO row) {
        return new WarehouseVO(
                row.getId().toString(), row.getCode(), row.getName(), row.getEnabled(), row.getVersion());
    }
}
