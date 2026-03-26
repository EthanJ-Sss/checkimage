# 协作版图片评审工具 Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 让多人访问同一个部署站点时可以共享评审结果，并支持正序/倒序两种浏览方式。

**Architecture:** 将现有纯静态站点升级为一个 Node 服务：同一进程负责提供静态文件、读取 `imageList` 数据源、暴露评审 API、并将评审结果持久化到服务器本地 JSON 文件。前端不再把评价保存在本地，而是通过匿名 `reviewerId` 与后端同步；顺序偏好和当前位置仍保存在本地浏览器。

**Tech Stack:** Node.js 内置 `http/fs/path`、原生 JavaScript、Node `--test`

---

### Task 1: 抽离共享数据模型与测试

**Files:**
- Modify: `E:\Demo\4Tools\checkimage\src\app.js`
- Modify: `E:\Demo\4Tools\checkimage\tests\app.test.js`

**Step 1: Write the failing test**

新增纯函数测试：
- 默认顺序与倒序排列
- 单条记录的多人评审汇总
- 结果页行数据包含“我的结果”和“其他人汇总”

**Step 2: Run test to verify it fails**

Run: `node --test`

Expected: FAIL，提示新函数不存在或返回结构不对

**Step 3: Write minimal implementation**

在 `src/app.js` 中实现：
- 顺序处理函数
- reviewerId 读取/生成函数
- 多人评审汇总函数
- 结果页行数据构造函数

**Step 4: Run test to verify it passes**

Run: `node --test`

Expected: PASS

### Task 2: 实现共享后端服务

**Files:**
- Create: `E:\Demo\4Tools\checkimage\server.js`
- Create: `E:\Demo\4Tools\checkimage\data\reviews.json`

**Step 1: Write the failing test**

为后端数据层补最小测试：
- 从 `imageList` 解析记录
- 写入单条评审结果
- 重新读取后结果存在

**Step 2: Run test to verify it fails**

Run: `node --test`

Expected: FAIL

**Step 3: Write minimal implementation**

实现：
- `GET /api/bootstrap`
- `GET /api/reviews`
- `POST /api/reviews`
- 静态文件分发
- 本地 JSON 原子写入

**Step 4: Run test to verify it passes**

Run: `node --test`

Expected: PASS

### Task 3: 改造前端为协作模式

**Files:**
- Modify: `E:\Demo\4Tools\checkimage\index.html`
- Modify: `E:\Demo\4Tools\checkimage\styles.css`
- Modify: `E:\Demo\4Tools\checkimage\src\app.js`

**Step 1: Write the failing test**

补一个失败测试验证结果行会包含倒序场景和协作摘要。

**Step 2: Run test to verify it fails**

Run: `node --test`

Expected: FAIL

**Step 3: Write minimal implementation**

新增：
- 正序/倒序切换
- 匿名 reviewerId 本地保存
- 页面初始化请求 bootstrap
- 每 5 秒轮询共享结果
- 当前记录协作摘要
- 结果页共享汇总显示

**Step 4: Run test to verify it passes**

Run: `node --test`

Expected: PASS

### Task 4: 更新部署脚本与验证

**Files:**
- Modify: `E:\Demo\4Tools\checkimage\auto_deploy.py`

**Step 1: Update deployment**

将 systemd 服务从 `serve` 改为 `node server.js`，并上传：
- `server.js`
- `imageList`
- `data/`
- 前端静态文件

**Step 2: Local verification**

Run:
- `node --test`
- `node server.js`

Expected:
- 测试通过
- 本地接口和网页正常

**Step 3: Remote deployment**

部署到当前线上端口并检查公网响应。
