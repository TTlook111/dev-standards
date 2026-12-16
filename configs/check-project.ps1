#requires -Version 7.0
# 一次检查一个独立工程。开发前只读核对，交付前执行工程自己的检查。
param(
    [Parameter(Mandatory)]
    [string] $Project,

    [Parameter(Mandatory)]
    [ValidateSet('Before', 'After')]
    [string] $Phase
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

# 原生命令退出码必须逐个检查，防止后续成功覆盖前面的失败。
function Invoke-ProjectCommand([string] $Program, [string[]] $Arguments) {
    Write-Host "> $Program $Arguments"
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Program 执行失败，退出码 $LASTEXITCODE。"
    }
}

# 只约束模板明确规定的资源位置，保留已有迁移目录和纯 BaseMapper 接口。
function Test-JavaResources {
    $resources = 'src/main/resources'
    if (-not (Test-Path -LiteralPath $resources -PathType Container)) {
        return
    }

    foreach ($file in Get-ChildItem -LiteralPath $resources -File -Filter '*.sql') {
        throw "$($file.Name) 直接放在 resources 根目录。请移入 sql/ 并更新初始化路径。"
    }

    foreach ($file in Get-ChildItem -LiteralPath $resources -File -Recurse -Filter '*Mapper.xml') {
        # XML 必须指向同一工程的同名接口，动态 SQL 由实际数据库测试验证。
        $relative = [IO.Path]::GetRelativePath((Resolve-Path $resources).Path, $file.FullName).Replace('\', '/')
        if ($relative -cnotmatch '^mapper/[^/]+/[^/]+Mapper\.xml$') {
            throw "$relative 应位于 mapper/<模块>/XxxMapper.xml。"
        }
        [xml] $xml = Get-Content -LiteralPath $file.FullName -Raw -Encoding utf8
        $namespace = $xml.DocumentElement.GetAttribute('namespace')
        $source = 'src/main/java/' + $namespace.Replace('.', '/') + '.java'
        if ($namespace.Split('.')[-1] -cne $file.BaseName -or -not (Test-Path -LiteralPath $source -PathType Leaf)) {
            throw "$relative 的 namespace 与同名 Java 接口不匹配，请核对 $source。"
        }
    }
}

Push-Location -LiteralPath $Project
try {
    # 避免在多端仓库根目录误跑其中一端后把其他端记为通过。
    $manifests = @('package.json', 'pom.xml', 'pyproject.toml').Where({
        Test-Path -LiteralPath $_ -PathType Leaf
    })
    if ($manifests.Count -ne 1) {
        throw '请指定一个独立工程目录，其中应有且仅有一个 package.json、pom.xml 或 pyproject.toml。'
    }

    $manifest = $manifests[0]
    Write-Host "[$Phase] $((Get-Location).Path) / $manifest"
    # 前后两次都检查资源，既能提示存量问题，也能拦截本次引入的偏差。
    if ($manifest -eq 'pom.xml') {
        Test-JavaResources
    }
    if ($Phase -eq 'Before') {
        # 只读提示，不安装依赖、不运行构建或写报告。
        switch ($manifest) {
            'package.json' {
                '前端：查同类页面、共享组件、主题和交互测试。列表先列各列最小宽度、弹性列和长文本场景。'
                $package = Get-Content -LiteralPath 'package.json' -Raw -Encoding utf8 | ConvertFrom-Json -AsHashtable
                if (-not $package['scripts'] -or -not $package['scripts']['check']) {
                    throw '缺少 npm run check，请先合并检查脚本或使用项目等效入口。'
                }
                "检查命令：$($package.scripts.check)"
            }
            'pom.xml' {
                'Java：查接口模型及调用方、统一返回、SQL 目录、Mapper、开发配置和本机示例。'
                if (Test-Path -LiteralPath 'src/main/resources') {
                    Get-ChildItem -LiteralPath 'src/main/resources' -Name | Sort-Object
                }
            }
            'pyproject.toml' {
                'Python：查进程入口、配置来源、资源归属、任务回执和失败恢复用例。'
                if (-not (Test-Path -LiteralPath 'uv.lock' -PathType Leaf)) {
                    throw '未找到 uv.lock，请先核实项目的依赖锁和检查入口。'
                }
            }
        }
        '按文档导航选择适用检查与反例。此步未执行测试。'
        return
    }

    $started = [DateTime]::UtcNow
    switch ($manifest) {
        'package.json' {
            $tool = 'Vitest'
            $report = 'coverage/coverage-summary.json'
            Invoke-ProjectCommand 'npm' @('run', 'check')
        }
        'pom.xml' {
            $tool = 'JaCoCo'
            $report = 'target/site/jacoco/jacoco.xml'
            $wrapper = if ($IsWindows) { './mvnw.cmd' } else { './mvnw' }
            $maven = if (Test-Path -LiteralPath $wrapper) { $wrapper } else { 'mvn' }
            Invoke-ProjectCommand $maven @('clean', 'verify')
            # 本机配置和模板都不应进入可打包的类路径。
            if (Get-ChildItem -LiteralPath 'target/classes' -File -Filter 'application-local.*') {
                throw 'target/classes 存在本机配置或示例，请检查 Maven 资源排除规则。'
            }
        }
        'pyproject.toml' {
            $tool = 'Python'
            $report = 'coverage.json'
            Invoke-ProjectCommand 'uv' @('run', '--locked', 'ruff', 'check', 'src', 'tests')
            Invoke-ProjectCommand 'uv' @('run', '--locked', 'ruff', 'format', '--check', 'src', 'tests')
            Invoke-ProjectCommand 'uv' @('run', '--locked', 'coverage', 'run', '-m', 'pytest')
            Invoke-ProjectCommand 'uv' @('run', '--locked', 'coverage', 'json', '-o', $report)
        }
    }

    # 工程检查可能被错误改成空命令，旧报告不能证明这一次测试通过。
    if (-not (Test-Path -LiteralPath $report -PathType Leaf) -or
        (Get-Item -LiteralPath $report).LastWriteTimeUtc -lt $started) {
        throw "本轮未生成 $report，请核对实际测试入口和报告路径。"
    }
    & (Join-Path $PSScriptRoot 'check-coverage.ps1') -Tool $tool -Report $report
    '自动检查通过。按任务核对实际界面、依赖和业务结果，单列未验证项。'
} finally {
    Pop-Location
}
