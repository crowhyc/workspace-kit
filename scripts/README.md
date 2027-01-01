# 构建与发布

从仓库根目录执行。改动共用模板或网页后，先生成单文件向导，再验证两个入口。

```sh
node scripts/build.js
node --test test/workspace.test.js
node scripts/publish.js
```

最后一行只在临时目录测试固定的公开文件清单，需要 Git。检查清单里没有用户资料、工作目录或备份。

仅在用户明确要用当前个人账号新建公开仓库时，先用 `gh auth status` 核实身份，再执行 `node scripts/publish.js --public`。它会新建 workspace-kit、推送 main 并检查远端提交。同名仓库已存在时停止。日常更新现有仓库请走普通 Git 提交流程。

[回到使用指南](../README.md)
