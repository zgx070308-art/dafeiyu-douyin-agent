# 大肥鱼 Douyin Agent — Windows x64 一键构建脚本
$ErrorActionPreference = "Stop"

Write-Host "=== 大肥鱼 Douyin Agent Windows x64 打包 ===" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error "未检测到 Node.js，请先安装 Node.js 20 LTS: https://nodejs.org/"
    exit 1
}

Write-Host "Node 版本: $(node -v)"
Write-Host "npm 版本:  $(npm -v)"

Write-Host "`n[1/4] 安装依赖..." -ForegroundColor Yellow
npm install

Write-Host "`n[2/4] 编译所有模块与桌面端..." -ForegroundColor Yellow
npm run build

Write-Host "`n[3/4] 运行单元测试..." -ForegroundColor Yellow
npm test

Write-Host "`n[4/4] 构建 Windows x64 NSIS 安装包与便携版..." -ForegroundColor Yellow
npm run dist:win

Write-Host "`n打包完成！输出文件位于 release\ 目录。" -ForegroundColor Green
