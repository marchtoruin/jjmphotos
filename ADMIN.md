# Admin page

The admin page edits map pins, galleries and site text. This repository is public, so never put a password, secret or token in this file or anywhere else in the project.

## Two ways to use it

- **On this computer:** double-click `Open JJM Photos Admin.cmd`. There is no password. Saving changes the files in this folder and does not publish them.
- **Online:** go to `jjmphotos.com/admin` and enter the admin password. There is no username. Saving commits to `main` on GitHub, and Netlify then rebuilds the site.

The online version works only after the admin page is merged into `main` and deployed.

## Netlify settings

Set up on December 23, 2026, in Netlify under **Project configuration → Environment variables**. Each one should be marked **Contains secret values** and filled in for **Production** only, so test versions of the site cannot log in or publish.

| Name | What it is | Where the value is kept |
|---|---|---|
| `ADMIN_PASSWORD` | The password typed at `/admin`. It is not the Netlify password. | Password manager |
| `SESSION_SECRET` | A random value that signs the login cookie. Nobody types it. | Netlify only |
| `GITHUB_TOKEN` | Lets the site save changes to this repository. | Password manager |

After changing any of them, go to **Deploys → Trigger deploy**.

### Forgotten password

Set a new `ADMIN_PASSWORD` in Netlify, then redeploy.

### New session secret

Run this in PowerShell from any folder. It shows nothing and puts a new value on the clipboard. Paste it straight into Netlify, then redeploy. Changing it signs everyone out.

```powershell
$b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b) | Set-Clipboard
```

### GitHub token: expires March 23, 2027

When it expires, the site stays up but online saving stops.

1. On GitHub, go to **Settings → Developer settings → Personal access tokens → Fine-grained tokens** and open **JJM Photos admin**.
2. Click **Regenerate token** and choose a new expiration date. It needs access only to `jjmphotos`, with **Contents: Read and write**. GitHub adds **Metadata: Read-only** itself.
3. Copy it right away, because GitHub shows it once. Save it in the password manager.
4. Replace the Production value of `GITHUB_TOKEN` in Netlify, then redeploy.
5. Save one small change at `/admin` to check it.
6. Update the expiration date in this file.

## If something goes wrong

- **Too many attempts:** five login attempts are allowed every three minutes. Wait, then try again.
- **"... is not configured":** the setting named in the message is missing in Netlify, or the site has not been redeployed since it was added.
- **"GitHub ref lookup failed":** check the token's expiration date, repository and permission.
- **A large photo will not upload:** Netlify limits uploads to roughly a 4.5 MB photo. Add it on this computer instead.
