# Telegram first live post — owner checklist / पहला असली Telegram पोस्ट — मालिक की जाँच-सूची

**Status / स्थिति:** Nothing was switched on in Batch 15. `social_config.kill_switch=true` and `social_config.dry_run=true` remain the safety stops. There is no automatic posting: a person must approve a draft and press **Run due queue**.

**Batch 15 में कुछ भी चालू नहीं किया गया।** `social_config.kill_switch=true` और `social_config.dry_run=true` अभी भी सुरक्षा रोक हैं। कोई ऑटो-पोस्टिंग नहीं है: किसी व्यक्ति को ड्राफ़्ट approve करना और **Run due queue** दबाना होगा।

## 1. Keep both safety stops on / दोनों सुरक्षा रोक चालू रखें

1. Open the CMS at `/social` as a super-admin.
2. Confirm the top banner says **KILL SWITCH ON** and both **Kill switch** and **Dry run** are checked.
3. If the page says the feature is disabled, stop. The owner must rebuild the CMS with `FEATURE_FLAGS.SOCIAL_QUEUE=true`; do not continue from an older screen.

**हिंदी:** CMS में `/social` खोलें और super-admin के रूप में जाँचें कि ऊपर **KILL SWITCH ON** दिखाई दे रहा है तथा **Kill switch** और **Dry run** दोनों checked हैं। अगर पेज बोले कि feature disabled है, तो रुकें; पहले owner को current CMS build चाहिए।

## 2. Prepare the bot and channel / बॉट और चैनल तैयार करें

1. Create a Telegram channel and a bot through **@BotFather**.
2. Add the bot to the channel as an **administrator** with permission to post messages.
3. Get the public channel id: `@channelname` or a channel id beginning `-100`. Never put the bot token in the CMS channel field.
4. In Supabase Dashboard → Project Settings → Edge Functions → Secrets, the owner sets:
   - `TG_BOT_TOKEN` — the bot token. Never paste it into chat, a document, or the CMS.
   - `PUBLIC_SITE_URL=https://www.indianexaminfo.com`.
5. In `/social`, add the channel, set exactly one Telegram channel active, and press **Check channel**. The check must say it is a channel, the bot is an administrator, and the bot can post. This check sends nothing.

**हिंदी:** @BotFather से channel और bot बनाएँ। Bot को channel में post messages की अनुमति वाला administrator बनाएँ। Channel id `@channelname` या `-100…` होती है; bot token कभी CMS में न डालें। Owner Supabase Secrets में `TG_BOT_TOKEN` और `PUBLIC_SITE_URL` सेट करे। `/social` में केवल एक active channel रखें और **Check channel** चलाएँ। यह जाँच कुछ भी post नहीं करती।

## 3. Create one real draft / एक असली ड्राफ़्ट बनाएँ

1. Publish one bulletin, verified exam update, or verified vacancy that has a real official or related reader-page link.
2. For a bulletin, open the published item in **Public bulletins** and press **Create Telegram draft**. Nothing is sent.
3. In `/social`, find the `draft` row. Read the full caption and open the landing URL.
4. Correct the caption if needed. Confirm the destination channel. Approve only that one reviewed row; skip test or uncertain rows.

**हिंदी:** एक bulletin, verified exam update या verified vacancy publish करें, जिसका असली official या related reader-page link हो। Bulletin के published item में **Create Telegram draft** दबाएँ; कुछ भी send नहीं होगा। `/social` में `draft` row का पूरा caption और landing URL जाँचें। ज़रूरत हो तो caption ठीक करें। केवल जाँची हुई एक row approve करें; test या संदेह वाली row skip करें।

## 4. Prove the no-send path / no-send रास्ता साबित करें

1. Leave **Kill switch ON** and press **Run due queue** once. The result must say nothing was sent.
2. For a payload dry run, deliberately uncheck **Kill switch only**. Keep **Dry run ON**. Read the warning and confirm.
3. Press **Run due queue** once. It must report a dry run, store the exact payload, add a `dry_run` log marker, return the item to `approved`, and make no Telegram request.
4. Inspect the stored payload and the `dry_run` log marker. Tick the owner acknowledgment only after checking both.
5. Immediately turn **Kill switch ON** again before continuing.

**हिंदी:** पहले **Kill switch ON** रखकर **Run due queue** दबाएँ; परिणाम में कुछ भी send नहीं होना चाहिए। Payload dry-run के लिए केवल **Kill switch** बंद करें, **Dry run ON** रखें। Run करने पर exact payload save होना चाहिए, `dry_run` log बनना चाहिए, row वापस `approved` होनी चाहिए और Telegram पर कोई request नहीं जानी चाहिए। दोनों जाँचकर owner acknowledgment चुनें और तुरंत **Kill switch ON** कर दें।

## 5. First real post / पहला असली पोस्ट

Do this only when every readiness item in `/social` is confirmed and the owner has reviewed the dry-run evidence.

1. Keep **Kill switch ON**.
2. Uncheck **Dry run** first. Real sending is now armed, but the kill switch still blocks every send.
3. Confirm there is exactly one approved, reviewed Telegram post and one active, checked channel.
4. Uncheck **Kill switch** last. Read the warning and confirm.
5. Press **Run due queue** once. Do not run it repeatedly.
6. Check the Telegram channel, the `sent` row, and the publish log. If anything is wrong, use the stop procedure below immediately.

**हिंदी:** यह तभी करें जब `/social` की सभी readiness जाँचें पूरी हों और owner ने dry-run evidence देखा हो। **Kill switch ON** रखें। पहले **Dry run** बंद करें; असली send तैयार होगा लेकिन kill switch अभी भी रोकेगा। केवल एक approved post और एक active checked channel होना चाहिए। अंत में **Kill switch** बंद करें और एक बार **Run due queue** दबाएँ। बार-बार न दबाएँ। Channel, `sent` row और log जाँचें।

## 6. Stop instantly / तुरंत रोकें

1. In `/social`, check **Kill switch** immediately. The banner must say **KILL SWITCH ON**.
2. Then check **Dry run** and set the daily cap to `0` as extra stops.
3. If the CMS is unavailable, the owner can open Supabase Dashboard → Table Editor → `social_config` → row `id=1` and set `kill_switch=true` and `dry_run=true`. Do not delete rows.
4. The worker checks the kill switch before claiming work and again before a real send. A Telegram request already in flight may still complete; the kill switch cannot unsend a message. Verify the channel and log after stopping.

**हिंदी:** `/social` में तुरंत **Kill switch** चालू करें; banner में **KILL SWITCH ON** दिखना चाहिए। फिर **Dry run** चालू करें और daily cap `0` कर दें। CMS उपलब्ध न हो तो owner Supabase Dashboard → Table Editor → `social_config` → `id=1` में `kill_switch=true` और `dry_run=true` कर सकते हैं। कोई row delete न करें। Worker send से पहले kill switch दोबारा जाँचता है, लेकिन पहले से भेजी जा रही request पूरी हो सकती है; भेजा हुआ message unsend नहीं होगा।

## 7. First-month rule / पहले महीने का नियम

Manual approval stays required. The system does not automatically remove that requirement after 30 days. Keep one owner-reviewed post per run until the owner explicitly changes the process.

**हिंदी:** Manual approval अनिवार्य रहेगा। 30 दिन बाद सिस्टम अपने-आप इसे हटा नहीं देगा। जब तक owner स्पष्ट रूप से प्रक्रिया न बदले, हर run में केवल एक owner-reviewed post रखें।
