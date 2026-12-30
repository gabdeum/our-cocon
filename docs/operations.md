# Running Our Cocon

How the server is set up, how changes reach it, and what to do when something needs attention. Each section is a short checklist; the commands are copied as is.

**Where things run.** One rented Hetzner server, `cocon-1`, runs two complete copies of Our Cocon: **staging** (a test copy, every change lands there first) and **prod** (the real app). Each copy has its own Supabase (database, sign-in, photo storage) and its own web app, MCP server and notifier (it sends phone notifications, spec 046), each in a **container** (a sealed box with everything one program needs, run by Docker). **Caddy**, the front door, receives every request from Cloudflare and passes it to the right container.

**Who does what.** GitHub (**CI**, its robots) tests, builds and deploys. You run the one-time setup and approve releases. Claude Code writes the scripts but never has access to the server.

## Words used here

| Word | Meaning |
| --- | --- |
| SSH | A secure way to type commands on the server from your Mac, using a key pair: the private half stays on your Mac, the public half is on the server. |
| `sudo` | Runs one command as the server's administrator (root). Asks for your server password. |
| Secret | A password or key. Never in the code or a chat; on the server it is **sealed**: encrypted with a key only the server has (`systemd-creds`), and decrypted into memory only while a command needs it. |
| age | A small encryption tool. Backups are locked with your **age public key** and can only be opened with the matching **age private key**, kept in your password manager. |
| R2 | Cloudflare's file storage, where backups go. |
| Migration | A file in `supabase/migrations` that changes the database's structure. Each runs once, in order; if one fails, none of that deploy's migrations are kept. |
| Timer | A scheduled job on the server (like a cron job): nightly backups, the 5-minute health check. |

## 1. First-time setup

### Before you start (about 30 minutes, once)

Save each result in your password manager. Nothing here goes into a chat.

