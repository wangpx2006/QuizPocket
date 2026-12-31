# 口袋刷题 QuizPocket

[![一键安装口袋刷题](install.svg)](https://wangpx2006.github.io/QuizPocket/#install)

点上方按钮进入安装页，按浏览器提示确认。若旧版提示有更新，请关闭所有口袋刷题窗口后再点一次。

手机和电脑都能用的离线刷题 PWA。无账号、后台、AI 服务或第三方运行依赖。当前版本内置 3431 道题和解析，涵盖病理学、病理生理学和药理学共 82 章。仅供课程复习。

[直接打开口袋刷题](https://wangpx2006.github.io/QuizPocket/)  |  [独立题库](https://github.com/wangpx2006/QuizPocket-Bank)

## 开始使用

1. 首次联网打开应用，等顶部显示「可离线使用」。在浏览器菜单选择安装应用或添加到主屏幕。iPhone 可从 Safari 的分享菜单添加。
2. 选择课程和章节，题量留空即选全部。章节练习当场批改，独立考核交卷后显示解析。
3. 直接看答案会记为不确定，不记为答错。点「错题本」「不确定题」或「合并复测」后开始练习。历史错题即使复测答对仍会保留。
4. 展开章节查看统计和按知识点练习。首页包含练习和考核，章节正确率只统计普通练习。

记录存在本机当前浏览器的 IndexedDB 中，不跨设备同步。清除网站数据、使用无痕模式或系统回收存储可能导致记录丢失。考核供自测使用，答案在离线题库中。

## 本地运行

需要 Node.js 22 或以上，预览示例使用 Python 3。将源码仓和 QuizPocket-Bank 题库仓放在同一父目录下，进入源码目录执行

    node build.mjs
    python -m http.server 18763 --bind 127.0.0.1 --directory dist

打开 http://127.0.0.1:18763/ 。不要双击 HTML。运行 node --test 检查组卷、记录及打包规则。浏览器回归另需安装 Python Playwright 和 Chromium，在默认医学题库构建后运行 python smoke.py。

## 维护题库

执行 node build.mjs path/to/bank.json 可单独换库。默认使用题库仓 medical.json，另附独立的 demo.json 供测试，打包器仅收录状态 active、reviewed 为 true、distribution 为 approved 且有授权编号的条目。字段检查无法代替人工授权审核。题目内容变化需保留 id 并递增 version，旧卷保留原版本。

将干净构建的 dist 内容发布到 gh-pages 分支根目录，保留 .nojekyll，保持网址和目录稳定。建议让 sw.js 每次联网重新验证。更新时重新构建并整体替换，用户联网打开后等待更新提示，关闭所有应用窗口再打开即可。浏览器能读取整个题库，切勿打包私人或仅限内部使用的资料。

源码采用 [MIT 许可](LICENSE)。题库和解析单独管理，供同学免费学习，源码许可不适用于题库。
