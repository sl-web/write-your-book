# 写书程序（write_your_book）

以**结构与素材**为骨架的长篇非虚构写作工作台。产品北极星是完稿率，不是功能数量。
本仓库是《写书程序_代码执行方案 v1.0》的可运行实现，聚焦 P0 六项能力。

---

## 快速开始

```bash
npm install
npm run dev          # http://localhost:4310
```

首次启动会自动建库（`data/app.db`）并写入一本示例书，打开就有东西可看。
想清空重来：`npm run db:reset`，然后重启服务。

生产构建：

```bash
npm run build
npm start
```

> 数据库用的是 Node 内置的 `node:sqlite`，**不需要另装 PostgreSQL 或 Prisma**。

---

## 已实现（对照方案第五章 P0）

| 方案要求 | 实现 | 说明 |
|---|---|---|
| M1 章节树 | ✅ | 卷/章/节三层、拖拽重排、双击改名、状态标记、逐章字数 |
| M2 编辑器 | ✅ | Tiptap（ProseMirror），标题/列表/引用/代码块，中文 IME 原生处理 |
| 自动保存 | ✅ | 2s 防抖 + 15s 强制冲刷 + 切页/失焦立即冲刷 + `opId` 幂等 + 乐观锁 |
| M3 导出 docx | ✅ | 封面 + 目录域 + 三级标题 + 宋体/黑体 + 页码；目录在 Word 里按 F9 刷新 |
| M3 导出 md / txt | ✅ | 同一份 ProseMirror JSON 派生，不维护第二套结构 |
| 字数与目标 | ✅ | 中文口径（汉字 1 字 / 英文单词 1 字），今日 / 本章 / 全书三档 |
| 本地快照 | ✅ | 5 分钟或净增 1000 字自动快照，保留 50 份；手动版本永久保留 |
| 冲突处理 | ✅ | 409 后三选一：保留本地 / 用云端 / 另存冲突副本 |
| 离线兜底 | ✅ | IndexedDB 存草稿，恢复联网后提示"发现本地草稿" |
| 流程 A 从零开书 | ✅ | 立项页（写给谁 / 解决什么 / 目标字数 / 截止日）+ 三套结构模板 |

### 顺手做完的 P1 部分

- 大纲卡片（章节意图 + 摘要 + 目标字数）
- 版本 diff 的前置能力：快照列表、恢复、恢复前自动留存（`PRE_RESTORE`）
- 最近 14 天写作柱状图
- 结构模板：问题—方案型 / 时间线型 / 教程型 / 空白

### 明确没做（anti-scope，与方案一致）

多人协同、CRDT、评论、移动端、epub / PDF 精排版、模板市场、插件体系、AI 生成。

---

## 与执行方案的三处偏离（都是环境约束，不是取舍）

| 方案 | 实现 | 原因 |
|---|---|---|
| PostgreSQL + Prisma | Node 内置 `sqlite` + 手写 SQL | 运行环境没有 PG，也不给装。表结构、外键、级联、索引与方案逐条对齐，迁回 PG 只改 DDL 与类型映射 |
| Tailwind + shadcn/ui | 手写 CSS + 设计变量 | 三栏工作台需要像素级控制，且要减少构建环节的故障点 |
| 账号体系（Auth.js） | 无登录，单用户本地模式 | 自用与作品集阶段，登录只会挡住演示。`users` 表已建好，接 Auth.js 时不用改表 |

其余约束（章节与正文分表、`orderKey` fractional index、编辑器只加载当前章、
派生字段可重建）**全部按方案实现**，这是三个"改了就救不回"的决策。

---

## 目录结构

