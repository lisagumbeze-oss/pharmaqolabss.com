---
trigger: always_on
description: Always commit and push code changes to git after completing edits in this repository.
---

# Always Commit and Push Changes

- After completing any code or file modifications in this repository, always stage the changes, create a clear commit message, and push to `origin` (`git push`) before finishing your response.
- Never stage or commit `.env`, `.env.local`, or secret credentials; always verify staged files before committing.
- Only skip committing/pushing if no tracked/repo files were changed or if the user explicitly asks not to commit or push.
