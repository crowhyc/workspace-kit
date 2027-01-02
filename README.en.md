# Workspace Kit · Personal AI Workspace

**Switch AI, don't start over.**

Keep your rules, materials, and progress in one local folder. Change the conversation or change the AI — whoever opens the folder can see what was decided last time and what is still open.

Use an AI with permission to read your folder. For chat-only tools, share only approved, redacted excerpts. The toolkit runs offline and uploads nothing. Preview changes before confirming a write.

![Switch AI, don't start over](assets/poster.png)

[Download the offline wizard](https://github.com/crowhyc/workspace-kit/releases/download/v0.4.0/index.html) · **[Download the toolkit ZIP](https://github.com/crowhyc/workspace-kit/releases/download/v0.4.0/workspace-kit-v0.4.0.zip)**

## Create your workspace

1. **Open the tool.** If you downloaded the full ZIP, unzip it first. Double-click `index.html`. The offline wizard needs no install, calls no model, and uploads nothing. The wizard and terminal prompts are in Chinese.
2. **Pick a purpose.** When in doubt, keep the general workspace.
3. **Review the preview.** Confirm the task, criteria, and writing style, then download your workspace ZIP.
4. **Open your workspace.** Unzip it somewhere empty, outside the toolkit folder. Start from `my-workspace/第一次使用.md` (getting-started guide). From then on, open this folder to work.

With Node.js 18 or newer, run `node cli.js init ../my-workspace`. Enter a task or press Enter for the default. Review the location and settings. Type `y` to create the folder or press Enter to cancel.

Run `node cli.js doctor ../my-workspace` for a read-only check. To review changes and register files, run `node cli.js govern ../my-workspace` directly. For multiple new originals, enter numbers like `1,3`, type `全部` for all listed originals, or press Enter to skip. Review and confirm to back up, write and recheck. Rule changes and edits require separate selection.

## What you get

- A work brief for the AI and a draft outline to fill in.
- Seven category indexes: originals, knowledge, communications, drafts, finals, progress, tools.
- A progress record (`memory/snapshot.md`) for the next conversation to pick up.
- A baseline for change governance: `doctor` checks differences read-only; `govern` previews, you confirm, then it writes — with backup.

First creation generates 24 files with none of your business data prefilled.

## New in v0.4.0

The offline wizard can download a prepared fictional handoff sample. CLI equivalent: `node cli.js demo ../handoff-demo --handoff --preview`; after approval, replace `--preview` with `--yes`. Ask a fresh file-reading agent about the original decision, handling of unconfirmed items, and the latest next step. The Chinese README includes the answer card and a counterexample.

New workspaces ask the agent to propose a progress update only when decisions or next steps change. Saving still requires confirmation. The read-only doctor and wizard compare evidence hashes recorded in the snapshot against current files, separately from governance registration. Missing or changed evidence requires human/AI review; matching hashes do not prove business correctness. Existing workspace templates remain intact. Use `node cli.js prompt <workspace>` for the updated closing guidance.

## The 10-minute test

1. Put a short record you are allowed to use into `content/assets/`.
2. Ask a file-reading AI to open the workspace from `AGENTS.md`, separate what is decided / undecided / next step with sources, and show you the progress text before writing.
3. Add a decision missing from the original, such as “draft acceptance criteria first and leave scheduling for later.” Review the progress entry and confirm before saving it to `memory/snapshot.md`.
4. Open a blank conversation (or a different AI), point it at the same folder, and ask: what was decided, what is still open, who does what next? Ask about the later decision too. It should cite the original and the progress file separately.

## FAQ

**How is this different from OpenClaw or Hermes?** They are AI assistants that do the work. Workspace Kit is not an assistant: it runs no model and executes nothing. It is your desk and filing cabinet — rules, materials, and progress in your own local directory. They solve who does the work; this solves where the work lives, under what rules, and how the next AI takes over. They can be used together.

**How is this different from a folder with an AGENTS.md?** That is the starting point. This adds categorized archiving, a progress handover format, and change governance (diff check, preview, confirm-before-write, backup), plus a wizard that builds it in one go.

**Are my files uploaded?** No. The wizard and CLI run locally, call no model, and upload nothing. What you later hand to which AI is your decision.

**Can a chat-only AI take over?** AIs that can read local files can open the workspace directly. Chat-only products need you to paste the necessary redacted excerpts — that is manual handover, and the Chinese README walks through it.

## Privacy and scope

Share the repo link or the wizard; keep your personal workspace, originals, and backups on your machine. Designed for a single user with a trusted directory. Whether an AI auto-reads the entry file depends on the AI you use.

## License

MIT.
