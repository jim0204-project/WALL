# Set up your own copy of W.A.L.L.

[繁體中文](自己架設.md) | English

You will get your own web address. Plans and sync codes live only on your devices and in your own Cloudflare account. The author cannot see them.

Everything here is free. You need two free accounts, [Cloudflare](https://dash.cloudflare.com/sign-up) and [GitHub](https://github.com/signup). Setup is done once and is easier on a computer.

## 1. Cloudflare

1. Sign up and open the link in the verification email.
2. Open **Workers & Pages** in the menu. The first time, you are asked for a name, which becomes part of your address.
3. [Create a token with this link](https://dash.cloudflare.com/?to=/:account/api-tokens&permissionGroupKeys=%5B%7B%22key%22%3A%22workers_scripts%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22d1%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22account_settings%22%2C%22type%22%3A%22read%22%7D%5D&name=WALL). The permissions are already filled in: Workers Scripts edit, D1 edit and Account Settings read. Copy the token. It is the key to your site, so don't share it with anyone.

## 2. GitHub

1. Sign in, open the [W.A.L.L. repository](https://github.com/jim0204-project/WALL), then choose **Fork** and **Create fork**.
2. In your fork, open **Settings → Secrets and variables → Actions → New repository secret**. Enter `CLOUDFLARE_API_TOKEN` as the name, paste the token as the secret, and save it.
3. Open the **Actions** tab and enable workflows. Choose **Deploy** on the left, and press **Enable workflow** if it is shown.
4. Press **Run workflow**. A green check mark appears after a few minutes.

## 3. Start using it

In Cloudflare, open **Workers & Pages** and then **wall** to find your address. Open it on your phone and add it to the home screen.

## Updates

When a new version is published, the app shows what changed. Choose **Update** or **Later**.

- After you choose to update, your own GitHub Actions installs it, usually within 15 to 60 minutes. The app tells you when it is ready.
- To update right away, open **Deploy** in your fork's Actions tab and press **Run workflow**.
- If you never choose to update, your site stays on its current version.
- If an update doesn't arrive, look at the latest **Deploy** run. GitHub can pause schedules in quiet repositories; **Enable workflow** turns them back on.

To withdraw access, delete the token in Cloudflare.
