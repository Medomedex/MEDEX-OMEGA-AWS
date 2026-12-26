# Public GitHub Publication Commands

These commands prepare the repository locally. They do not push or create a release.

Owner approval is recorded for the MIT license and for local publication preparation. Owner approval for the actual push is still required.

## Review

```powershell
cd D:\MEDEX_OMEGA_AWS_PUBLIC
git status
git diff --cached --stat
git diff --cached
```

## Commit after final approval

```powershell
git commit -m "Publish MEDEX OMEGA competition source"
git branch -M main
git push -u origin main
```

## Optional release after push approval

```powershell
gh release create v1.0.0 --title "MEDEX OMEGA v1.0.0" --notes "AWS Amplify and Amazon Bedrock engineering workspace"
```

Do not publish secrets, account IDs, private keys or Android signing files. The public repository should stay source-only unless the published workspace deliberately includes a built artifact.
