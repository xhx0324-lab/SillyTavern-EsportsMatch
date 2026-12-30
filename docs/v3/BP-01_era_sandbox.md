# BP-01 · 年代动态沙盒底座与双世界线休赛期

## 1. 输入
- 只读抽取源：`Z:/英雄联盟卡/英雄联盟电竞之路V2.5.json` 中的 S1–S16 赛季总览、版本机制、大事记、舆论世界书条目。
- 复用数据：`data/seasons.json`、`data/season_meta.json`、`data/esports_db.json`（含 1,299 人、948 名带分赛季战力的职业选手、100 位管理层、108 家俱乐部）。

## 2. 输出与允许修改范围
- 新增数据文件：
  - `data/era_milestones.json`（S1–S16 每年环境规则、年度大事记要点、版本主题与舆论梗摘要）
  - `data/rookie_classes.json`（按真实出道年份 S1–S16 分组的 948 名历史新秀池，含位置、出道 OVR、巅峰潜力、国籍、特性摘要）
- 新增引擎文件：
  - `engine/era_sandbox.js`：
    1. `createEraWorld({ startSeason, mode, worldlineMode, userClubTag, userName, seed })`：按起始年份一键快照全球主要赛区（LPL / LCK / LEC / LCS / PCS）全部战队大名单（首发 5 人 + 替补 + 主教练 + 当年在任管理层）与起始大事记，预留 `clubFinance` / `playerContracts` / `customClubs` 字段供 V3.1 无缝衔接。
    2. `buildSplitSchedule(world)` & `advanceLeagueToNextUserMatch(world)`：生成常规赛/季后赛/MSI/世界赛赛程节点；玩家每场之间，后台自动模拟全球其他 30+ 支 AI 队伍比赛并实时更新各赛区积分榜与战绩。
    3. `runOffseasonEvolution(world, { coachWishlist })`：跨年演进引擎——
       - 选手随年龄与当年表现动态涨跌 OVR，老将概率退役（退役明星可自然转教练/主播池）；
       - 解锁下一年时代环境规则与真实历史新秀池（外加少量随机高潜力青训路人王）；
       - **自由沙盒线（`free`）**：AI 俱乐部按财力、战绩缺口与在任管理层性格（如郭皓抢顶流、爱笑捡漏性价比、蓝莲花砸大牌）进行跨赛区与赛区内自由转会洗牌；
       - **历史锚定线（`anchored`）**：除玩家队及被玩家引援/挖角直接影响的空缺外，AI 队伍优先向新一年史实名单靠拢补位；
       - 生成结构化《休赛期转会大新闻》与本档专属《编年史》记录。
    4. `serializeEraWorld` / `deserializeEraWorld` & 按 `chatId` 隔离的本地存档存取器（支持 JSON 导入导出备份）。
- 新增测试：`tests/era_coach.test.mjs`（P1 区块）。

## 3. 禁止事项
- 严禁改动 `英雄联盟电竞之路V2.5.json` / `.png`；
- 严禁修改现有 22 项测试断言，确保原选手模式 100% 零退化；
- 严禁执行 Git 推送。

## 4. 退出条件与失败回退
- 退出条件：
  1. `data/era_milestones.json` 覆盖 S1–S16 全部 16 个赛季；`data/rookie_classes.json` 覆盖 S1–S16 全部历史新秀且无空缺；
  2. `tests/era_coach.test.mjs` 验通：任意年代（S3/S8/S12/S15）一键载入准确名单与管理层；后台积分榜推演 0 报错；自由沙盒线与历史锚定线休赛期差异可测；跨年新秀入池/老化退役/存档序列化往返一致；
  3. 原有 `tests/engine.test.mjs` 22/22 全绿。
- 失败回退：若抽取脚本解析某赛季条目异常，开一层临时排错检查源条目格式，不绕过缺失赛季。
- 下一道门：更新 `docs/v3/NEXT.md` 后进入 `BP-02`。
