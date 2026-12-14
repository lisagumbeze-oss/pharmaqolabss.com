---
trigger: always_on
description: Always commit code changes to git and provide the push command to the user after completing edits in this repository.
---

# Always Commit and Provide Push Command

- After completing any code or file modifications in this repository, always stage the changes and create a clear commit message (`git commit`) before finishing your response.
- Do not run `git push` automatically; instead, always include the exact `git push` command (e.g. `git push origin <branch>`) in your final response so the user can push when ready.
- Never stage or commit `.env`, `.env.local`, or secret credentials; always verify staged files before committing.
- Only skip committing if no tracked/repo files were changed or if the user explicitly asks not to commit.
