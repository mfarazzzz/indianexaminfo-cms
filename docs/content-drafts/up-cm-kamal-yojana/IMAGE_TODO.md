# Featured image — owner to-do (no image was invented)

The row publishes with `featured_image = NULL` and `featured_image_caption = NULL`.
The article page then shows the neutral "Featured Image" placeholder block, and
metadata falls back to the site default OG image (`/api/og`).

To complete the article later (via CMS → Blog → this post):

1. Create/choose a real image — **at least 1200×630 px, aspect ratio ≈ 1.9:1**
   (that is the size the Open Graph card and the article header use).
2. Upload it (CMS storage or the frontend's image bucket) and set it as
   `featured_image`.
3. Suggested alt text / `featured_image_caption` (Hindi, describes the photo —
   keep it truthful to the actual image):
   `यूपी सीएम कमल योजना — महिला स्वरोजगार सहायता: ₹20,000 अनुदान और ₹10 लाख तक ब्याज-मुक्त लोन की जानकारी`
4. Optional English OG alt (page uses `post.title` for `ogAlt` automatically):
   `UP CM-KAMAL Yojana: Rs 20,000 grant and up to Rs 10 lakh interest-free loan guide`

No social/Telegram post was created for this article (per standing rule).
