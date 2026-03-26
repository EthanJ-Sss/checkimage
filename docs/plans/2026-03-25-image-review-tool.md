# 图片评审工具 Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 构建一个纯前端图片评审网页，支持导入双列表格、逐条评价两张图片，并在结果页查看全部评价明细。

**Architecture:** 使用一个静态 `index.html` 承载三个视图：数据导入、图片评审、结果查看。核心逻辑放在 `src/app.js` 中，包含文本解析、状态存储、统计与 DOM 渲染；评价结果通过 `localStorage` 持久化。自动化测试聚焦在纯函数层，使用 Node 内置测试框架。

**Tech Stack:** HTML、CSS、原生 JavaScript（ES Modules）、Node `--test`

---

### Task 1: 建立可测试的核心逻辑

**Files:**
- Create: `E:\Demo\4Tools\checkimage\src\app.js`
- Create: `E:\Demo\4Tools\checkimage\tests\app.test.js`

**Step 1: Write the failing test**

编写以下测试：
- `parseImageList` 能从原始文本解析出记录数组
- `upsertEvaluation` 能为指定记录写入 `characterfull` 或 `halfbody` 评价
- `getReviewSummary` 能统计已完成数与通过/不通过数

**Step 2: Run test to verify it fails**

Run: `node --test`

Expected: FAIL，提示模块或方法不存在

**Step 3: Write minimal implementation**

在 `src/app.js` 中实现：
- `parseImageList(text)`
- `upsertEvaluation(evaluations, recordId, field, decision)`
- `getReviewSummary(records, evaluations)`
- `loadState(storage)`
- `saveState(storage, state)`

**Step 4: Run test to verify it passes**

Run: `node --test`

Expected: PASS

### Task 2: 搭建单页评审界面

**Files:**
- Create: `E:\Demo\4Tools\checkimage\index.html`
- Create: `E:\Demo\4Tools\checkimage\styles.css`
- Modify: `E:\Demo\4Tools\checkimage\src\app.js`

**Step 1: Write the failing test**

不为 DOM 外观补自动化测试，沿用 Task 1 的逻辑测试，先补一个失败测试验证 `buildResultsRows` 能返回结果页行数据。

**Step 2: Run test to verify it fails**

Run: `node --test`

Expected: FAIL，提示 `buildResultsRows` 未定义

**Step 3: Write minimal implementation**

新增：
- 顶部导航
- 数据导入区
- 当前记录卡片
- 两张图片的独立评价按钮
- 上一条 / 下一条控制
- 结果表格

在 `src/app.js` 中完成初始渲染、事件绑定、状态刷新与本地保存。

**Step 4: Run test to verify it passes**

Run: `node --test`

Expected: PASS

### Task 3: 完善结果页与导出能力

**Files:**
- Modify: `E:\Demo\4Tools\checkimage\src\app.js`
- Modify: `E:\Demo\4Tools\checkimage\index.html`

**Step 1: Write the failing test**

新增导出测试：
- `exportResultsAsCsv` 返回包含表头和评价结果的 CSV 文本

**Step 2: Run test to verify it fails**

Run: `node --test`

Expected: FAIL，提示导出函数不存在

**Step 3: Write minimal implementation**

在结果页加入：
- 明细表
- 搜索框
- 导出 JSON
- 导出 CSV

实现 `exportResultsAsJson` 与 `exportResultsAsCsv`。

**Step 4: Run test to verify it passes**

Run: `node --test`

Expected: PASS

### Task 4: 验证与收尾

**Files:**
- Review: `E:\Demo\4Tools\checkimage\index.html`
- Review: `E:\Demo\4Tools\checkimage\styles.css`
- Review: `E:\Demo\4Tools\checkimage\src\app.js`
- Review: `E:\Demo\4Tools\checkimage\tests\app.test.js`

**Step 1: Run the full test suite**

Run: `node --test`

Expected: PASS

**Step 2: Check diagnostics**

读取最近修改文件的 lints，确认没有明显语法问题。

**Step 3: Manual verification**

手动确认：
- 导入真实表格可得到 402 条
- 可以分别给两张图打标
- 刷新后进度与评价存在
- 结果页显示明细
- 导出文件内容正确
