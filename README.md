# 板块雷达 · A 股行业和概念轮动

[打开看板](https://kim010010110110100101101101.github.io/a-share-sector-radar/) · [多周期对照](https://kim010010110110100101101101.github.io/a-share-sector-radar/#history) · [板块轮动](https://kim010010110110100101101101.github.io/a-share-sector-radar/#rotation) · [离线版](https://kim010010110110100101101101.github.io/a-share-sector-radar/offline.html) · [自动更新记录](https://github.com/kim010010110110100101101101/a-share-sector-radar/actions/workflows/pages.yml)

按收盘数据跟踪同花顺行业与概念板块，支持日、周、月、季和最近 1、5、20、60 个交易日。行情由 GitHub Actions 采集，网页在本地浏览器内计算，无需登录。参考 [ETF 市场资金观察](https://github.com/kim010010110110100101101101/etf-national-team) 的静态发布和日期复盘方式，两个项目各自维护。

初始归档包含 2026-04-27 至 2026-12-28 的 166 个交易日、90 个行业和 387 个概念。首个交易日用作基期。新设板块和缺少基期的板块只有在数据足够时才参与排名。目录来自公开可见的板块，不保证覆盖行情软件中的所有分类。

## 怎样看

| 页面 | 适合查看 |
| --- | --- |
| [市场总览](https://kim010010110110100101101101.github.io/a-share-sector-radar/#home) | 上涨占比、涨平跌分布、沪深 300 和两类板块的领涨领跌榜 |
| [行业板块](https://kim010010110110100101101101.github.io/a-share-sector-radar/#industry) · [概念板块](https://kim010010110110100101101101.github.io/a-share-sector-radar/#concept) | 按列排序、名称或代码搜索、信号筛选、导出筛选后的全部记录 |
| [板块轮动](https://kim010010110110100101101101.github.io/a-share-sector-radar/#rotation) | 近 10 期的排名变化。点格子能看到该期详情 |
| [资金监测](https://kim010010110110100101101101.github.io/a-share-sector-radar/#funds) | 同花顺资金净流入、成交额倍数、成交量、期末上涨和下跌家数 |
| [历史复盘](https://kim010010110110100101101101.github.io/a-share-sector-radar/#history) | 横向比较四个周期，选择交易日后可在各页面间保留日期 |

点板块名称打开详情。切换四个周期可以查看各期涨跌幅、排名、走势、成交额和净流入。点分期明细的期末日期回到全市场复盘。看板底部可以下载包含当次数据的单文件 HTML。

## 统计口径

- 自然周从周一开始，自然月和季度按公历划分，未完结区间只计算截至所选交易日的表现。滚动窗口按交易日倒推。周一的今日与本周通常相同。
- 区间涨跌幅为期末收盘点位除以期初前一交易日收盘点位再减 1。单日优先用已公布的涨跌幅。只取得涨跌幅而缺区间端点收盘时，按日复合计算。缺失日行情会使对应区间退出排名。
- 行业和概念分别按未格式化的涨跌幅降序排名，同值按代码升序。名次变化取上期排名减本期排名。滚动窗口与上一个不重叠窗口对比。热力图颜色按当期相对名次映射。
- 超额为板块涨幅减沪深 300 同期涨幅，单位为百分点。最大回撤为包括基期在内的逐日收盘相对之前峰值的最大跌幅，显示为非正数。
- 成交额、成交量和净流入各自要求区间完整，任一天缺数就留空。成交额倍数为区间日均成交额除以区间开始前 20 个交易日均额。各概念可包含相同股票，不能直接相加。
- 资金净流入取同花顺披露的板块统计，不能识别真实账户、持仓变动或特定资金。资金和涨跌家数从首次取得页面快照时开始积累。早期历史没有这些快照，表中以「—」表示。
- 历史复盘沿用现存目录与已归档行情，包含来源事后修订的可能，无法还原当时完整可见的信息。仅供复盘研究。

## 来源和质量

[同花顺行业](https://q.10jqka.com.cn/thshy/)与[同花顺概念](https://q.10jqka.com.cn/gn/)提供目录、详情、资金和涨跌分布。日线按同花顺指数代码获取。[腾讯沪深 300](https://gu.qq.com/sh000300)收盘日期作为交易日基准，盘中记录不参与当日统计。历史对照使用 [market-data 公开归档](https://github.com/dengliang68-sudo/market-data/tree/main/data) 中同花顺口径的收盘、成交量和均价。数据权利归各来源，公开接口可用性及覆盖范围可能变化。

| CSV 来源标记 | 含义 |
| --- | --- |
| K | 同花顺带日期的行情，成交金额折算为亿元，股数折算为万手 |
| D | 同花顺板块详情，核对昨收或已取得的当日收盘，保留披露精度 |
| S | 同花顺概念汇总，只有当日涨跌幅和可用的净流入，等待后续日线补齐 |
| A | 同口径日线归档，成交额按成交量（手）× 100 × 成交均价估算 |

板块目录在 `data/catalog.json`，月度记录在 `data/history/YYYYMM.csv`，基准在 `data/benchmark.csv`，目标日与覆盖率在 `data/status.json`。按日期和指数代码去重，优先保留已确认日线。表格标明覆盖率和估算，数据口径面板列出当期未排名板块。

## 更新与发布

[工作流](.github/workflows/pages.yml) 按北京时间周一至周五 16:47、20:27、22:13 分批检查当天行情，次日 07:47 再补查日线归档。GitHub 的实际调度可能延后。接口限流时保留已取得的数据，任务分次补齐。目标日覆盖不足 80% 时默认显示最近达到该覆盖率的交易日，页面显示缺数提示。新记录通过检查后由 Actions 提交并发布。

普通推送使用仓库内现有数据构建。手动运行工作流可选择 `full`（收盘更新）、`archive`（补历史）或 `publish`（只构建发布）。无需私钥或行情服务密钥。若使用自己的仓库，请在 Settings → Pages 选择 GitHub Actions，并允许工作流写入仓库内容。

## 本地运行

推荐 Python 3.12 和 Node.js 22。命令在仓库根目录执行。

```bash
python -m pip install -r requirements.txt
python scripts/build.py
python -m unittest discover -s tests
node --test tests/metrics.test.js
python -m http.server 4173 --bind 127.0.0.1 --directory docs
```

访问 [本地预览](http://127.0.0.1:4173/)，也可以双击生成的 `docs/offline.html`。在线脚本使用 `docs/data/market.json`，不宜通过文件协议直接打开 `docs/index.html`。需要更新行情时先运行 `python scripts/refresh.py`，再重新构建。
