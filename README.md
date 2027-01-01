# Workspace Kit

从一件要交付的工作开始，给自己的 AI 建立一个可以反复使用的工作空间。提供中文离线向导和命令行接口，无需第三方运行库、云账号或模型密钥。

## 第一次使用

下载仓库的 ZIP 并解压，双击 **index.html**。也可以只把这个文件发给同事，在现代桌面浏览器中本地打开。GitHub 的源码预览不运行页面脚本。

1. 在项目周报、会议跟进、需求评审和自定义任务中选一个。
2. 把任务改成自己的话，例如“给项目组整理今天的会议决定，标明谁在周五前完成哪件事”。
3. 确认用哪些材料判断。写法和角色可以直接沿用建议，也可以展开调整。
4. 查看提示词和文件清单，下载生成的 ZIP。解压到新的位置。首次使用先打开 **第一次使用.md**。
5. 将获授权的原件放入 **content/assets/**。请能读本地文件的 AI 从本目录的 **AGENTS.md** 开始，提供原件路径和提示词。普通聊天需要你另行提供脱敏材料。

生成器在本机准备设置、工作底稿和提示词，不调用模型。是否自动读取入口取决于使用的 AI 工具。请自己核实重要结论。

**一个练习**　选择“会议跟进”，打开首次使用页的演练材料。应能分清“内部试用已决定”和“对外开放仍待表决”。保存草稿后更新进度，再新开一个对话，检查它能否找到待办和依据。

## 用命令行

在源码根目录使用 Node.js 18 或更高版本。直接执行，不需要 npm install。

~~~sh
node cli.js
~~~

无参数默认在当前路径下的 my-workspace 子目录创建。前面三个问题分别是场景、任务、判断依据。预览后输入 y 才会写入。建议把工作目录放在源码目录之外。

~~~sh
node cli.js init ../my-workspace --scene product --preview
node cli.js init ../my-workspace --scene product
node cli.js doctor ../my-workspace
node cli.js prompt ../my-workspace
node cli.js govern ../my-workspace
~~~

- `init` 只允许空目录或上级已经存在的新目录。`--scene` 支持 weekly、meeting、product 和 custom。可以覆盖 `--role`、`--task`、`--source`、`--style`。自动化使用 `--yes` 明确同意创建。自定义任务必须给出任务内容。
- `demo` 创建含虚构会议纪要的独立空间。可以用来练习登记新文件。
- `doctor` 只读检查，追加 `--json` 获取结构化结果。需要依据 mode 和各类清单判断是否有差异，退出码为 0 仅表示完成检查。
- `prompt` 根据已保存的约定生成可复制的起始提示词。
- `govern` 逐项核实恢复、登记、认可变化或保留原状。偏好要长期执行时，才修改设置。确认前可取消。

如希望在任意目录使用 `workspace-kit` 命令，在源码目录运行 `npm link` 即可。也可通过 `npm install -g ./workspace-kit-0.1.0.tgz` 安装已打包的 CLI。发布到 GitHub 时不需要发布到 npm。

## 带练示例

~~~sh
node cli.js demo ../workspace-demo --yes
node cli.js doctor ../workspace-demo --json
node cli.js govern ../workspace-demo --include content/assets/练习纪要.md
~~~

最后一条只生成预览。检查后可在同一命令末尾追加 `--apply 本次预览码`，把最后一个参数替换为工具打印的值。也可以直接运行 `node cli.js govern ../workspace-demo`，按提示选择。再次执行 doctor，确认资料索引里有纪要、未登记项从 1 变为 0。预览后文件或选择变化，需要重新检查。

| 决定 | 参数 | 影响 |
|---|---|---|
| 恢复标准 | --restore 路径 | 按当前版本完整重建选定的标准文件或索引。先看差异 |
| 纳入新增 | --include 路径 | 记入认可清单。属于分类目录时，同步更新索引 |
| 认可变化 | --accept 路径 | 只接受已登记文件的新摘要，无需改动原件 |
| 更新长期约定 | --style、--role、--task、--source | 调整个人设置及其关联的首次使用说明 |
| 暂时保留 | 不选 | 文件不移动，不删除，后续检查仍会提示 |

## 空间里有什么

| 位置 | 用途 |
|---|---|
| AGENTS.md、README.md、CONTEXT.md | 工作入口、目录导航和维护交接 |
| core/ | 工作规范、个人设置、记忆与治理规则、内容约定和基线 |
| skills/ | 场景映射、注册表和 work、workspace-create、workspace-govern 三份操作说明 |
| content/assets/、content/knowledge/、communications/ | 资料原件、确认知识和沟通线索 |
| content/deliverables/draft/、content/deliverables/final/ | 草稿和定稿 |
| memory/、content/tools/ | 接续进度和工具 |
| workspace-backups/ | 首次治理写入时生成，按批次保存被覆盖文件和 changes.json |

首次生成 24 个文件，包括 7 份分类索引。演练命令另放入一份尚未登记的虚构纪要。两种入口使用同一套模板与基线格式。工具和工作空间应分别保存。

## 使用边界

- 本地独立空间适合单人、可信、无并发写入的目录。请先保留重要数据备份。摘要不能恢复丢失的原件，也不能证明某项业务结论正确。
- 浏览器端只读检查用户选中的文件，浏览器可能不提供某些隐藏文件、空目录或链接。实际写回请用 CLI。若浏览器不支持文件夹选择或本地摘要计算，请切换到现代桌面浏览器或 CLI。
- CLI 不跟随符号链接。默认跳过常见系统元数据、工具自己的备份目录。遇到其他隐藏项、特殊路径、单文件超过 32 MiB 或纳入检查的文件总量超过 256 MiB 时报告跳过并暂停治理。大型目录应缩小范围。
- 未识别的目录和旧课堂包仅供盘点，不直接接管。保留原有工具与历史。在新目录建立空间后，按授权范围单独复制业务文件，再登记。
- 如需撤回，先保留现场副本，对照同批次的 changes.json 与旧文件，核实新增项，在副本中还原对应文件和基线后复查。没有自动撤回命令。
- 请勿向公开仓库提交生成的个人工作空间、工作资料、真实回执、历史备份或账号凭证。网页不发出请求，后续把内容交给 AI 时请遵守所在组织的资料使用要求。

## 开发与分享

~~~sh
node scripts/build.js
node --test test/workspace.test.js
node scripts/publish.js
~~~

`lib/core.js` 是共用规则。`lib/disk.js` 负责本地写入与复查。网页生成器使用 `lib/archive.js` 和 `web/` 生成独立的 index.html。修改模板后请重新构建并提交生成结果。测试只用 Node.js 内置模块。

无参数的发布脚本仅在临时目录预检固定的 14 个源码文件，使用 Git 创建独立提交，结束后清理临时目录。发布者需要在本机安装 Git 和 GitHub CLI。先用 `gh auth status` 确认登录的是目标个人账号，审阅公开文件清单，再执行下列命令。

~~~sh
node scripts/publish.js --public
~~~

此命令会尝试在当前 GitHub 个人账号下新建公开仓库 workspace-kit，推送主分支并核对远端提交。已存在同名仓库会停止，不自动覆盖或切换到其他仓库。若网络中断，请先核实仓库状态再决定如何处理。
