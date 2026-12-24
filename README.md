# [今日阅报](https://jiangzzzzzzzzzq.github.io/daily-news/)

按北京时间浏览今天和昨天的新闻，可按科技、金融、体育分类，也可在分类下方查看各家报道数量、按媒体筛选，并通过中英文标题搜索。焦点区优先展示华尔街日报中文网、BBC 中文和 IT之家的近期报道。收藏和主题偏好保存在当前浏览器。

## 来源

- 华尔街日报中文网使用 Google 新闻的站点限定 RSS。补充道琼斯科技英文 RSS，缺少中文报道时使用官方世界新闻英文 RSS。部分原文需订阅。
- BBC 中文使用官方 RSS，优先匹配简体中文首页标题与文章地址。BBC 英文收录国际、科技、商业和体育四个栏目，原文链接保留英文版。
- IT之家使用官方 RSS。新浪财经和新浪体育使用各自的滚动新闻列表。
- 中国新闻网使用滚动、财经和体育 RSS。

本站仅索引标题、时间和链接，报道归各媒体所有。主题按栏目和标题关键词匹配，可能有误差或交叉，全部列表按链接及同一来源的标题去重。

## 英文标题翻译

BBC 英文和华尔街日报英文标题默认显示简体中文。点击「查看英文」或「译为中文」逐条切换，点击标题前往媒体原文。BBC 的「翻译全文」链接在新标签页中请求 Google 翻译，外部网页翻译可能受媒体网站限制。

后台用 [Argos Translate 英中模型 1.9](https://argos-net.com/v1/translate-en_zh-1_9.argosmodel) 离线处理新标题，并复用上次部署的译文。原始 [OPUS-MT](https://github.com/Helsinki-NLP/Opus-MT) 模型由 Jörg Tiedemann 和 Santhosh Thottingal 等人开发，采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可。模型解码后做简体转换和标点处理。机器译文可能误解人名和数字，以原报道为准。translations.json 可按完整英文标题校正译文，原标题发生变化时重新翻译。模型不可用时保留原文和手动翻译链接。

## 更新

- 页面在前台时每分钟检查一次后台索引，并直接读取允许跨域访问的中国新闻网三路订阅和道琼斯科技订阅。点击顶部时间按钮可手动检查，悬停查看后台索引时间及直连状态。切回网页和恢复联网时也会检查。直连失败时仍可使用后台索引。
- GitHub Actions 每 5 分钟计划执行 Daily News，按北京时间每小时第 02、07、12 分等时刻触发。受媒体缓存、网络及 GitHub 调度影响，实际更新可能延迟。可从 Actions 中选择 Daily News 并用 Run workflow 手动触发。若 GitHub 因长期无仓库活动而暂停任务，可在 Actions 重新启用。
- 构建合并上次发布的两日索引，仅接受允许的来源与 HTTPS 域名。没有任何近期报道时保留上次部署。地址变更时请同时修改 build.py 中的 BASE。

## 本地预览

在仓库根目录使用 Python 3.12 执行以下命令，打开 http://localhost:8000/ 。

```sh
python -m pip install -r requirements.txt
python build.py
python -m http.server 8000 --directory site --bind 127.0.0.1
```
