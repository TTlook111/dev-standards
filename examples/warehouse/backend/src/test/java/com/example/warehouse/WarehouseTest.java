package com.example.warehouse;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;

import com.example.warehouse.module.warehouse.mapper.WarehouseMapper;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;

import org.apache.ibatis.session.SqlSessionFactory;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 通过真实 HTTP 和隔离 H2 验证字段绑定、分页与事务结果。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
class WarehouseTest {
    /**
     * 保留真实 Mapper 和数据库，只观察列表请求经过的查询方法。
     */
    @MockitoSpyBean
    private WarehouseMapper warehouseMapper;

    /**
     * 开发配置与建库脚本随示例交付。本机模板只在源码中提供。
     */
    @Test
    void developmentResources() {
        Path resources = Path.of("src/main/resources");
        assertTrue(Files.isRegularFile(resources.resolve("application-local.example.yml")));
        assertTrue(Files.isRegularFile(resources.resolve("application-dev.yml")));
        assertTrue(Files.isRegularFile(resources.resolve("sql/schema.sql")));
        assertTrue(Files.isRegularFile(resources.resolve("sql/data.sql")));
        assertFalse(Files.exists(Path.of("target/classes/application-local.example.yml")));
    }

    /**
     * 校验运行中的映射来源，防止把列表 SQL 移回业务层后接口测试仍然通过。
     */
    @Test
    void listUsesModuleXml(@Autowired SqlSessionFactory sessions) throws IOException, InterruptedException {
        // XML 即便仍在类路径上，业务层绕开对应方法也应被发现。
        send("GET", "?keyword=WH-112", "", 200, 200);
        verify(warehouseMapper).selectWarehouses(any(), any());

        String statement = WarehouseMapper.class.getName() + ".selectWarehouses";
        String resource =
                sessions.getConfiguration().getMappedStatement(statement).getResource();
        assertTrue(resource.replace('\\', '/').contains("/mapper/warehouse/WarehouseMapper.xml"), resource);
    }

    /**
     * 容器随机端口，不访问开发服务。
     */
    @LocalServerPort
    private int port;

    /**
     * 测试方法复用连接。
     */
    private final HttpClient client = HttpClient.newHttpClient();

    /**
     * 用原始 JSON 验证对外契约。
     */
    private final JsonMapper json = JsonMapper.builder().build();

    /**
     * 统一检查 HTTP 状态与业务码。
     */
    private JsonNode send(String method, String path, String body, int status, int code)
            throws IOException, InterruptedException {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/warehouses" + path))
                .header("Content-Type", "application/json")
                .method(method, HttpRequest.BodyPublishers.ofString(body))
                .build();
        var response = client.send(request, HttpResponse.BodyHandlers.ofString());
        assertEquals(status, response.statusCode(), response.body());
        JsonNode result = json.readTree(response.body());
        assertEquals(code, result.get("code").asInt());
        return result.get("data");
    }

    /**
     * 主路径同时验证字面搜索、重复编码、旧版本竞争及删除后的可见性。
     */
    @Test
    void lifecycle() throws Exception {
        String body = """
            {"code":"TEST-001","name":"  测试%仓  ","enabled":true}
            """;
        JsonNode created = send("POST", "", body, 201, 200);
        assertTrue(created.get("id").isString());
        assertEquals("测试%仓", created.get("name").asString());
        send("POST", "", body, 409, 409005);

        // 模拟两人基于同一版本编辑。
        String path = "/" + created.get("id").asString() + "?expectedVersion=";
        assertEquals(1, send("PUT", path + 1, body, 200, 200).get("version").asInt());
        String changed = body.replace("true", "false");
        assertEquals(2, send("PUT", path + 1, changed, 200, 200).get("version").asInt());
        send("PUT", path + 1, body, 409, 409001);
        send("DELETE", path + 1, "", 409, 409001);

        // 查询按字面百分号匹配，仅保留停用记录。
        JsonNode page = send("GET", "?keyword=%25&enabled=false&pageNum=99", "", 200, 200);
        assertEquals(1, page.get("total").asInt());
        assertEquals(1, page.get("pageNum").asInt());
        assertFalse(page.get("items").get(0).get("enabled").asBoolean());

        // 完成删除后旧编辑和重复删除都不能生效。
        send("DELETE", path + 2, "", 200, 200);
        send("PUT", path + 2, changed, 404, 404001);
        send("DELETE", path + 2, "", 404, 404001);
        assertEquals(
                0, send("GET", "?keyword=test-001", "", 200, 200).get("total").asInt());
    }

    /**
     * 直接调用接口也必须拒绝无效参数和额外系统字段。
     */
    @Test
    void contracts() throws Exception {
        // 中文种子数据也必须能在不同系统默认编码下正确检索。
        var seed = send("GET", "?keyword=WH-112", "", 200, 200);
        assertEquals("绍兴柯桥原料仓", seed.get("items").get(0).get("name").asString());
        // XML 条件必须保留 false，去除关键词外侧空白，并按名称或编码匹配。
        var disabled = send("GET", "?keyword=%20wh-11%20&enabled=false", "", 200, 200);
        assertEquals(1, disabled.get("total").asInt());
        assertEquals("WH-111", disabled.get("items").get(0).get("code").asString());
        assertEquals(0, send("GET", "?keyword=_", "", 200, 200).get("total").asInt());
        var errors = send("POST", "", "{}", 400, 400001).get("fieldErrors");
        assertEquals(3, errors.size());
        send("POST", "", "{\"id\":1}", 400, 400001);
        send("DELETE", "/bad?expectedVersion=1", "", 400, 400001);
        send("DELETE", "/1", "", 400, 400001);
        var page = send("GET", "?pageSize=10&pageNum=99", "", 200, 200);
        assertEquals(2, page.get("pageNum").asInt());
        assertEquals(2, page.get("items").size());
        assertEquals(
                100, send("GET", "?pageSize=101", "", 200, 200).get("pageSize").asInt());
        assertEquals(
                10, send("GET", "?pageSize=0", "", 200, 200).get("pageSize").asInt());
    }
}
