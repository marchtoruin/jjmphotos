// Pre-commit check: stops a commit if a staged photo still has a camera serial number.
import { execFileSync } from 'node:child_process'
import { isImageFile, scrubSerials } from './photo-privacy.mjs'

const git = (...args) => execFileSync('git', args, { maxBuffer: 256 * 1024 * 1024 })
const staged = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z').toString().split('\0')
const blocked = staged.filter((file) => {
  if (!file || !isImageFile(file)) return false
  try {
    return scrubSerials(git('show', `:${file}`)).changed
  } catch {
    return true
  }
})

if (blocked.length > 0) {
  console.error('Commit stopped. These photos may contain a camera serial number:')
  for (const file of blocked) console.error(`  ${file}`)
  console.error('Run "npm run photos:build" to clean them, add them again, then commit.')
  process.exit(1)
}
