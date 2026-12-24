# 品牌雷达：交给 Codex / Kimi / WorkBuddy 的安装说明

这是通用本地安装包，不是各Agent的专有插件。请解压后让具备本机文件与终端权限的Agent读取本文件并执行安装。

1. 检查Python >= 3.10。缺失时说明安装范围并由用户授权安装，不静默安装系统软件。
2. 在解压目录执行 `python3 install.py --target ~/BrandRadar`；Windows使用 `py -3 install.py --target "%USERPROFILE%\BrandRadar"`。升级时使用原安装目录，安装器保留data/exports，不复制发布者数据与凭据。
3. 检查 `codex` 与 `kimi`。有Codex优先；缺少Codex时使用Kimi。两者都没有则提示安装其中一个。登录由用户在官方CLI完成，不索取或复制token，不改用API。Codex调用失败不自动将数据转发另一提供方；自动后备仅在Codex不可用时触发。
4. macOS通过系统Terminal打开目标目录的“启动品牌雷达.command”；Windows双击“启动工作台.bat”；Linux执行 `python3 service_launcher.py`。不要在Agent临时命令会话里长期运行服务。启动器确认成功后可关闭启动窗口；服务脱离终端运行，关闭Agent或启动窗口不影响服务。此包不是开机自启的系统服务。
5. 验证 `http://127.0.0.1:8794/api/state` 与 `/research` 正常。新装无采集数据是正常状态，不写入演示数据或伪分析。
6. 在Chrome加载extension目录的共用执行器。浏览器权限/登录/配对由用户确认；不要删除原共用扩展。已有获客雷达的配对与数据需保留。
7. 用户使用“作品”采集数据，在“品牌研究”保存品牌并选择范围。原有工作台、作品、草稿、作者库、评论库保留。

Kimi官方参数与安装资料：https://www.kimi.com/code/docs/en/kimi-code-cli/reference/kimi-command
Kimi无工具自定义Agent：https://moonshotai.github.io/kimi-cli/en/customization/agents.html

验证记录（2026-11-18）：已发现本机 ~/.kimi-code/bin/kimi，版本2.5.3；完成真实非交互分析、JSON Schema及原评论引文校验。适配Markdown Agent定义（tools/subagents均为空），兼容文本输出的项目符号前缀。安装器会检测PATH及上述默认路径；无需修改用户全局PATH。目标机仍需其自己的CLI登录授权。WorkBuddy可按本文件执行安装，但未在独立WorkBuddy目标机做端到端验收。

0.4.4：新增service_launcher.py，启动服务后脱离终端会话；日志保存在data/logs/server.log，启动失败会显示该路径。电脑关机/重启或退出系统登录后需重新启动，并非开机自启服务。

0.4.5 macOS：使用“启动品牌雷达.command”，带独立守护与服务退出自动重启。退出码、信号、重启时间写入data/logs/service-events.jsonl，异常堆栈写入server.log。已实测终止服务后2秒自动恢复。并非开机自启；关机、退出登录或守护进程自身被终止后需重新启动。Windows仍为独立启动，不声称具备同等自动重启验收。