1. **Backup key.** On your Mac: `brew install age`, then `age-keygen`. It prints a private key (`AGE-SECRET-KEY-…`) and its public key (`age1…`). Save both in your password manager, then clear the terminal (`clear`). The private key is the only way to open a backup.
2. **Photo backup passphrase.** Generate a long random password in your password manager, named "Our Cocon photo backup passphrase". Photos are encrypted with it.
3. **PostHog.** Create two projects, "Our Cocon staging" and "Our Cocon prod", in the EU region. Copy each project's API key (`phc_…`).
4. **SSH.** Check your Mac can log in as root: `ssh root@<server-ip> true` prints nothing when it works. If the login message says "System restart required", restart once first: `ssh root@<server-ip> reboot`, wait a minute. The setup asks for your SSH key's passphrase once, then remembers it in the Keychain.
5. **Google sign-in** (spec 003, about 15 minutes). Google Cloud Console (console.cloud.google.com) is Google's admin site, where you register Our Cocon so people can tap "Continue with Google". You register one **OAuth client**: an ID and a secret that prove the sign-in request comes from Our Cocon.
   - Create a project "Our Cocon". In APIs & Services → OAuth consent screen: type External, app name "Our Cocon", your email as support and developer contact, scopes `email`, `profile` and `openid` only. Then Publish the app (no Google review is needed for these scopes).
   - APIs & Services → Credentials → Create credentials → OAuth client ID → Web application, named "Our Cocon". Authorized JavaScript origins: `https://app.ourcocon.com`, `https://app-staging.ourcocon.com`, `http://localhost:8081`. Authorized redirect URIs: `https://api.ourcocon.com/auth/v1/callback`, `https://api-staging.ourcocon.com/auth/v1/callback`, `http://127.0.0.1:54321/auth/v1/callback`.
   - Save the client ID and secret in your password manager. The setup asks for them for each environment (paste the same pair, or `-` to skip Google there). For your Mac, paste them into `.env.local` as `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`, then `pnpm exec supabase stop` and `pnpm dev`.
   - **For the iPhone app** (spec 045): Credentials → Create credentials → OAuth client ID → **iOS**, named "Our Cocon iPhone", bundle ID `com.ourcocon.app`. It gives a client ID and an **iOS URL scheme** (the client ID backwards, `com.googleusercontent.apps.…`), no secret. Both are already in the app (`apps/app/app.json`, `apps/app/eas.json`: they aren't secrets); the setup asks for the client ID once per environment, so Supabase accepts the iPhone's sign-ins.
6. **Sign in with Apple** (spec 045, about 10 minutes). The App Store asks for it next to Google. Apple Developer (developer.apple.com) → Certificates, Identifiers & Profiles:
   - **Keys** → "+" → name "Our Cocon Sign in with Apple", tick **Sign in with Apple** → Configure → primary App ID `com.ourcocon.app` → Save → Continue → Register → **Download** the `.p8` file (Apple lets you download it only once) and note its **Key ID** (10 characters). Save both in your password manager. The server uses this key to revoke a person's Sign in with Apple when they delete their account (App Store rule).
   - Nothing else to set up by hand: the next `pnpm release:ios` turns on Sign in with Apple and Associated Domains (the link from the sign-in email opening the app) for the app ID.
7. **CI keys, one per environment.** GitHub logs into the server with an SSH key; staging and prod each get their own, so the staging key can never touch prod.
   - Staging: the key you already have. Download its public half, `cocon-deploy.pub`, from your password manager to `~/Downloads/cocon-deploy-staging.pub`.
   - Prod: make a new one on your Mac: `ssh-keygen -t ed25519 -N "" -C cocon-deploy-prod -f ~/Downloads/cocon-deploy-prod`. Save both files in your password manager. Paste the private one (`cocon-deploy-prod`, no `.pub`) into GitHub → Settings → Environments → **production** → `SSH_PRIVATE_KEY`, replacing the old value. Staging keeps the old key.

### Run the setup

From the repo on your Mac:

```sh
infra/bootstrap-from-laptop.sh <server-ip> --dry-run                                 # shows what it would do
infra/bootstrap-from-laptop.sh <server-ip> --staging-key ~/Downloads/cocon-deploy-staging.pub \
  --prod-key ~/Downloads/cocon-deploy-prod.pub
```

It copies `infra/` to the server and runs `infra/provision.sh`, which installs Docker, adds 4 GB of **swap** (disk used as emergency memory), turns on automatic security updates, sets the firewall, creates your login (`gabriel`) and GitHub's login (`deploy`, which can only deploy, never open a shell), installs both Supabase copies and the front door, and starts the backup, purge and health-check timers. It asks, at hidden prompts (paste from your password manager; nothing shows):

| Prompt | From |
| --- | --- |
| sudo password for gabriel | New: generate one, save it as "cocon-1 sudo" |
| Resend API key | Resend → API keys (sending access) |
| Resend API key for the website's contact form (spec 090) | Resend → API keys → Create API key, named `contact-form`, "Sending access", domain `ourcocon.com`: a second key, so a flood of the form can't stop sign-in emails |
| TMDB key (spec 109) | themoviedb.org → Settings → API: the film database behind Movies & series lists |
| Trakt Client ID (spec 112) | trakt.tv → Settings → Your API Apps → New Application (free; any redirect address, no permissions), then copy its **Client ID**, not the secret. It lets Lists to follow show Trakt members' public lists |
| Cloudflare origin certificate, then its private key | Your password manager (paste from `-----BEGIN` to `-----END`) |
| R2 access key ID, secret, endpoint | Your password manager (R2 token) |
| Photo backup passphrase | Step 2 above |
| Your age public key | Step 1 above (`age1…`) |
| PostHog project key, staging then prod | Step 3 above |
| Google OAuth client ID and secret, per environment | Step 5 above (the web client; `-` skips Google there) |
| Google iOS client ID, per environment | Step 5 above (the iOS client; `-` skips it) |
| Sign in with Apple Key ID, then the key, per environment | Step 6 above: the Key ID, then paste the whole `.p8` file, from `-----BEGIN PRIVATE KEY-----` to `-----END PRIVATE KEY-----` (`-` at the Key ID skips Apple) |
| In-App Purchase Key ID, the app's Apple ID, the Issuer ID, then the key, per environment (spec 095) | § 2 › iPhone app › Subscription, step 4 (`-` at the Key ID skips it for now; run the setup again later to add it) |

Last, it checks you can log in as `gabriel`, and only then turns off root and password logins. From then on: `ssh gabriel@<server-ip>`.

Afterwards, delete the key files from `~/Downloads` (`rm ~/Downloads/cocon-deploy-*`) and save each Studio password (Supabase's admin screens):

```sh
ssh -t gabriel@<server-ip> sudo cocon-secrets get staging DASHBOARD_PASSWORD
ssh -t gabriel@<server-ip> sudo cocon-secrets get prod DASHBOARD_PASSWORD
```

`-t` gives sudo a terminal to ask for your server password. Run them one at a time. The Studio user name is `supabase`.

**How you know it worked:** `https://api-staging.ourcocon.com/auth/v1/health` answers (a 401 "no API key" error is fine: it means Supabase is up) and `https://studio-staging.ourcocon.com` asks for the Cloudflare PIN, then the Studio password. The app addresses answer 502 until the first deploy.

The script is safe to run again at any time (`infra/bootstrap-from-laptop.sh <server-ip>`): it only does what's missing. It can also set up a brand new server.

**When to run it again:** deploys from CI only ship the app, the database changes and the Edge Functions, never the server scripts themselves (`infra/`: the Caddy front door, `cocon-deploy`, the timers). When a merged change touches them, `infra/VERSION` goes up and the next deploy stops with "needs server scripts vN, the server has vM". Then, from an up-to-date `main` on your laptop, run `infra/bootstrap-from-laptop.sh <server-ip>` and re-run the deploy (GitHub → Actions → the failed run → Re-run jobs).

### After the first deploy

1. **GitHub images.** The first CI run on `main` creates five packages under github.com/gabdeum → Packages (`our-cocon-web`, `-site`, `-mcp`, `-notifier`, `-migrate`; `-notifier` arrived later, with spec 046, and `-site`, the website, with spec 090). Open each → Package settings → Change visibility → Public (the code is public; the server downloads them without a password).
2. **Uptime monitoring.** In UptimeRobot (free), add HTTPS monitors every 5 minutes, alerting your email:
   `https://app.ourcocon.com/version.json`, `https://mcp.ourcocon.com/health`, and the same two with `-staging`; since spec 090 also the website, `https://ourcocon.com/version.json` and `https://www-staging.ourcocon.com/version.json`. Free monitors send `HEAD` requests and count any 4xx as down; all of these answer `HEAD`.
   For the two MCP monitors (spec 091), set **alert after 2 failures** (Advanced settings), so a deploy never pages you: their `/health` answers `503` when the MCP server can't reach the database (Supabase Auth or PostgREST), within 3 seconds. They also cover Supabase itself, so there's no monitor on `api.`: `/auth/v1/health` answers `401` without the API key and `405` to `HEAD`, which UptimeRobot reads as down.
3. **HSTS** (tells browsers to always use HTTPS): Cloudflare → SSL/TLS → Edge Certificates → HSTS → on, 12 months, include subdomains.
4. **Branch protection**: GitHub → Settings → Branches → add a rule for `main`: require a pull request, and require the status check **Check** to pass.
5. **Rate limit for signed-out pages** (constitution VI; spec 019, 032-later L2). A *rate-limiting rule* makes Cloudflare block a visitor (by IP address) for a few seconds when they send too many requests to some addresses. The free plan has one rule; it covers what anyone can call without signing in: the invite preview, shared recipe and (spec 042) event pages and the share endpoints behind them, and (spec 023) the addresses AI assistants use to register themselves and get a sign-in token.
   Cloudflare → ourcocon.com → Security → WAF → Rate limiting rules → Create rule:
   - Name: `Signed-out pages`
   - Field **URI Path**, *equals* `/functions/v1/shared-recipe`; **Or** URI Path *contains* `/r/`; **Or** URI Path *equals* `/rest/v1/rpc/invite_status`; **Or** URI Path *equals* `/auth/v1/oauth/clients/register`; **Or** URI Path *equals* `/auth/v1/oauth/token`; **Or** URI Path *equals* `/functions/v1/shared-event`; **Or** URI Path *contains* `/e/`; **Or** URI Path *equals* `/functions/v1/shared-groceries`; **Or** URI Path *contains* `/g/`; **Or** URI Path *equals* `/functions/v1/apple-sign-in`; **Or** URI Path *equals* `/functions/v1/delete-account`; **Or** URI Path *equals* `/functions/v1/checkin-unsubscribe`; **Or** URI Path *equals* `/functions/v1/contact`; **Or** URI Path *equals* `/functions/v1/app-store/verify`
   - Already made the rule before spec 023? Edit it and add the OAuth lines. Before spec 042? Add the shared event lines. Before spec 045? Add the apple-sign-in and delete-account lines (signed in, but each Apple sign-in calls Apple). Before spec 083? Add the checkin-unsubscribe line (the check-in email's unsubscribe link). Before spec 090? Add the contact line (the website's contact form; it also allows each email address 5 messages an hour itself). Before spec 095? Add the app-store/verify line (signed in, but each call asks Apple). Leave `/functions/v1/app-store/notifications` out: Apple sends it, and if Bot Fight Mode or a WAF rule is on, add a skip for that path so Apple isn't challenged.
   - Same characteristics: **IP**. When rate exceeds: **30** requests per **10 seconds**. Action: **Block** for **10 seconds**.
   - Deploy. A shared recipe page costs a visitor two requests (the page and its data), and connecting an assistant a few, so people never hit it; a script trying links or registering clients does. The page's link preview asks the endpoint from inside the server (`SHARE_ENDPOINT_URL`), so it isn't counted.
6. **Let Apple read the app's link file** (specs 045, 054). iPhones learn which links open the app from `https://app.ourcocon.com/.well-known/apple-app-site-association`, which Apple's servers download. Since spec 054 that's every page (a recipe, an event, Settings, an invite…) except an assistant's connection (`/oauth/…`), Google's web sign-in (`/auth/callback`) and files; with the app installed the link opens it, without it the web app. These links are called **Universal Links**. iOS follows them only when a link is tapped (in Messages, Mail, Notes…), not when the address is typed into Safari or tapped on a page of `app.ourcocon.com` itself; if someone taps "Open in Safari" at the top right after a link opened the app, the iPhone remembers that for the whole site until they long-press a link and choose "Open in Our Cocon". Cloudflare must hand it over without a challenge: if Bot Fight Mode or a WAF rule is on, add a skip for URI Path *equals* `/.well-known/apple-app-site-association`. Check: `curl -sI https://app.ourcocon.com/.well-known/apple-app-site-association` answers `200` with `content-type: application/json`, and Apple's copy at `https://app-site-association.cdn-apple.com/a/v1/app.ourcocon.com` shows the same file (it can take a day to refresh).

7. **The website** (spec 090: `ourcocon.com`, staging at `www-staging.ourcocon.com`). It's a set of plain pages in its own container (`site`), deployed with the rest.
   1. **DNS.** Cloudflare → ourcocon.com → DNS → Records → Add record, three times, each **Proxied** (orange cloud): type `A`, name `@` (the bare domain, `ourcocon.com`), the server's IP; then name `www`; then name `www-staging`. (Proxied means visitors reach Cloudflare, which passes the request on to the server; the server only answers Cloudflare.)
   2. **Certificate.** The origin certificate (the one Caddy shows Cloudflare) must cover the bare domain and `www`. Cloudflare → SSL/TLS → Origin Server: the certificate's hosts should read `*.ourcocon.com, ourcocon.com`. `*.` covers `www` and `www-staging`. If `ourcocon.com` alone is missing, create a new certificate with both and replace it (section 3, "Origin certificate").
   3. **Let the AI directories in.** OpenAI and Google download a file under `https://ourcocon.com/.well-known/` to check the domain is ours. If Bot Fight Mode or a WAF rule is on, add a skip for URI Path *starts with* `/.well-known/` on `ourcocon.com`, as for Apple's file (step 6).
   4. **Check:** `curl -sI https://ourcocon.com/support` answers `200`; `curl -sI https://www.ourcocon.com/terms` answers `301` with `location: https://ourcocon.com/terms`; `https://www-staging.ourcocon.com` shows the site (its pages tell search engines to stay away).
   5. **The App Store link and the directory tokens** go in the app settings once you have them (section 3, "Website"). Until the App Store link is set, the buttons read "Coming soon to the App Store". Until a token is set, its file answers 404.
   6. **Fill the placeholders.** The legal pages and a few lines carry `[DATE]`, `[COMPANY NAME]`, `[30]` and the like (design/ui/web-site.md § 1). CI lists them as warnings on every push; a prod release fails while any remain. Edit them in `apps/site/content/privacy.md`, `terms.md` and `apps/site/src/pages/` (Claude Code can do it), and have a lawyer read Privacy and Terms first.
8. **The hello@ mailbox** (spec 090). The contact form, the server alerts (section 5) and the check-in emails' replies all go to `hello@ourcocon.com`, but Resend only sends mail: something has to receive it. Cloudflare Email Routing (free) passes mail for an address on your domain on to an inbox you already have.
   1. **Receive:** Cloudflare → ourcocon.com → Email → Email Routing → Get started. Let it add its records (three `MX` records, which tell other mail servers where to deliver mail for `ourcocon.com`, and an `SPF` line). Resend's own records are on the `send.` subdomain, so they don't clash: check Resend → Domains still shows `ourcocon.com` "Verified" afterwards. Then Routing rules → Create address: `hello`, action "Send to an email", your own address (e.g. your Gmail). Cloudflare emails that address a link: click it.
   2. **Read:** contact messages arrive there with the subject "Contact: {topic}", and the name, email, topic and message in the body. A Gmail filter on `to:hello@ourcocon.com` can label them.
   3. **Answer as hello@:** in Gmail → Settings → See all settings → Accounts and Import → "Send mail as" → Add another email address: name `Our Cocon`, address `hello@ourcocon.com`, untick "Treat as an alias". SMTP server `smtp.resend.com`, port `465` (SSL), username `resend`, password: a **new** Resend API key with "Sending access" only, named `gmail` (Resend → API keys), not the server's key. Gmail emails a code to hello@, which step 1 brings to your inbox: paste it.
   4. **Reply:** a contact message's reply-to is the family's own address, so Reply answers them. Pick "From: hello@ourcocon.com" (Gmail → Accounts → "When replying to a message: Reply from the same address the message was sent to" makes it automatic).
   5. **Test:** send a message from `https://www-staging.ourcocon.com/contact`, check it arrives within a minute, reply, and check the reply arrives from `hello@ourcocon.com`.
9. **Emails to Apple's hidden addresses** (spec 092, about 10 minutes, after step 8). Someone who signs in with Apple can choose **Hide My Email**: Apple then gives us a made-up address ending in `@privaterelay.appleid.com` and passes on mail to their real inbox, but only mail from senders we've registered with Apple. Without this, every email we send them (a sign-in link if they ever use one, check-ins) is silently dropped. Their Apple sign-in itself works either way.
   1. Apple Developer (developer.apple.com) → Certificates, Identifiers & Profiles → **Services** → **Sign in with Apple for Email Communication** → Configure → "+" next to Email Sources.
   2. **Domains and Subdomains:** `ourcocon.com`. **Email Addresses:** `no-reply@ourcocon.com` (sign-in emails, sent by Supabase) and `hello@ourcocon.com` (check-in emails, and your replies from Gmail). Register.
   3. Apple then checks two things for each source, shown as a green tick beside it: **SPF** (a DNS line saying which servers may send for `ourcocon.com`) and **DKIM** (a signature on every email, checked against a key in DNS). Resend's DNS records give both: Resend → Domains → `ourcocon.com` must read "Verified". If a source stays red after an hour, add `send.ourcocon.com` as a domain too (Resend sends from that subdomain behind the scenes).
   4. **Test once (SC-004):** on an iPhone with TestFlight, sign up with Apple and choose Hide My Email. Find the relay address in prod's Supabase Studio → Authentication → Users, then from Gmail send it a message **as** `hello@ourcocon.com` (step 8.3), and on the web app's sign-in screen ask for a sign-in link to it (from `no-reply@`). Check both reach the Apple ID's real inbox.
10. **The calendar feed** (spec 098: `cal.ourcocon.com`, staging at `cal-staging.ourcocon.com`). It's the secret link a member adds to Google Calendar, Outlook or Apple Calendar to see their Plans there, and the file "Add to calendar" downloads. The MCP server's container answers it; Caddy passes it only the feed's addresses (`/<token>.ics` and `/p/<ticket>.ics`), everything else at `cal.` is "not found".
   1. **DNS.** Cloudflare → ourcocon.com → DNS → Records → Add record, twice, each **Proxied**: type `A`, name `cal`, the server's IP; then name `cal-staging`. The origin certificate's `*.ourcocon.com` already covers both.
   2. **Let calendar apps in.** Google's and Microsoft's servers fetch the feed themselves, every few hours, and can't solve a Cloudflare challenge: if one is shown, the calendar silently stops updating. If Bot Fight Mode or a WAF rule is on, add a skip for Hostname *is in* `cal.ourcocon.com cal-staging.ourcocon.com`. The server limits each link to 30 fetches per 10 minutes and each address to 600 a minute itself.
   3. **Server scripts.** The Caddy change comes with `infra/VERSION`: run `infra/bootstrap-from-laptop.sh <server-ip>` from main, then the deploy.
   4. **Check:** `curl -sI https://cal-staging.ourcocon.com/` answers `404`; with a real link from the app (or `specs/098-calendar-feed-endpoint/dev.sql` on staging's Studio), `curl -sI https://cal-staging.ourcocon.com/<token>.ics` answers `200` with `content-type: text/calendar; charset=utf-8`. Then subscribe to it in Google Calendar (Other calendars → From URL), Outlook.com (Add calendar → Subscribe from web) and Apple Calendar (File → New Calendar Subscription): the Plans show under the calendar's name.

## 2. Deploying and releasing

- **Staging:** merge a pull request into `main`. CI tests, builds and deploys in about 10 minutes. The footer of `app-staging.ourcocon.com` shows **Build** and the first 7 characters of the commit.
- **Prod:** open github.com/gabdeum/our-cocon/releases/new (later also: Releases → Draft a new release). Choose a tag → type a new version such as `v0.1.0` → Create new tag on publish, target `main`, Generate release notes, Publish release. The Release workflow waits for your approval (GitHub emails you; Actions → Review deployments → Approve), then installs the exact images staging got. Versions: `v0.2.0` for new features, `v0.2.1` for fixes only, `v1.0.0` when families start using it. Only tag a commit that has already deployed to staging.
- **If a deploy fails** the previous version keeps running: images that don't download or migrations that fail stop the deploy before anything changes, and an app that doesn't answer within a minute is replaced by the previous one. The error is in the GitHub Actions log.
- **Going back** to an older version: release its commit again (tag it `v1.0.1`). Database migrations only go forward, so a migration must never break the version before it.

### iPhone app

The iPhone app is built by **EAS** (Expo Application Services, Expo's cloud build service, free plan) and reaches phones in one of two ways:

- A **build** is a new copy of the whole app. It goes to **App Store Connect** (appstoreconnect.apple.com, Apple's site for managing the app), then **TestFlight** (Apple's beta app, where you install it before anyone else), then App Store review, then the App Store.
- An **update** (EAS Update) replaces only the JavaScript inside builds already on phones: screens, copy, logic. It reaches phones in minutes without Apple's review. A phone downloads it on launch and uses it from the next launch.

There is one app, and it talks to prod. Check changes beforehand on staging (the web app at `app-staging.ourcocon.com`) and on your iPhone with `pnpm dev:phone`. Which of the two a change needs: CLAUDE.md, "Releasing (iOS)".

**Once, before the first build** (in `apps/app`):

1. `pnpm exec eas login` with your Expo account, then `pnpm exec eas init`. It links the app to an EAS project and writes the project ID into `app.json`.
2. `pnpm exec eas update:configure`: writes the address phones download updates from into `app.json`.
3. Store the keys (the same values prod's web app uses): `pnpm exec eas env:create --environment production --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <key> --visibility plaintext`, and the same with `EXPO_PUBLIC_POSTHOG_KEY`. They are built into the app, so "plaintext" is right: they are not secrets.
4. Commit the `app.json` changes.
5. In App Store Connect, when the first build arrives: App Information → fill in the category and privacy policy link; App Privacy → fill in what data the app collects (spec 095 adds **Purchases** → Purchase History: linked to the person, not used for tracking, for App Functionality).

**Subscription** (once, spec 095). The family subscription (a monthly price for the whole family, `PLAN_PRICE_USD`) is an **auto-renewable subscription** sold by Apple in the iPhone app. Apple takes the payment; our server only hears from Apple who subscribed and until when. Do these before the first build that has it, as some take days:

1. **Agreements:** App Store Connect → Business → accept the **Paid Applications** agreement, then fill in banking and tax. Apple checks them (can take a few days); nothing can be sold until it shows "Active". Then apply for the **App Store Small Business Program** (developer.apple.com/app-store/small-business-program): Apple keeps 15 % instead of 30 %.
2. **The product:** App Store Connect → the app → Monetization → Subscriptions → create a **subscription group** named "Our Cocon", then in it a subscription with Product ID `cocon_family_monthly` (it must be exactly this), duration 1 month, the US price in `PLAN_PRICE_USD` (`packages/schemas/plan.ts`; Apple fills in the other countries' prices, which you can adjust), a display name and description (English, French, Spanish), and the **review screenshot**: a screenshot of the paywall (Menu › Plan › Subscribe on a TestFlight build). No free trial: our free time is our own. In the group's settings, turn on **Billing Grace Period** (16 days, all renewals): a family keeps access while Apple retries a failed payment.
3. **Notifications from Apple:** App Information → App Store Server Notifications → **Production Server URL** `https://api.ourcocon.com/functions/v1/app-store/notifications` and **Sandbox Server URL** the same (TestFlight testers and App Review buy in Apple's sandbox; prod saves those purchases but they unlock a family only when an app admin made them or the family is a review family), Version 2.
4. **In-App Purchase key** (lets our server ask Apple for a subscription's state): App Store Connect → Users and Access → Integrations → In-App Purchase → "+" → name "Our Cocon server" → **Download** the `.p8` (only once) and note its **Key ID**; the **Issuer ID** is at the top of that page. The app's **Apple ID** (digits) is in App Information. Save all four in your password manager, then run the setup again on the server (`infra/bootstrap-from-laptop.sh <server-ip>`): it asks for them once per environment. Without the key, purchases still work from Apple's signed receipts, but production purchases are refused until the Apple ID is set.
5. **Check:** App Store Connect → App Store Server Notifications → **Request a Test Notification**. On the server, `sudo cocon-stack prod logs functions | grep app-store` shows the call; a test notification changes nothing. Then, on a TestFlight build, signed in to Our Cocon as an app admin (a tester's sandbox purchase unlocks nothing), buy with a **Sandbox account** (App Store Connect → Users and Access → Sandbox → Test Accounts; on the iPhone: Settings → Developer → Sandbox Apple Account): within 10 seconds Menu › Plan reads "Subscribed by …" on every device, web included.
6. **The first subscription is reviewed with an app version:** when submitting that version (Releasing a build, step 5), add the subscription in the version's "In-App Purchases and Subscriptions" section.

**Changing the price** (any time; ask Claude "change the subscription price to $X"). Apple charges what App Store Connect says; the app and the website only show it.

1. **What's charged:** App Store Connect → the app → Monetization → Subscriptions → Our Cocon → `cocon_family_monthly` → Subscription Prices → change the price. Pick the US price; Apple proposes every other country's (adjust any you like), then pick the date it starts. No app review is needed.
   - **A drop:** current subscribers pay the new price from their next renewal.
   - **A rise:** Apple asks whether current subscribers keep their old price. If not, Apple emails them, and in some countries they must agree or their subscription ends.
2. **The iPhone app:** nothing to do. The paywall and the onboarding Plan step show Apple's live price, in the person's currency.
3. **The code** (Claude does this, in one PR): set `PLAN_PRICE_USD` in `packages/schemas/plan.ts`. It's the price shown where Apple's isn't known: the web app's onboarding and the website's home page. Then update the price in `apps/site/content/terms.md` and its `updated:` date: the terms are written by hand, and a test fails until they say the same price. Merge, then the web app and the website show it on the next deploy. On the iPhone, `pnpm update:prod` too (the price shown if the App Store doesn't answer).
4. **Check:** the website's home page and Terms, and the web app's onboarding (a new family) show the new price; a TestFlight build's paywall shows Apple's.

**A sale** (a lower price for a while): don't change the price; add an offer on the product in App Store Connect (Subscription Prices → Introductory Offers, or Offer Codes).
- **Introductory offer** (new subscribers only, e.g. "$1.50 a month for 3 months"): Apple applies it at purchase, nothing else to do. The paywall still shows the regular price; showing the offer there needs a code change (ask Claude).
- **Offer codes** (codes you hand out, redeemed in the App Store app): not supported yet. A code redeemed outside our app isn't linked to the person's Cocon, so the family wouldn't be unlocked. Ask Claude before using them.

**Notifications** (once, spec 046). Apple delivers every push notification through its own service, **APNs** (Apple Push Notification service); Expo's push service sends to APNs for us, with a key from your Apple account.

1. `pnpm exec eas credentials --platform ios`, choose `production`, then Push Notifications → Set up a push key, and let EAS create it. One key serves the development build and the App Store app.
2. The next build (development or `pnpm release:ios`) adds the Push Notifications and Time Sensitive Notifications capabilities to the app ID by itself (they're in `app.json`). If EAS asks, say yes.
3. **Expo access token**, so only our server can send to our app: expo.dev → your account → Access tokens → Create token, named `notifier`. Seal it on the server for each copy: `sudo cocon-secrets ask staging-expo-access-token "Expo access token"`, the same with `prod-`, then redeploy each. Only the notifier container gets it. Then on expo.dev → the project → Settings, turn on **Enhanced Security for Push Notifications**. From then on Expo refuses pushes without the token. For `pnpm notify:test` on your Mac, add the same line to `.env.local`.

**Releasing a build**

1. Release the backend first (`## 2.` above, Prod), so prod's database already has what the new app needs.
2. Once an App Store version is out, raise `version` in `apps/app/app.json` (use the same number as the prod tag, without the `v`: `0.2.0`) and commit. Apple refuses new builds of a version it has already released. The build number goes up by itself.
3. `pnpm release:ios`. The first time it asks for your Apple ID and creates the signing certificates; say yes to each. When the app gains an Apple feature (Sign in with Apple, Associated Domains), it asks to update the app's capabilities at Apple: say yes. If the build fails with "Cannot find module" for a Babel package, that package must be a direct dependency of `apps/app`; check with `@babel/core`'s `loadOptions` run from `apps/app` before building again, because a local bundle can pass from its cache while EAS fails (each failed build uses one of the free plan's monthly builds). It builds (about 15–30 minutes, longer when the free plan's queue is busy), then uploads to App Store Connect. That only puts the build in TestFlight: nobody else sees it yet.
4. **Test it:** when Apple emails "has completed processing" (5–30 minutes), open TestFlight on your iPhone and install it. It replaces the App Store version on your phone and uses prod: test with your own family, not fake data. To add other testers: App Store Connect → the app → TestFlight → Internal Testing → add people from Users and Access (no review needed, up to 100).
5. **Send it for review:** App Store Connect → the app → Distribution → "+" next to iOS App to add the version (same number as step 2) → fill in "What's New" → Build → choose the build you tested → set **App Store Version Release** to "Manually release this version" → Add for Review → Submit. Review takes about a day; Apple emails the result. If it's rejected, the reason is in App Store Connect → the app → App Review; fix, build again and choose the new build.
6. **Release it:** when the status is "Pending Developer Release", click Release This Version. With **Phased Release** turned on (same page, before submitting), phones that update automatically get it over 7 days and you can pause it; anyone can still download it right away.

**If EAS's free builds run out** (spec 092)

The free plan gives a small number of iOS builds a month (expo.dev → your account → **Billing** → Usage shows how many are left, and when they reset). If they run out before a release that can't wait, build on your Mac instead:

1. Install **Xcode** from the Mac App Store (large; open it once to accept its terms), then quit every other app: an iOS build uses most of this Mac's 8 GB of memory. No Expo dev server, tests or Simulator running.
2. In `apps/app`: `pnpm exec eas build --platform ios --profile production --local`. EAS still signs the app with the certificates it keeps, so nothing new to set up; the build runs on your Mac (30–60 minutes) and ends with an `.ipa` file (the app, ready to upload) in `apps/app`.
3. Upload it: `pnpm exec eas submit --platform ios --path <the .ipa file>`, or drag it into Apple's free **Transporter** app (Mac App Store) and click Deliver. It lands in TestFlight as in step 3 above. Delete the `.ipa` afterwards (don't commit it).

**Before launch, check EAS Update's free plan:** expo.dev → the project → **Updates** usage (expo.dev → your account → Billing → Usage) shows the monthly active users that updates reached, against the free plan's limit. Past it, phones stop getting updates until next month (builds still work), so check it monthly once the App Store version is out, and move to a paid plan before it's reached.

**Shipping an update** (JS only)

1. Merge to `main`, check staging, and make sure the backend it needs is on prod.
2. On an up-to-date `main` with nothing uncommitted: `pnpm update:prod`. It doesn't stop a change that needs a build: phones whose build doesn't match just ignore the update. So if the CLAUDE.md list says build, run `pnpm release:ios` instead.
3. Check: open the app twice on your phone (it downloads on the first launch and uses it on the second). Every update is listed at expo.dev → the project → Updates.

**Going back**

- **A bad update:** `pnpm --dir apps/app exec eas update:roll-back-to-embedded --channel production` puts phones back on the JavaScript that came with their build, from their next launch. Or ship a fix with `pnpm update:prod`. An update that crashes on launch is dropped by the phone on its own.
- **A bad build not yet released:** in App Store Connect, on the version page, Remove from Review (or don't click Release); choose a new build.
- **A bad build already released:** the App Store can't go back to an older build. If the bug is in JavaScript, fix it with an update (fastest). Otherwise release a fixed build with a higher version; when it's urgent, ask for an expedited review at developer.apple.com/contact/app-store/?topic=expedite. With Phased Release on, pause it meanwhile (version page → Pause Phased Release). As a last resort, Pricing and Availability → Remove from sale stops new downloads; installed apps keep working.

## 3. Secrets

All secrets are sealed in `/etc/cocon/creds` on the server. To change one, log in (`ssh gabriel@<server-ip>`), then:

| To change | Command | Then |
| --- | --- | --- |
| A Supabase setting (SMTP, URLs, …) | `sudo cocon-secrets edit staging-supabase.env` | `sudo cocon-stack staging up -d` |
| App settings (PostHog key, …) | `sudo cocon-secrets edit prod-app.env` | Redeploy (re-run the last workflow) |
| AI directory domain checks (spec 091: `OPENAI_APPS_CHALLENGE`, the text OpenAI's portal gives; `GOOGLE_CONNECTED_APPS`, Google's JSON on one line) | `sudo cocon-secrets edit prod-app.env` | Redeploy. `https://mcp.ourcocon.com/.well-known/openai-apps-challenge` and `…/google-connected-apps` then answer them (404 until set) |
| Expo access token (notifications, spec 046) | `sudo cocon-secrets ask prod-expo-access-token "Expo access token"` | Redeploy (re-run the last workflow) |
| Google sign-in (`GOOGLE_SIGN_IN`, `GOOGLE_CLIENT_ID` as `<web>,<ios>`, `GOOGLE_SECRET`) | `sudo cocon-secrets edit prod-supabase.env` | `sudo cocon-stack prod up -d` |
| Sign in with Apple (`APPLE_SIGN_IN`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`: the `.p8` file as base64 on one line, `base64 -i AuthKey_….p8`) | `sudo cocon-secrets edit prod-supabase.env` | `sudo cocon-stack prod up -d` |
| In-App Purchase (spec 095: `APP_STORE_KEY_ID`, `APP_STORE_ISSUER_ID`, `APP_STORE_APP_ID`, `APP_STORE_PRIVATE_KEY`: the `.p8` as base64 on one line) | `sudo cocon-secrets edit prod-supabase.env` | `sudo cocon-stack prod up -d` |
| Resend key (sign-in emails, alerts, and check-in emails, spec 083) | `sudo rm /etc/cocon/creds/resend-api-key.cred` and re-run the setup | Also update `SMTP_PASS` in both Supabase settings, then redeploy so the notifier gets the new key |
| Contact form's Resend key (spec 090) | `sudo rm /etc/cocon/creds/contact-resend-api-key.cred` and re-run the setup | The setup copies it to the contact function (`CONTACT_RESEND_API_KEY`) and restarts Supabase |
| Website (spec 090): `APP_STORE_URL` (the app's App Store page, `https://apps.apple.com/…`), `OPENAI_APPS_CHALLENGE` (the token OpenAI's portal shows), `GOOGLE_CONNECTED_APPS` (the JSON Google's portal gives, on one line between single quotes: `GOOGLE_CONNECTED_APPS='{…}'`) | `sudo cocon-secrets edit prod-app.env` (add the lines; same for `staging-app.env` to try first) | Redeploy (re-run the last workflow), then `curl -s https://ourcocon.com/.well-known/openai-apps-challenge` shows the token |
| Review password (spec 093: the App Store's and AI directories' reviewers sign in with it; at least 12 characters, the same one you paste in each portal's review notes) | `sudo cocon-secrets ask staging-review-password "Review password"`, and the same with `prod-` | `sudo systemctl start cocon-review@prod` (and `@staging`) sets it and resets the demo families now |
| Origin certificate | `sudo rm /etc/cocon/creds/origin.*.cred` and re-run the setup | |

The editor is nano: change the line, Ctrl+O, Enter, Ctrl+X.

### Check-ins: admin, emails and results (spec 083)

- **Make yourself the app admin** (once per environment). In Studio (Supabase's admin screens), open the SQL editor and run, with your account's email:

  ```sql
  insert into public.app_admins (user_id) select id from auth.users where email = 'you@example.com';
  ```

  Then reopen the app: Menu shows "Family check-ins" and "Free plans" (spec 095: give a family a free plan, for good or until a date) at the bottom of Settings. Nobody else sees them. To stop being admin, delete the row (`delete from public.app_admins where user_id = …`).
- **Check-in emails** are sent by the notifier through Resend, from `hello@ourcocon.com`. That address must be on a domain verified in Resend (Resend › Domains: `ourcocon.com` shows "Verified"); the sign-in emails already use that domain. The notifier gets the Resend key from the sealed `resend-api-key` at each deploy; without it, check-ins go out by reminder and push only (its log says `checkin-emails: off`). Locally (`pnpm notify:dev`) they always go to Mailpit (http://127.0.0.1:54324), never to real people.
- **The results** are three read-only views, readable only in Studio's SQL editor (never from the app): `select * from checkin_results_by_question;`, `select * from checkin_text_answers order by answered_at desc;` and `select * from checkin_response_rate order by week desc;`. Families with an override (yours) are left out.

## 4. Backups

Every night (between 02:00 and 03:30 UTC), for each copy:

- the whole database, accounts included, encrypted with age, to `cocon-backups/<env>/db/<date>/` in R2;
- the photos, encrypted with the photo passphrase, to `cocon-backups/photos/<env>/storage/` (photos changed or deleted that night go to `storage-old/<date>/`);
- a manifest: how many rows each table has, to check restores.

Anything older than 30 days is deleted. Backups are encrypted to two keys: yours (for a disaster) and the server's own (for the monthly test).

**Monthly restore test.** On the 3rd of each month, GitHub restores the latest prod backup into staging and checks every table's row count and the photos. It replaces staging's data with a copy of prod's, so staging then holds real family data. If the test fails, staging's previous data is put back and staging starts on it again. To run it now: GitHub → Actions → Restore test → Run workflow. If it fails, GitHub emails you.

**Run a backup now:** `sudo systemctl start cocon-backup@prod` (watch it: `journalctl -fu cocon-backup@prod`).

**Reviewer demo families.** Every night at 04:00 UTC, `cocon-review@<env>` puts the four "The Martins" families (one per review account: `review-apple@`, `review-openai@`, `review-anthropic@`, `review-google@ourcocon.com`) back to their full content, dated around today (spec 093). Reviewers stay signed in and their assistants stay connected. It needs the review password sealed (section 3). Run it now: `sudo systemctl start cocon-review@prod`.

**Deleted recipes.** Every night (between 04:30 and 05:00 UTC, after the backups), `cocon-purge@<env>` removes for good the recipes deleted more than 30 days ago, with their photos (spec 018). Until then families can restore them from Settings › Recently deleted. Run it now: `sudo systemctl start cocon-purge@prod`.

**Followed movie lists.** The same nightly job brings every followed list up to date (spec 112): it also happens when a member opens a list not checked for 6 hours. If Trakt or TMDB is down, lists stay as they were until the next night.

### Taking a public list or a recipe down (specs 112, 115)

**Report this list** arrives in the feedback inbox with the list's name, where it's from (Cocon or Trakt) and its id. For a Cocon list, log in (`ssh gabriel@<server-ip>`), open the database's Studio (or `sudo cocon-stack prod exec db psql -U postgres`) and run, with the id from the message:

```sql
update public.lists set public_blocked_at = now() where id = '<the list id>';
```

The list leaves Lists to follow at once, its link stops working, its followers keep what they have as their own list, and its family can't make it public again; they still have the list. To allow it again, set `public_blocked_at = null`: the family can then switch it back on. A Trakt list can't be taken down from here: report it to Trakt.

**Report this recipe** arrives the same way, with the recipe's id. To take one recipe down and leave the rest of the list, take it out of its maker's public lists, and of lists that were public and still have that link:

```sql
delete from public.list_recipes i using public.lists l
where l.id = i.list_id and i.recipe_id = '<the recipe id>'
  and (l.public or exists (select 1 from public.list_share_links s where s.list_id = l.id and s.stopped_at is null and s.was_public));
```

The answer says how many rows went, e.g. `DELETE 1`. `DELETE 0` means nothing changed: check the id.

It leaves the public page and every follower's Recipes at once (up to 50 followers; the others when they open the list, or that night). The maker keeps the recipe, and could add it again: then take the list down. Families who saved it keep their copy.

### If the server is lost

1. In Hetzner, restore the server from its daily backup (Server → Backups). That's the quickest way. If that isn't possible, create a new Ubuntu 26.04 LTS server, point the 13 Cloudflare DNS records at it, and update `SSH_HOST` and `SSH_KNOWN_HOSTS` in both GitHub environments.
2. On a new server, run the setup (section 1) with the **same** photo passphrase and age public key.
3. Ask Claude Code to walk you through restoring prod from R2 with your age private key. The steps are those of `infra/bin/cocon-restore-test`, applied to prod and using your key.
4. Release the last version again. Members sign in again.

## 5. Alerts

Emails come to `hello@ourcocon.com` (forwarded to your inbox, section 1 › After the first deploy, step 8), at most every 6 hours per problem.

| Alert | What to do |
| --- | --- |
| Disk over 80% full | `sudo docker system df` shows what uses space; `sudo docker image prune -a` removes unused images. If data has grown, resize the disk in Hetzner. |
| Memory over 90% used, or swap over 50% | See which container uses most: `sudo docker stats --no-stream`. If it lasts, rescale the server (section 7). |
| Unhealthy: \<containers> | `sudo cocon-stack prod ps` and `sudo cocon-stack prod logs --tail 100 <service>`. Often `sudo cocon-stack prod restart <service>` fixes it. |
| cocon-backup@… failed | The email holds the last log lines. Re-run it: `sudo systemctl start cocon-backup@prod`. |
| cocon-review@… failed | Usually the review password isn't sealed yet (the email says the command). Otherwise the demo families keep yesterday's content until the next night. Re-run it: `sudo systemctl start cocon-review@prod`. |
| cocon-purge@… failed | Nothing is lost: recipes it couldn't remove stay in the database and are tried again the next night. The email holds the last log lines. Re-run it: `sudo systemctl start cocon-purge@prod`. |
| Unhealthy: prod-notifier | Phone notifications stop; the app works. `sudo docker logs --tail 100 prod-notifier` shows why: "Invalid API key" means the service role key changed (redeploy), an Expo error means checking expo.dev's status page or the access token (section 3). |
| UptimeRobot: down | Check GitHub Actions (a deploy in progress?), then the containers as above. |
| UptimeRobot: `mcp.` down with 503 | The MCP server runs but can't reach the database: check Supabase as in "Unhealthy" above (`auth`, `rest`, `db`). |

### The AI assistants' server (spec 091)

**Logs.** Every tool call writes one line to the MCP server's log: time, environment, member and family ids, assistant, tool, how long it took (`duration_ms`), and whether it worked (`ok`, with an error `code` when not). Never what the assistant sent or got back. Read them with `sudo docker logs --since 1h prod-mcp`; to see only failures: `sudo docker logs --since 1h prod-mcp 2>&1 | grep '"ok":false'`.

**Errors.** Unexpected failures go to PostHog's **Error tracking** (left menu), named by tool, error class and code (a Postgres code like `23505`, or a PostgREST one like `PGRST301`). Expected ones (a wrong input, a permission the member didn't give, the daily limit) don't.

**Limits.** Each member's assistants get 120 requests a minute and 2,000 tool calls a day (resets at midnight UTC). PostHog's `mcp_rate_limited` event shows who hits them (`scope`: minute or day). Both live in memory: a restart starts them afresh.

**Pre-registered clients.** Most assistants register themselves when a member connects. A directory portal that asks for a **client ID and secret** instead (Gemini's) gets them from:

```sh
sudo cocon-oauth-client prod create Gemini https://<the redirect URI the portal shows>
```

It prints the client ID and the secret **once**: paste both into the portal straight away (the secret is stored hashed and can't be shown again; lost it? delete the client and create another). Redirect URIs must be exact `https://` addresses. Changes made through it show as "via Gemini" when the redirect is on `gemini.google.com` or `vertexaisearch.cloud.google.com` (any other host: named like any assistant it doesn't know). `sudo cocon-oauth-client prod list` shows every client (never secrets); `sudo cocon-oauth-client prod delete <client ID>` removes one and disconnects every member using it. Try it on `staging` first.

**Changing the tools.** Read [mcp-release.md](mcp-release.md) first.

### The calendar feed (spec 098)

**Logs.** Each fetch writes one line to the MCP server's log (`"event":"calendar_feed"`): kind (`feed` or `plan`), status, the calendar's id, how many Plans, how long it took. Never the link's token, the address or a title. `sudo docker logs --since 1h prod-mcp 2>&1 | grep calendar_feed`. A feed with more than 2,000 Plans in its window sends the 2,000 closest to today and logs `calendar_feed_truncated`.

**A link someone shouldn't have.** The member resets it (or deletes the calendar) in the app: the old address answers 404 at once. Calendar apps that subscribed keep the Plans they last fetched until they give up.

**Errors** go to PostHog's Error tracking as `calendar_feed` or `event_ics`. PostHog's `outgoing_feed_fetched` (at most once per calendar an hour) shows which calendar apps fetch feeds.

## 6. Updating Supabase

Every month or two, when [Supabase's self-hosted releases](https://github.com/supabase/supabase/releases?q=self-hosted) list a new `self-hosted/v…` tag. Read its notes first, then on the server:

```sh
sudo cocon-supabase-update staging self-hosted/v0.9.0
```

It merges the new release into the staging copy (keeping our settings), checks our overrides still fit, and restarts staging. Try the staging app. A few days later, do the same with `prod`. Then ask Claude Code to update `SUPABASE_REF` in `infra/config.env`.

## 7. If the server gets too small

Hetzner → Servers → cocon-1 → Rescale → a larger type, choosing **CPU and RAM only** (so you can scale back). It takes a few minutes, with the server off. Everything starts again by itself.

## 8. Moving to Supabase Cloud

When running Supabase yourself takes more than an hour or two a month, or a restore test fails: [move-to-supabase-cloud.md](move-to-supabase-cloud.md).

## Commands on the server

| Command | Does |
| --- | --- |
| `sudo cocon-stack <env> ps` | Lists that copy's Supabase containers (any `docker compose` command works) |
| `sudo cocon-stack <env> logs --tail 100 <service>` | Recent logs of `auth`, `rest`, `storage`, `db`, … |
| `sudo docker ps` | Every container, with its health |
| `sudo cocon-secrets get <env> <KEY>` | One Supabase setting |
| `sudo cocon-secrets edit <name>` | Change sealed settings |
| `sudo systemctl start cocon-backup@<env>` | Backup now |
| `sudo systemctl start cocon-review@<env>` | Reset the reviewer demo families now |
| `sudo systemctl start cocon-purge@<env>` | Remove recipes deleted over 30 days ago now |
| `sudo cocon-oauth-client <env> create\|list\|delete …` | Pre-registered AI assistant clients (spec 091, section 5) |
| `sudo docker logs --since 1h <env>-mcp` | The MCP server's log: one line per tool call |
| `systemctl list-timers 'cocon*'` | When backups, the purge and health checks run next |
| `cat /srv/cocon/<env>/current` | The commit running on that copy |
