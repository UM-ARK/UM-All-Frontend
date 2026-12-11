---
name: git-commit
description: 生成 Git commit message（Gitmoji + 繁體中文）或合併 Pull Request 時保留原作者資訊的操作規範。
---

# Git Commit 與 PR 合併規範

## 一、Commit Message 格式

- 使用 **Gitmoji**（https://gitmoji.dev/）＋**港澳繁體中文**描述（標題建議 50 字元內，正文可選空一行條列）。
- 禁用簡體中文，不使用 `feat:`／`fix:` 等 Conventional Commits 前綴；優先用 Unicode Emoji（如 `✨`、`🐛`、`💄`、`♻️`、`📝`、`✅`、`🔧`），不與 shortcode 混用。

## 二、合併 PR 保留原作者資訊

合併他人 PR 時**必須保留原作者**，不得以自己的 Git 作者覆蓋：
- GitHub 網頁選 "Merge pull request"，或 `gh pr merge <pr-number> --merge`，或 `git merge --no-ff <branch>`。
- 若需修改提交，務必加上 `--author="Original Author <author@example.com>"`。
