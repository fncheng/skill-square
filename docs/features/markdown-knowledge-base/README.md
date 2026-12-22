---
type: feature
feature: markdown-knowledge-base
status: active
created: 2026-08-27
updated: 2026-12-22
related: []
---

# Markdown 知识库

## 功能概览

Markdown 知识库统一承载解决方案、学习笔记和杂谈，支持列表、详情、编辑、删除、文件导入导出、Markdown 渲染和单人批注。

## 当前行为

- 解决方案、学习笔记和杂谈分别提供列表、详情、创建、更新、删除、导入与导出接口。
- 三类内容均保存标题、摘要、Markdown 正文、分类和字符串标签；新建、更新或导入时至少保留一个标签。
- 用户可以选择渲染后的正文并创建 Markdown 批注；批注使用文本偏移与原文上下文双锚点定位。
- 删除学习笔记、解决方案或杂谈时，其关联批注级联删除；正文变化导致锚点无法唯一匹配时，前端保留批注并允许重新关联。
- 访客可以读取和导出内容、查询批注；内容与批注写操作需要管理员会话。
- 三类详情页通过导出菜单选择 Markdown 正文（`.md`）或 JSON 迁移文件；编辑器正文工具栏支持导入、导出 Markdown，全屏时同样可用。编辑器导出包含当前未保存的正文，不触发保存。
- Markdown 导入只替换正文，非空且不同时先确认；标题、摘要、分类、标签与批注保持不变。导入可撤销、重做，点击保存后才更新服务器记录。
- 三类编辑器的整个正文源码输入框支持拖入单个 Markdown 文件，悬停时显示提示，释放后复用图标导入的校验和确认流程；普通与全屏源码区均可使用，预览区不接收。文本和链接拖拽保留原有行为。
- 笔记和解决方案的新建、编辑共用 `KnowledgeEditor`，自动暂存标题、摘要、分类、原始标签输入和正文；会话过期时原页面重新登录，登录成功后再次保存。
- 草稿保存在当前标签页的 `sessionStorage`，支持刷新或完整登录页往返后的恢复。服务器基线变化时要求选择本地草稿或服务器内容，并提供下载备份；恢复后仍视为未保存。
- 保存成功、明确放弃修改或主动退出后清理对应草稿；被动过期保留，超过 24 小时的草稿在读取或应用初始化时清理。存储失败时保留内存输入并提示下载备份。

## 约束与限制

- 批注只能关联一个学习笔记、解决方案、杂谈或模型回答；模型回答的访问控制见模型回答库文档。
- Markdown 正文与批注分别持久化，批注不是对原文的直接修改。
- JSON 文件导入导出遵循项目定义的 `ContentTransferFile` 数据契约；列表“导入 JSON”用于迁移并创建记录。
- Markdown 导入仅接受不超过 512 KB 的 UTF-8 `.md` 文本（支持 BOM），不解析 frontmatter、不打包图片附件。正文替换后批注可能需要重新关联，沿用现有定位流程；Markdown 文件大小限制不代表预览性能保证。
- 拖入多个文件或文件夹时整次拒绝，不遍历目录；保存、导入、替换确认或草稿恢复期间不接收第二个文件。拖拽只读取本地文件，不自动上传或保存。
- 第一阶段草稿保护只接入笔记、解决方案，不包括杂谈等其他编辑器；不承诺关闭标签页后或跨设备恢复。草稿是本地明文数据，不包含认证凭据。
- 恢复时的服务器基线检查用于提醒，不能替代服务端原子版本校验，也不保证防止其他标签页并发覆盖。

## 关联文档

- [解决方案 API](../../api/solutions.md)
- [学习笔记 API](../../api/notes.md)
- [杂谈 API](../../api/miscellanies.md)
- [Markdown 批注 API](../../api/annotations.md)
- [数据结构](../../api/schemas.md)
- [架构设计](../../architecture.md)
- [登录过期编辑内容保护方案及实施记录](../../plans/2026-12-20-01-登录过期编辑内容保护-方案.md)
- [Markdown 文件导入导出与交互设计方案](../../plans/2026-12-22-01-Markdown文件导入导出与交互设计-方案.md)
- [Markdown 正文拖拽导入交互方案](../../plans/2026-12-22-02-Markdown正文拖拽导入交互-方案.md)
- [批注交互原型](./prototype.md)

## 代码位置

- `apps/web/src/views/SolutionList.tsx`
- `apps/web/src/views/NoteList.tsx`
- `apps/web/src/views/MiscellanyList.tsx`
- `apps/web/src/components/markdown`
- `apps/web/src/hooks/use-editor-draft.ts`
- `apps/web/src/lib/editor-draft.ts`
- `apps/web/src/hooks/use-content-transfer.ts`
- `apps/web/src/utils/markdown-transfer.ts`
- `apps/web/src/utils/markdown-file-drop.ts`
- `apps/web/src/types/markdown-transfer.ts`
- `apps/api/src/solutions`
- `apps/api/src/notes`
- `apps/api/src/miscellanies`
- `apps/api/src/annotations`
- `apps/api/prisma/schema.prisma`

## 相关 Bug 记录

- [未保存内容离开编辑页或关闭 SKILL 弹窗时丢失](../../bugs/BUG-20261115-001-未保存内容离开时丢失.md)
- [编辑页加载期间输入可能被详情覆盖](../../bugs/BUG-20261115-002-编辑页加载覆盖输入.md)
- [保存期间继续输入可能随页面跳转丢失](../../bugs/BUG-20261115-003-保存期间输入丢失.md)
