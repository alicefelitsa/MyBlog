# 项目交付流程

用户已授权 Codex 每次完成本项目的代码修改并通过测试后，自动提交并推送到 GitHub，无需再次确认。除非用户当次另有要求，按以下流程执行。

1. 开始前检查 Git 状态。只暂存本次任务的改动，保留用户其他未提交或已暂存的内容。仓库公开，勿提交本地配置、凭据、数据库、日志或构建产物。
2. 检查待提交的差异并运行 `git diff --cached --check`。在 Windows 上，使用独立的临时目录验证待提交的版本，避免覆盖正在运行的程序。在该目录执行以下 PowerShell 命令。

   ```powershell
   ./build.ps1
   if ($LASTEXITCODE -ne 0) { throw "构建失败" }
   $env:GOOS = "windows"
   $env:BLOG_BROWSER_TEST = "1"
   $env:GIN_MODE = "release"
   go test -count=1 ./...
   if ($LASTEXITCODE -ne 0) { throw "测试失败" }
   ```

3. 构建及测试通过后，用简明中文说明本次改动并提交。将当前分支推送到 `origin` 的同名分支，默认是 `main`。确认目标仓库为 `alicefelitsa/MyBlog`，推送后核对远端分支与本地提交编号。
4. 测试失败时先修复并重新验证。若验证未通过，不提交或推送。遇到远端冲突或授权问题时保留工作成果，不强制推送。向用户说明测试结果、提交编号和推送状态。
