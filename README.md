# Rednote Top Posts Finder

Chrome 插件：在小红书网页端自动滚动采集帖子，并统计互动数据排行榜。

## 功能

- 点赞 Top10（默认）
- 收藏 Top10（可选）
- 评论 Top10（可选）
- 统计结果一键导出 CSV
- 每条帖子支持复制链接

## 支持页面

- 用户主页：`https://www.xiaohongshu.com/user/profile/...`
- 发现页：`https://www.xiaohongshu.com/explore`

## 工作原理

- 仅通过页面 DOM 节点读取数据
- 不调用额外互动统计接口
- 采集收藏/评论时采用“模拟人工点击 + 冷却等待”节奏

## 安装（开发者模式）

1. 打开 Chrome：`chrome://extensions`
2. 开启右上角“开发者模式”
3. 点击“加载已解压的扩展程序”
4. 选择本项目目录：`~/Desktop/projects/xhs-top-post-finder-extension`

## 使用

1. 打开小红书用户主页或发现页
2. 点击插件图标
3. 点击“开始统计”
4. 可选：勾选“同时统计收藏 + 评论 Top10”
5. 统计完成后可点击“导出 CSV”
6. 运行中可随时点击“停止”，插件会输出当前已采集结果

## 导出 CSV 字段

- 序号
- 标题
- 链接
- 点赞 / 收藏 / 评论
- 点赞Top10排名 / 收藏Top10排名 / 评论Top10排名
- 详情读取状态
- 失败原因

## 项目结构

- `manifest.json`：Chrome Extension Manifest v3
- `popup.html`：插件面板结构
- `popup.css`：插件样式
- `popup.js`：采集、解析、排序、导出逻辑
- `icons/`：插件图标资源

## 免责声明

- 本项目仅用于学习与效率工具用途，请遵守小红书平台服务条款与当地法律法规。
- 页面结构变化、访问限制、登录态失效等都可能导致识别失败或数据偏差。

## License

[MIT](./LICENSE)
