# Digital Pakistan News Bot (runs on GitHub, no PC needed)

Every 15 minutes GitHub wakes this bot up. It reads Pakistani news (politics, showbiz, mobile launches, sports, business, tech and any topic you add), picks one fresh headline, draws a picture with your logo, writes a short description and a details comment, and sends it to your Facebook Page through a free Make.com automation. Your computer can be off.

It rotates between news types, so one post is politics, the next showbiz, then mobiles, and so on. It never posts the same story twice and skips news older than 4 hours.

## What you need
- A free GitHub account
- A free Make.com account (this is what posts to Facebook, so you do not need a Facebook developer account)

## Setup (about 10 minutes, once)

**1. Make a repository**
GitHub → the **+** at the top right → **New repository** → name it `news-bot` → choose **Public** → **Create repository**.
(Public is free and unlimited. Your Make address and keys stay hidden in Secrets, not in the code. If you choose Private the bot still works, but GitHub gives you fewer free minutes and the picture link `image_url` will not open for Make, so use `image_base64` instead.)

**2. Upload the files**
Unzip this folder. It has no sub-folders, only files. On your repository page click **Add file → Upload files**, open the unzipped folder, press **Ctrl+A** to select every file, and drag them in (or use **choose your files**). Wait until all files are listed, then click **Commit changes**. If GitHub asks about files that already exist, the new ones simply replace them.

Then move the workflow file into place (this is what makes the schedule run):
open `news-bot.yml.txt` on GitHub → click the pencil (Edit) → in the file name box at the top delete the name and type `.github/workflows/news-bot.yml` → **Commit changes**.
(If that does not work: **Add file → Create new file**, type `.github/workflows/news-bot.yml` as the name, paste the text from `news-bot.yml.txt`, commit, and then delete `news-bot.yml.txt`.)

After this the repository should show these files: `run.js`, `feeds.js`, `text.js`, `render.js`, `store.js`, `publish.js`, `util.js`, `config.json`, `logo.jpg`, three `.ttf` font files, `package.json`, `package-lock.json`, and the `.github` folder.

**3. Set up Make (this is the part that posts to Facebook)**
1. make.com → **Create a new scenario**.
2. Add **Webhooks → Custom webhook** → **Add** → **Save** → copy the address. Leave Make open on this screen and click **Run once**.
3. Do step 4 below (it sends a sample to Make). Then Make knows the fields:
   `title`, `caption`, `comment`, `link`, `source`, `label`, `image_url`, `image_base64`.
4. Add **Facebook Pages → Create a Post with Photos** (or **Upload a Photo**). Log in with Facebook and choose your Page.
   - Message = `caption`
   - Photo = `image_url` (a normal picture link). If the module wants a file instead, use `toBinary(image_base64; base64)` with file name `news.jpg`.
5. Add **Facebook Pages → Create a Comment**. Post = the ID that the previous module returns. Message = `comment`.
   (Remove this module if you set `"details": "caption"` in config.json.)
6. Switch the scenario **ON** and set it to run **Immediately**.

Menu names in Make change from time to time, so follow the idea if a name differs a little.

**4. Give GitHub the Make address**
Repository → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**
Name: `WEBHOOK_URL`  Value: the address you copied from Make → **Add secret**.

**5. Test it once**
Repository → **Actions** tab (click the green button if it asks you to enable workflows) → **News Bot** on the left → **Run workflow** → tick **Post the newest headline right now** → **Run workflow**.
After about a minute open that run. You will see which news sources worked, the headline it picked, the post text and the details text. At the bottom, **last-post** has the picture to download. If Make is switched on, the post appears on your Page.

After that it runs by itself every 15 minutes. To stop it: **Actions → News Bot → ⋯ → Disable workflow**.

**6. Pin the details comment**
Facebook's tools for Pages do not include pinning a comment, so the bot posts the details as the first comment. Open the post and tap **⋯ → Pin** on that comment (one tap).

## Optional extras (GitHub Secrets)
| Secret | What it does |
|---|---|
| `GEMINI_API_KEY` | A free Google Gemini key (aistudio.google.com). With it the description and details are rewritten in simple words instead of using the article's opening sentences. Check Google's current free limits. |
| `FB_PAGE_ID` and `FB_PAGE_TOKEN` | Only if you already have a Page access token. Then the bot posts directly and you do not need Make. |

## Settings (edit `config.json` on GitHub: open the file, click the pencil, Commit)
| Setting | Meaning |
|---|---|
| `pageName`, `hashtags`, `brandColor` | Name and colour on the picture, hashtags in the post |
| `template` | `bold`, `card` or `center` |
| `size` | `1080x1080`, `1080x1350` or `1200x630` |
| `logo`, `logoPosition`, `logoShape`, `logoSize` | Your logo file (upload a new `logo.jpg` to replace it), `tl` `tr` `tc`, `square` `circle` `original` |
| `categories` | Switch news types on or off |
| `topics` | People or subjects to follow: `{ "label": "POLITICS", "query": "Maryam Nawaz" }` |
| `labelRules` | Words in a headline that decide its label on the picture |
| `extraFeeds` | Your own RSS feeds: `{ "name": "My site", "url": "https://...", "label": "LATEST" }` |
| `details` | `comment` (first comment), `caption` (inside the post) or `off` |
| `language` | Only used with the Gemini key: `same`, `en`, `ur`, `rur` (Roman Urdu) |
| `maxPerDay`, `minGapMinutes`, `activeHours` | Limits so the Page is not spammed: default 12 per day, 45 minutes apart, between 07:00 and 23:00 Pakistan time |
| `maxAgeHours` | Ignore news older than this (default 4) |
| `useArticlePhoto` | `false` = always use the brand background instead of the news site's photo |

## If something is wrong
- **Nothing is posted.** Open the latest run on the Actions tab. The first lines say why: outside posting hours, daily limit, gap since the last post, no fresh news, or Make not answering.
- **Run is red.** The error is in the log. The usual cause is a wrong or missing `WEBHOOK_URL`, or the Make scenario being switched off. The bot tries the same headline again on the next run.
- **"Not working right now (skipped)".** Some news sites block GitHub's servers or change their feed address. The others still work. Add another feed in `extraFeeds`.
- **Topic posts have no photo.** Topics come from Google News, which has no photos, so they use the brand background. Headlines from the news sites that match your words (see `labelRules`) do have photos.
- **GitHub pauses the schedule.** GitHub can switch off scheduled workflows in public repositories that show no activity for 60 days. If that happens, open the Actions tab and click **Enable**.

## Good to know
- GitHub sometimes starts a scheduled run a few minutes late. That is normal.
- The bot keeps its memory on two branches called `state` and `images`. They are rewritten each time, so the repository does not grow. You can ignore them.
- Articles and photos belong to the news websites. The bot only uses short summaries and always shows the source and link. If your Page earns money, set `"useArticlePhoto": false`.
- The fonts (Poppins and Noto Nastaliq Urdu) are free under the SIL Open Font License; the licence files are next to them.
