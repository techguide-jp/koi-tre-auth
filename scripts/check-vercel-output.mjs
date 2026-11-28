import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const functionRoot = path.resolve('.vercel/output/functions/![-]/catchall.func')
const config = JSON.parse(readFileSync(path.join(functionRoot, '.vc-config.json'), 'utf8'))
const handlerPath = path.join(functionRoot, config.handler)
const { default: handler } = await import(pathToFileURL(handlerPath).href)

// 配布される関数を呼び出し、存在しないURLが500になる回帰を検出する。
const response = await handler.fetch(new Request('https://example.invalid/__vercel_404_check__'))
if (response.status !== 404 || !response.headers.get('content-type')?.includes('text/html')) {
  throw new Error(`Vercelのcatchallが404画面を返しませんでした。HTTP ${response.status}`)
}

console.log('Vercelの404画面のビルドを確認しました。')
