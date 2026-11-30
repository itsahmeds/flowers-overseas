# Blog (spec 044, slice A)

Posts are database rows written in `/admin/blog`, approved under a named person's own name and
published through spec 012b's publish run. No post lives in the repository. Slice A is English
only: an `en` post is served at `/en/blog/{slug}` and `/en-gb/blog/{slug}`. Where the code is:
`src/modules/content/blog/` (rules, markdown, provider, source, view models, `db/` for the
commands and admin reads), `src/app/admin/(signed-in)/blog/` (the admin pages and actions).

**Where the blog exists.** A deployment reads posts exactly where it reads the database catalogue
(`cmsSourceFor()`: `production`, `staging` and `preview` carrying `DATABASE_BUILD_URL`). A laptop,
CI and a build without the build login have no blog: `/en/blog` answers 404 and the footer has no
Blog link. Existence is "the database says so AND the running build emitted it" (the existence
manifest of spec 012b), so a post first published after a build appears only after the next one.

## Before the first post

1. Give yourself `en` and `en-gb` as review locales (`pnpm admin:grant --locale en`), as for
   catalogue text: approving a post is spec 012b's `translation.attest` in the post's locale.
2. **Add yourself as an author** at `/admin/blog/authors` (admin only): pick the person, enter the
   day they agreed to be named. The byline is their own `admin_profile.display_name`; no pen names.
   Adding yourself records your own-name confirmation at once. Anyone else confirms on the same
   page, signed in to their own account; an admin can never confirm for them. Until they do, none
   of their posts can be published, and a later name change clears the confirmation again.

## Write and link

1. `/admin/blog` → **New post**. Title (≤ 110), address (`/en/blog/…`, made of lowercase words and
   single hyphens; free until the first publish, then locked), excerpt (120 to 300 characters),
   text, search title (≤ 60), search description (≤ 155), destination countries (two-letter codes,
   the first gets the end-of-post guide link), occasions (optional).
2. **Links** only through **Insert a link to our pages** under the form: copy a line such as
   `[link text](fo:corridor/PL)` into the text and replace `link text` with at least two words
   that say where the link goes. Only pages that exist are listed. A post needs at least one
   destination guide link and one occasion or flower-type link.
3. **Save draft** runs every rule. A refused save keeps the text on screen, writes nothing and
   names each refusal beside its field with its rule id (`blog/min-words`, `blog/relay`, …).
   Delivery-time, cutoff, florist-count, rating and review sentences are refused unless listed,
   word for word, under **Sentences allowed with a reason** (`sentence | reason`, one per line);
   prices, scale claims, day counts and partner wording are refused even there.

## Preview and approve

1. **Open the preview** (`/admin/blog/{postId}/preview`): the public template, inside the admin,
   `noindex`, `no-store`. It is the only place a draft renders.
2. **Approve English** in the card beside the form signs "I wrote or edited this text in English,
   and every claim in it is true" with your name, the time and the hash of the exact text (author
   and allowed sentences included). Approval freezes the revision; any later edit opens a new
   draft that needs its own approval. Without an `en` review grant the button is absent.

## Publish

- **Publish post** (`blog.publish`, admin and content) on an approved draft. Where the running
  build lacks the post's addresses, it asks spec 012b for one publish run (follow it on
  `/admin/publish`); the post answers 404 until the run is verified, then it is live at both
  English addresses, in the blog list, `editorial.xml` and the footer. Where the environment has no
  publish target (a preview), the post goes live with the next deploy.
- **Edit a live post**: save (a new draft opens; readers keep the published text), approve, then
  **Publish changes**. No rebuild: the three tags `blog:post:{id}`, `blog:{locale}` and `sitemap`
  are purged and the new text is in the edge HTML within a minute.

## Unpublish and takedown

- **Unpublish** (admin only) on the post page: a reason and the address typed again. The address
  answers 404 at once and leaves the list, `editorial.xml` and every other post's links within a
  minute (the same three tags). The next publish run removes it from the build; spec 012b's
  removal guard exempts an address taken down this way, and only that.
- **Takedown** (an unlawful or mistaken post, a complaint): unpublish first with the reason, then
  follow the takedown steps of [info-and-legal-pages](info-and-legal-pages.md) for the record and
  the reply. A 410 page for an unpublished post is a later spec.

## Withdraw an author

`/admin/blog/authors` → **Withdraw** (admin only). In one transaction the author is withdrawn and
every published post still theirs is unpublished with the reason "author withdrawn". To keep a
post, reassign it to another author first; the reassignment opens a new draft that needs approval.
Withdrawal honours the person's right to object (RoPA row 33).

## Later slices

Slice B (author pages at a numbered address, corridor-to-post links, related posts, product cards,
`pl` and `de` posts, RSS) and slice C (topic pages, pagination) get their own amendment rounds and
rows. The cover image is TASK-324. The decision record proposed as spec 044 Appendix B (posts in
the database, published through spec 012b) is not filed yet; link it here when it is.