```
src/
├── app/
│   ├── books/page.tsx                 书架（服务端直读）
│   ├── books/[bookId]/page.tsx        工作台外壳
│   └── api/
│       ├── books/…                    书 CRUD、导出
│       ├── chapters/…                 章节 CRUD、move、doc、snapshots、restore
│       └── health/                    健康检查
├── components/
│   ├── Shelf.tsx                      书架 + 建书弹窗
│   ├── Workbench.tsx                  三栏编排与状态
│   ├── ChapterTree.tsx                章节树、拖拽、行内菜单
│   ├── EditorPane.tsx                 Tiptap + 自动保存 + 冲突对话框
│   └── RightDrawer.tsx                大纲 / 统计 / 版本
├── lib/
│   ├── db.ts                          SQLite 连接、DDL、示例书
│   ├── repo.ts                        全部业务读写（工作台唯一数据入口）
│   ├── prose.ts                       PM JSON → 文本 / Markdown / 块序列
│   ├── export/to-docx.ts              docx 生成（目录域、中文字体）
│   ├── orderkey.ts                    fractional index
│   └── tree.ts                        扁平章节 → 树
└── scripts/                           重建派生字段、清库
```

---

## 关键设计（为什么这么写）

**1. 结构与正文分表。**
`chapters` 存标题、意图、状态、`order_key`；`documents` 存正文 JSON。
拖拽只 `UPDATE` 一行 `order_key`，正文一个字节都不动。
这就是"改大纲不等于重排全文"的物理实现。

**2. 编辑器永远只装一章。**
路由到章节级，`documents.content` 按章取。20 万字的书在编辑器里始终只有当前这一章，
性能问题从"能不能扛"变成"不用扛"。

**3. 派生字段可抛弃。**
`plain_text` / `word_count` / `char_count` 全部可由 `content` 重算。
怀疑数字不对就跑 `npm run db:rebuild-derived`，不要手工改库。

**4. 保存是幂等的。**
每次保存带 `baseRevision`，服务端 `revision` 不匹配就返回 409 并把云端内容带回前端，
绝不静默覆盖。冲突时用户必须做一次明确选择。

---

## API

| 方法 | 路径 | 说明 |
|---|---|---|
| GET / POST | `/api/books` | 书架 / 建书 |
| GET / PATCH / DELETE | `/api/books/:id` | 书详情（含章节树、统计、每日字数）/ 改 / 删 |
| GET | `/api/books/:id/export?format=docx\|md\|txt` | 导出 |
| POST | `/api/chapters` | 新建章节（`parentId` / `afterId`） |
| PATCH / DELETE | `/api/chapters/:id` | 改元数据 / 删除（级联子章） |
| POST | `/api/chapters/:id/move` | 移动（防环、限三层） |
| GET / PUT | `/api/chapters/:id/doc` | 读正文 / 保存（乐观锁，冲突 409） |
| GET / POST | `/api/chapters/:id/snapshots` | 快照列表 / 存版本 |
| POST | `/api/chapters/:id/restore` | 恢复快照（先存 `PRE_RESTORE`） |
| GET | `/api/health` | 健康检查 |

---

## 验收记录（本次实跑）

- 建书（教程模板）→ 6 章骨架，字数 0，`orderKey` 递增 ✅
- 保存正文 → `revision` 1→2，字数与字符数同步，自动产生快照 ✅
- 用过期 `baseRevision` 保存 → 409 + 云端内容返回 ✅
- 章节移动 → 新键 `a2V` 插入到 `a2` 与 `a3` 之间，正文未变 ✅
- 把父章拖进自己的子章 → 422 `CYCLE_MOVE` ✅
- 导出 docx → 19 个部件、含 TOC 域、8 个标题、`eastAsia=宋体/黑体` ✅
- 导出 md → 标题层级、引用、段落正确 ✅
- 浏览器实测：打字 3 秒后状态为「已保存」，无控制台报错 ✅

---

## 已知限制

1. 目录页码只能由 Word 打开后刷新（`Ctrl+A` → `F9`），后端算不准 20 万字分页。
2. 拖拽只支持"放到某章之后"，把章节拖到列表最前需要走行内菜单或用「提升一级」。
3. 没有富文本表格：粘贴表格会降级成段落，这是 MVP 的有意取舍。
4. 单用户本地模式，没有登录与多端同步。

## 下一步（对应方案 P1 / P2）

- 素材库：`materials` / `material_links` 表已建好，只差上传与右栏卡片。
- 一致性校验：`glossary_terms` / `term_occurrences` 已就位，先做术语别名与数字口径两条规则。
- 段落级 AI：`/api/ai/paragraph` 预留，`materialIds` 必填——没有素材不许续写。
