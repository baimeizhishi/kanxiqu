# 看戏去 · 开演提醒（自发自收）

关掉网页也能收到开演提醒：GitHub 每天北京时间 08:00 读一次你的演出清单，用**你自己的邮箱**发一封提醒给**你自己**。零费用、不备案、无需服务器常开，授权码只存在你的 GitHub 仓库变量里。

## 工作原理

```
看戏去网页 → 生成演出清单 JSON → 存进 GitHub Secret (REMIND_DATA)
                                        ↓
                       GitHub Actions 每天 08:00 运行
                                        ↓
                   筛出未来 N 天内、未提醒过的演出
                                        ↓
              用你的邮箱 SMTP 发一封提醒给你自己（自发自收）
```

- **现查现发**：提醒跟着清单走。你新增/删改演出后，重新生成清单更新 `REMIND_DATA` 即可，无需改其它设置。
- **不重复**：同一场演出只提醒一次（用缓存记录，保留最近 200 条）。
- **隐私**：演出清单和授权码都是你自己的 Secret，加密存储，网页端不接触授权码。

## 配置步骤（一次配置，长期自动）

### 1. 生成清单
在「看戏去」网页点导航栏 🔔 → 「② 邮件自动提醒」→ 填收件邮箱、提前天数 → 点「生成演出清单」→ 「复制清单」。

### 2. 添加 5 个 Secret
打开仓库 [Settings → Secrets and variables → Actions](https://github.com/baimeizhishi/kanxiqu/settings/secrets/actions)，点 **New repository secret** 逐个添加：

| 变量名 | 值 | 说明 |
|---|---|---|
| `REMIND_DATA` | 第 1 步复制的清单全文 | 含场次 / 日期 / 提前天数 |
| `MAIL_TO` | 你的常用邮箱 | 收件人（填你自己） |
| `SMTP_HOST` | `smtp.qq.com` | QQ 邮箱；163 用 `smtp.163.com` |
| `SMTP_PORT` | `465` | SSL 端口 |
| `SMTP_USER` | 你的 QQ 邮箱 | 发件邮箱（与授权码对应） |
| `SMTP_PASS` | 邮箱授权码 | 邮箱「设置→账户→POP3/SMTP」生成的专用密码，**不是登录密码** |

> QQ 邮箱授权码：登录 QQ 邮箱网页版 → 设置 → 账户 → POP3/IMAP/SMTP 服务 → 开启 → 生成授权码。

### 3. 启用工作流
打开仓库 **Actions** 页，找到「开演提醒」，确认已启用（默认启用）。可点右侧 **Run workflow** 手动测试。

## 更新演出后

回到网页重新「生成演出清单」→ 复制 → 更新 `REMIND_DATA` 这个 Secret 的值即可。改了时间的演出会因 key 变化而重新提醒一次。

## 常见问题

- **没收到邮件？** 先手动 Run workflow 看日志：若提示"缺少 Secret"，说明上面某个变量没填全；若提示"发送失败"，检查授权码是否正确、SMTP 是否开启。
- **会骚扰别人吗？** 不会。发件人和收件人都是你自己，只对自用开放。
- **授权码安全吗？** 授权码只存在 GitHub 加密 Secret 中，随时可在邮箱设置里作废；网页和代码里都不含授权码。
- **想暂停？** 在 Actions 页禁用该工作流，或删除 `REMIND_DATA` 即可（脚本会优雅跳过）。

## 附录：定时任务文件（手动创建用）

> GitHub 出于安全限制，禁止用 API/Token 直接创建 `.github/workflows/` 下的文件，需要你在网页手动建一次（一次性）。发信脚本 `.github/scripts/send-reminder.mjs` 已由助手上传好，你只需新建下面这个 workflow 文件。

1. 打开仓库 → **Add file → Create new file**，文件名填：`.github/workflows/reminder.yml`
2. 粘贴下面的内容，**Commit new file**。

```yaml
name: 开演提醒
on:
  schedule:
    - cron: '0 0 * * *'   # 每天北京时间 08:00（UTC 00:00）
  workflow_dispatch:
permissions:
  contents: read
  actions: write
concurrency:
  group: kanxiqu-reminder
  cancel-in-progress: false
jobs:
  remind:
    runs-on: ubuntu-latest
    steps:
      - name: 检出仓库
        uses: actions/checkout@v4
      - name: 准备 Node
        uses: actions/setup-node@v4
        with:
          node-version: '20'
      - name: 安装 nodemailer
        run: npm install nodemailer@6 --no-save --silent
      - name: 恢复已提醒缓存
        uses: actions/cache@v4
        with:
          path: .github/reminder-sent.json
          key: kanxiqu-reminder-sent
      - name: 发送开演提醒
        env:
          REMIND_DATA: ${{ secrets.REMIND_DATA }}
          MAIL_TO: ${{ secrets.MAIL_TO }}
          SMTP_HOST: ${{ secrets.SMTP_HOST }}
          SMTP_PORT: ${{ secrets.SMTP_PORT }}
          SMTP_USER: ${{ secrets.SMTP_USER }}
          SMTP_PASS: ${{ secrets.SMTP_PASS }}
          SENT_CACHE_FILE: .github/reminder-sent.json
        run: node .github/scripts/send-reminder.mjs
```

3. 建好后到 **Actions** 页点 **Run workflow** 手动测试一次，确认收到邮件即可。
