# AI 三维建模师

输入一张产品照片，按颜色、质感和产品尺寸处理三维模型。输出白模、修整后的 GLB、材质渲染 PNG、Blender 工程和检查报告。单张照片只能估计隐藏面和尺寸，当前按一种主材质处理。开盖静帧仅供识别并成功分件的器物使用。

## 通过 Agent 调用

- 支持 Agent Skills 的客户端可把整个 `liuliang-3d-modeler` 目录放入其技能目录，例如 `~/.agents/skills/` 或 `~/.codex/skills/`，确保技能目录下直接包含 `SKILL.md`。新会话中附上照片并选择 AI 三维建模师。Codex 可发送「请用 $liuliang-3d-modeler 将这张产品图做成三维模型，按原图还原材质，交付 GLB、渲染图和 Blender 工程」。
- 支持本机命令的其他 Agent 可直接调用下面的脚本。Agent 和工作台应运行在同一台电脑上。远程会话中的 127.0.0.1 指向远程主机。脚本以 UTF-8 输出 JSON，标准错误输出执行方式和任务号。读取 state、files 和 message，保留 id 以便查询。退出码 1 表示环境、输入或任务错误，2 表示命令参数错误。
- 刘量 · AI 导演与特效工作台启动后，选择「产品建模与材质渲染」。默认共用工作台的近期任务。独立模式无需启动工作台，使用单独的资产目录。

## 环境

使用 Python 3.10 及以上版本和 Pillow 10 及以上版本。推荐 Python 3.12，在独立虚拟环境运行 `python -m pip install Pillow`。安装 [Blender 4.5 LTS](https://www.blender.org/download/lts/4-5/) 和 [栗子老师的材质 Skill 2.1](https://github.com/Dalizi2026/lizi-pbr-skill)。支持 Blender 默认安装目录及 PATH，或用 LL_BLENDER 指向可执行文件。材质技能放到上述任一技能目录下，或用 LL3D_PBR_DIR 指向含 scripts/pbr_skill.py 的目录。重启使用这些配置的工作台或 Agent。

云端生成白模会向腾讯发送处理后的照片并消耗积分。可使用已登录的 TokenHub CLI 中国站默认配置，或在运行进程的环境中设置 TOKENHUB_API_KEY。仅本机 GLB 渲染无需腾讯密钥。doctor 返回配置来源和缺少的依赖，不校验云端额度。工作台模式读取工作台服务的配置。

## 命令行

在本技能目录运行。下列 python 指安装了 Pillow 的解释器，Windows 也可用 py -3.12。将示例文件和任务号换成实际值。

```sh
python scripts/model.py doctor
python scripts/model.py --backend standalone run "产品.jpg" --mesh "白模.glb" --finish ceramic
python scripts/model.py run "产品.jpg" --cloud flash
python scripts/model.py status 任务编号
python scripts/model.py wait 任务编号
python scripts/model.py reuse 任务编号 --finish matte --resolution 1280
```

新建时选择 --mesh 或 --cloud 两者之一。云端请求经授权后执行，已提交的任务先查询进度。更多材质、尺寸、输出和恢复参数见 [SKILL.md](SKILL.md)。工作台任务默认写入用户 Documents/刘量 Studio/工作台三维产品资产，独立模式写入 Documents/刘量 Studio/三维产品资产。

本目录的自有代码按 MIT 许可发布。第三方材质 Skill 独立分发，使用条件见其 CC BY-NC-SA 4.0 许可，商用需另行确认授权。腾讯服务按账号条款计费。
