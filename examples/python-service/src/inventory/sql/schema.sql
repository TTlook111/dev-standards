-- 命令按客户端隔离。一个任务行同时保存待办事实和最终回执。
CREATE TABLE IF NOT EXISTS inventory_task (
    id TEXT PRIMARY KEY NOT NULL,
    owner TEXT NOT NULL,
    command_id TEXT NOT NULL,
    payload TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('QUEUED', 'SUCCEEDED', 'FAILED')),
    total INTEGER,
    UNIQUE (owner, command_id),
    CHECK ((state = 'SUCCEEDED') = (total IS NOT NULL))
);

-- 全局领取按队列状态和隐式 rowid，容量检查按状态和用户。
CREATE INDEX IF NOT EXISTS task_queue ON inventory_task (state);
CREATE INDEX IF NOT EXISTS task_owner_state ON inventory_task (owner, state);
