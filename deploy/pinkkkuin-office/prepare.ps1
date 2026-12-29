$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$bundle = Join-Path $repo ('.tmp-office-deploy-' + [guid]::NewGuid().ToString('N'))

New-Item -ItemType Directory -Path $bundle | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'package.json') -Destination $bundle
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'tsconfig.json') -Destination $bundle
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'next.config.ts') -Destination $bundle
# Office region: Tokyo (hnd1). Office bundle only; the main site keeps its own settings.
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'vercel.json') -Destination $bundle
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'app') -Destination $bundle -Recurse
foreach ($file in 'office.tsx', 'office.css', 'office-tasks.ts', 'todo-board.tsx', 'work-profile.ts', 'work-tools.tsx', 'skill-chat.tsx', 'chat-input.ts', 'skill-learning.ts', 'office-batch-types.ts', 'office-batches-client.ts', 'strawberry-collect.tsx', 'glasses-publish.tsx', 'office-publish-runner.ts', 'office-chat-bus.ts', 'office-batch-list.tsx', 'matcha-login.tsx', 'matcha-fill.tsx', 'matcha-fill-runner.ts', 'matcha-parsers.ts', 'matcha-files.ts', 'office-environment.ts', 'office-work.ts', 'office-ask.tsx', 'strawberry-runner.ts', 'office-work-frames.tsx', 'matcha-jobs.ts', 'todo-store.ts', 'orders-summary.tsx', 'xlsx-writer.ts', 'variant-setup.tsx', 'office-publish-form.ts', 'office-thumb.tsx', 'office-image-file.ts', 'rename-dialog.tsx', 'office-jobs-client.ts') {
    Copy-Item -LiteralPath (Join-Path $repo "src/app/ai-office/$file") -Destination (Join-Path $bundle 'app')
}
foreach ($file in @(
    'app/ai-office/product-url-data.ts',
    'app/ai-office/office-publish-form.ts',
    'app/ai-office/chat-input.ts',
    'app/ai-office/chiikawa-preorder.ts',
    'app/ai-office/office-batch-types.ts',
    'app/ai-office/office-environment.ts',
    'app/api/ai-office/chat/route.ts',
    'app/api/ai-office/batches/route.ts',
    'app/api/ai-office/orders-summary/route.ts',
    'app/api/ai-office/jobs/route.ts',
    'app/api/ai-office/health/route.ts',
    'app/api/ai-office/chat-history/route.ts',
    'app/api/ai-office/memories/route.ts',
    'app/api/ai-office/series/route.ts',
    'app/api/backend/products/url-import/route.ts',
    'lib/backend-auth.ts', 'lib/backend-security.ts', 'lib/preorder-deadline.ts', 'lib/supabase/service.ts',
    'lib/backend/cloudinary-upload.ts', 'lib/backend/import-public-file.ts', 'lib/backend/product-series-sync.ts',
    'lib/backend/product-sync.ts', 'lib/backend/product-url-extract.ts', 'lib/backend/office-source-extract.ts',
    'lib/backend/category-sync.ts',
    'lib/office/guard.ts', 'lib/office/environment.ts', 'lib/office/ai.ts', 'lib/office/to-traditional.ts', 'lib/office/batches.ts', 'lib/office/notify.ts', 'lib/office/chat-tools.ts', 'lib/office/preorder-summary.ts', 'lib/office/urls.ts', 'lib/office/rename-products.ts', 'lib/office/chat-guard.ts', 'lib/office/jobs.ts', 'lib/office/chat-store.ts', 'lib/office/memory-store.ts', 'lib/office/series-create.ts',
    'lib/push/config.ts', 'lib/push/send.ts', 'lib/push/subscriptions.ts'
)) {
    $destination = Join-Path $bundle $file
    New-Item -ItemType Directory -Path (Split-Path -Parent $destination) -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $repo "src/$file") -Destination $destination
}
# 辦公室專用檔案：蓋掉 src 裡購物網站用的空殼（列表頁無頭瀏覽器渲染）
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'lib/office/render-list.ts') -Destination (Join-Path $bundle 'lib/office/render-list.ts') -Force
$assets = Join-Path $bundle 'public/ai-office'
New-Item -ItemType Directory -Path $assets -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $repo 'public/ai-office/office-seated-preview.png') -Destination $assets
Copy-Item -LiteralPath (Join-Path $repo 'public/ai-office/penguin-sprites.png') -Destination $assets
Copy-Item -LiteralPath (Join-Path $repo 'public/ai-office/penguin-base.svg') -Destination $assets
Write-Output $bundle
