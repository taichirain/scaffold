# Scaffold v0.1 — 开发检查清单

提交代码前逐项检查。

## 构建检查

- [ ] `pnpm build:core` 通过
- [ ] `pnpm build:server` 通过
- [ ] `pnpm build` 根目录构建通过
- [ ] 前端 `vite build` 无报错

## 类型检查

- [ ] `pnpm typecheck` 通过（已知预存错误除外）

## 冒烟测试

```bash
# 启动服务
pnpm dev:server

# 运行冒烟测试
python3 tests/smoke.py
```

检查项：
- [ ] 服务启动成功（没有 Fatal 错误）
- [ ] `GET /health` 返回 `ok`
- [ ] 登录/注册 API 正常
- [ ] 每个模型 CRUD 可操作
- [ ] 列表分页、排序、搜索正常

## 安全校验

- [ ] `hidden` 字段不在列表/详情/查询结果中
- [ ] `include` 仅允许合法关系字段
- [ ] `select` 排除 hidden 字段
- [ ] autoInject 不被用户提交覆盖
- [ ] readonly 字段在创建/更新时被忽略

## 配置校验

- [ ] 修改 `scaffold.config.js` 后重启生效
- [ ] 非法模型名/角色名配置阻止启动
- [ ] 缺少 `auth.jwt.secret` 阻止启动

## 前端检查

- [ ] 顶部导航按 schema 模型动态生成
- [ ] 列出所有非 User 模型
- [ ] 点击导航跳转到对应列表页
- [ ] 通用列表页显示所有非隐藏标量字段
- [ ] 通用详情页显示反向关联数据
- [ ] 通用表单页只显示可编辑字段
- [ ] 新增模型后在首页自动出现

## 不做（本阶段 PO 范围外）

- 批量操作
- 导入导出
- `@scaffold.validate`
- 关联快捷创建
- PostgreSQL 正式支持
