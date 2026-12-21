---
type: feature
feature: access-control
status: active
created: 2026-08-27
updated: 2026-12-20
related: []
---

# 访问控制

## 功能概览

访问控制提供固定单管理员登录、浏览器 Cookie 会话恢复和访客只读访问模式。

## 当前行为

- 唯一管理员用户名固定为 `admin`，密码哈希和 JWT secret 由运行环境提供，不建立用户表或 Session 表。
- 登录成功后后端签发 `HttpOnly`、`SameSite=Strict` Cookie，前端通过 session 接口恢复管理员、访客或加载中的认证状态。
- `GET`、`HEAD` 和 `OPTIONS` 默认公开；业务 `POST`、`PUT`、`PATCH` 和 `DELETE` 默认由全局 Guard 要求管理员会话。
- 前端使用 `RequireAdmin` 保护新建、编辑、分类管理和标签管理路由，详情页的写操作也只对管理员显示。
- SKILL center 的所有接口、页面和下载仅对管理员开放。
- 模型回答是例外的私有读取资源：其全部前端路由、菜单、列表、详情、导出与批注查询均要求管理员会话。
- 登录接口启用频率限制。
- 页面恢复可见或获得焦点时复核会话，30 秒内合并普通复核；进入笔记、解决方案编辑页时另行复核。网络异常不会撤销正在使用的管理员状态；初次查询失败展示重试入口。
- 笔记与解决方案编辑过程中会话失效时，先暂存最新输入，再清除有效管理员身份；仅保持已获准挂载的原编辑器，通过原页面登录弹窗恢复认证。取消登录后暂停操作，可下载草稿或保留草稿返回列表。
- 多个业务 `401` 合并处理，旧会话的迟到 `401` 和会话查询结果不会覆盖新登录。登录成功后不重放保存请求，用户再次点击保存。
- 主动退出时，如当前笔记或解决方案存在未保存修改，先确认放弃；成功退出后清理本标签页管理员草稿，被动会话过期则保留。

## 约束与限制

- 前端不得读取或自行持久化 Cookie 中的 JWT。
- 本地 HTTP 需要配置 `AUTH_COOKIE_SECURE=false`，生产 HTTPS 必须配置 `AUTH_COOKIE_SECURE=true`。
- 前端路由保护只负责用户体验，后端全局 Guard 是业务写权限边界。
- 原页面重新登录仅覆盖笔记和解决方案编辑器，不允许过期身份进入其他管理页面。浏览器刷新后的访客仍需先完成登录，才能展示本地草稿。

## 关联文档

- [管理员认证 API](../../api/auth.md)
- [API 认证与权限总览](../../api/README.md#认证与权限)
- [架构设计](../../architecture.md)
- [登录过期编辑内容保护方案及实施记录](../../plans/2026-12-20-01-登录过期编辑内容保护-方案.md)
- [Docker GHCR 在线部署指南](../../docker-ghcr-deployment.md)
- [Docker 镜像离线部署指南](../../docker-image-deployment.md)

## 代码位置

- `apps/web/src/components/auth/AuthBootstrap.tsx`
- `apps/web/src/components/auth/RequireAdmin.tsx`
- `apps/web/src/components/auth/ReauthDialog.tsx`
- `apps/web/src/components/auth/AdminLoginForm.tsx`
- `apps/web/src/stores/auth.ts`
- `apps/api/src/auth`
- `apps/api/src/app.module.ts`
