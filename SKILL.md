---
name: playwright-visual-report
description: 解压 Playwright 压缩报告包（支持 zip/tar.gz 多重嵌套），生成包含截图对比的单文件自包含 HTML 报告，可直接部署为 GitHub Pages。当用户需要生成 Playwright visual test 报告时使用。
disable-model-invocation: true
allowed-tools: Bash, Read
---

# Playwright Visual Report

从压缩包生成 Playwright visual test 截图对比报告。

## 用法

```
/playwright-visual-report <archive-path> [--dist <output-dir>] [--title "报告标题"] [--config categories.json]
```

**参数说明：**
- `<archive-path>`：压缩包路径（`.zip`、`.tar.gz`，支持 zip 内嵌 tar.gz）
- `--dist`：输出目录（默认：调用项目根目录下的 `test-visual-report-dist/`）
- `--title`：报告标题（默认：`Playwright Visual Test Report`）
- `--config`：自定义分类配置 JSON 路径（默认使用内置分类）

## 执行步骤

$ARGUMENTS 中提取参数后：

### Step 1 — 解压

```bash
bash "$(dirname "$0")/scripts/extract.sh" "<archive-path>" "<output-dir>"
```

自动检测压缩层级：
- `zip → tar.gz → playwright-report/`
- `zip → playwright-report/`
- `tar.gz → playwright-report/`

### Step 2 — 生成报告

```bash
node "$(dirname "$0")/scripts/gen-visual-report.js" "<output-dir>" \
  --output "<output-dir>/visual-report.html" \
  [--title "<title>"] \
  [--config "<config-path>"]
```

输入优先级：`report.json` > `index.html`（自动从 base64 zip 提取）

### Step 3 — 输出结果

报告生成后告知用户：
- 输出文件路径
- 文件大小
- 失败用例数量 + 分类汇总
- 部署提示（可将 HTML 文件推送至 GitHub Pages 分支）

## 自定义分类配置

`--config` 接受 JSON 文件，格式：

```json
[
  { "id": "mycat", "label": "My Category", "color": "#f59e0b", "keywords": ["keyword1", "keyword2"] },
  { "id": "other", "label": "Other",        "color": "#94a3b8", "keywords": [] }
]
```

- 最后一个 `id: "other"` 为兜底分类（无需 keywords）
- 关键词匹配规则：文件名 + 测试路径 + 测试标题合并后做 toLowerCase 子串匹配
