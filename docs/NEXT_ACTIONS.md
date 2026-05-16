# Scaffold 下一步推进建议

## 结论

当前阶段不建议继续扩功能，优先把现有 demo 收成可复用的 `v0.1`。

判断依据：

- 后端 schema 驱动 CRUD 主链路已经基本成型
- 前端已经开始从业务页转向通用模型页
- `build` 可以通过，说明主流程没有完全断
- `typecheck` 还未收口，说明工程护栏不足
- 已有 smoke test 雏形，但还没形成稳定回归基线

一句话判断：
现在最该做的是“收口和稳态化”，不是“继续加能力”。

## 推进顺序

建议按下面 4 个阶段推进，顺序不要打乱。

### 1. 修通工程基线

目标：
让仓库具备最基本的开发护栏，至少做到“构建能过、类型能查、问题能定位”。

当前信号：

- `pnpm build` 可通过
- `pnpm typecheck` 未通过
- `packages/ui` 和 `apps/web` 的 TypeScript/Vue 配置刚补齐，后续还需要继续清理真实类型错误

本阶段任务：

- 修复 `packages/core` 的类型错误
- 修复 `apps/web` 的类型错误
- 保证根目录 `pnpm typecheck` 能通过
- 统一 workspace 内各包的 `tsconfig` 约定

重点文件：

- `packages/core/src/auth/index.ts`
- `packages/core/src/config-loader/index.ts`
- `packages/core/src/prisma/middleware.ts`
- `packages/core/src/rbac/index.ts`
- `packages/core/src/schema-parser/index.ts`
- `apps/web/src/components/SchemaForm.vue`
- `apps/web/src/views/CustomerList.vue`
- `apps/web/src/views/ModelDetailView.vue`

验收标准：

- `pnpm build` 通过
- `pnpm typecheck` 通过
- 真实错误能稳定复现，不再出现“工具链没配好”类假问题

### 2. 建立最小回归闭环

目标：
把“能跑一次”变成“每次改完都能验证”。

当前信号：

- 已有 `tests/smoke.py`
- 覆盖方向基本正确，但是否稳定通过还未收口

本阶段任务：

- 跑通现有 smoke test
- 修复 smoke test 暴露的主链路问题
- 把 smoke test 作为提测前最小检查项

优先覆盖：

- `GET /health`
- 登录 / 注册 / 当前用户
- 每个模型的列表 / 详情 / 创建 / 更新 / 删除
- `hidden` 字段不泄露
- `include` 只允许合法关系
- `select` 不允许绕过 hidden
- 排序 / 搜索 / 基础筛选

验收标准：

- 服务启动后 `python3 tests/smoke.py` 稳定通过
- 每次改 CRUD 主链路后都可重复验证

### 3. 收口查询协议和安全边界

目标：
让 scaffold 的行为一致、可预期，而不是只在 demo 数据上凑巧能跑。

当前信号：

- 查询协议正在形成，但前后端还没有完全统一
- 文档里已经把这项列为 P0

本阶段任务：

- 统一列表查询参数格式
- 收口 `where` / `sort` / `_q` / `_deleted` / `select` / `include`
- 修复 `include` 白名单逻辑
- 确保 `hidden` / `readonly` / `softDelete` / `autoInject` 行为一致
- 确保普通用户不能越权读写

重点文件：

- `packages/core/src/api-generator/index.ts`
- `packages/core/src/rbac/index.ts`
- `packages/core/src/auth/index.ts`

验收标准：

- 列表查询参数前后端约定一致
- `hidden` 字段不会通过任何查询参数泄露
- `autoInject` 不会被用户提交覆盖
- 普通用户无法越权访问他人数据

### 4. 完成前端去业务化

目标：
从“Customer/Order demo 后台”过渡到“任意模型都可自动出现的管理后台”。

当前信号：

- 顶部导航和路由已经开始动态化
- API 层和页面层仍保留 `Customer/Order` 业务残留

本阶段任务：

- 把列表页抽成通用模型列表容器
- 把详情页抽成通用模型详情容器
- 把表单页抽成通用模型表单容器
- 用 schema 元数据驱动字段展示和编辑
- 清理专用 `Customer/Order` 页面依赖

重点文件：

- `apps/web/src/main.ts`
- `apps/web/src/App.vue`
- `apps/web/src/services/api.ts`
- `apps/web/src/views/ModelListView.vue`
- `apps/web/src/views/ModelDetailView.vue`
- `apps/web/src/views/ModelFormView.vue`

验收标准：

- 新增一个模型后，最少改动即可出现在后台
- 不再需要为每个模型手写一套页面骨架
- 页面主要行为由 schema 元数据决定

## 本周建议只做这 3 件事

如果只按最小推进集来做，本周建议只做下面三件：

1. 修通 `pnpm typecheck`
2. 跑通 `tests/smoke.py`
3. 收口 `api-generator` 的查询和安全边界

原因：

- 这三件事直接决定项目有没有“可继续迭代的地基”
- 这三件事做完后，再抽前端通用页成本会显著下降
- 这三件事没做完前，继续扩功能只会放大返工成本

## 暂时不要做

当前阶段不建议投入下面这些方向：

- 批量操作
- 导入导出
- `@scaffold.validate`
- 关联快捷创建
- PostgreSQL 正式支持
- 更多 UI 组件库抽象
- 更复杂的 schema DSL

原因：

- 都不能直接提高当前版本的稳定性
- 都会分散 P0 收口的注意力
- 很多能力要等查询、安全、通用页面收稳后再做才不容易返工

## 建议的执行清单

可以直接按这个顺序开 issue：

1. 修复 `packages/core` 类型错误并让 `pnpm typecheck` 可运行
2. 修复 `apps/web` 类型错误并让根 `typecheck` 通过
3. 跑通 smoke test，记录失败项
4. 修复 CRUD 主链路的 smoke 问题
5. 收口 `include/select/hidden/softDelete/autoInject`
6. 统一前后端查询参数协议
7. 抽通用列表页容器
8. 抽通用详情页容器
9. 抽通用表单页容器
10. 清理 `Customer/Order` 专用残留

## 最后判断

这个项目现在不是“方向不清”，而是“方向已经清楚，但需要收口执行”。

最合理的节奏是：

- 先修工程护栏
- 再固化回归测试
- 再收安全和查询边界
- 最后完成前端通用化

按这个顺序推进，`v0.1` 才会从“可演示”变成“可复用”。
