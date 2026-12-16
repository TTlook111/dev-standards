# 每次检查一个工程的本轮原始报告，供提交检查和持续集成调用。
param(
    [Parameter(Mandatory)]
    [ValidateSet('Vitest', 'JaCoCo', 'Python')]
    [string] $Tool,

    [Parameter(Mandatory)]
    [string] $Report
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$content = Get-Content -LiteralPath $Report -Raw -Encoding utf8

# 只取生产代码的行计数，不把分支数混入分母。
switch ($Tool) {
    'Vitest' {
        $lines = ($content | ConvertFrom-Json -AsHashtable).total.lines
        $covered = $lines.covered
        $total = $lines.total
    }
    'JaCoCo' {
        # 读取模块汇总，避免重复累计包、类和方法。
        [xml] $document = $content
        $lines = $document.SelectSingleNode('/report/counter[@type="LINE"]')
        if ($null -eq $lines -or $lines.GetAttribute('missed') -notmatch '^[0-9]+$') {
            throw 'JaCoCo 缺少有效的未覆盖行数。'
        }
        $covered = $lines.covered
        $total = [long] $covered + [long] $lines.missed
    }
    'Python' {
        $lines = ($content | ConvertFrom-Json -AsHashtable).totals
        $covered = $lines.covered_lines
        $total = $lines.num_statements
    }
}

# 拒绝缺失或无效的报告，直接比较整数，避免显示精度改变验收结论。
if ("$covered" -notmatch '^[0-9]+$' -or "$total" -notmatch '^[1-9][0-9]*$' -or [long] $covered -gt [long] $total) {
    throw "$Tool 行覆盖率报告缺少有效计数，请检查生产源码范围和测试命令。"
}

Write-Output ('{0} 行覆盖率 {1}/{2}（{3:0.00####%}），报告 {4}' -f $Tool, $covered, $total, ([long] $covered / [long] $total), $Report)
if ([long] $covered * 10 -lt [long] $total * 9) {
    throw "$Tool 行覆盖率低于 90%。"
}
