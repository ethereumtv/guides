# Contributing

Thank you for helping keep these guides accurate.

## Fix or update a fact

1. Find the claim in the guide's `claims` section.
2. Change `text` so it says what the source says, no more. Use your own words; the meaning must match, not the wording.
3. Point `source.url` at the record, pinned to a commit for GitHub files (`/blob/<commit>/...`), and copy the supporting words into `source.passage`.
4. Set `checked` to today, and `next_review` to at most 30 days later for a `current` claim or 180 days for the rest. For a `current` claim, set `as_of` to today.
5. If the reader-facing text that cites the claim needs new wording, change it in the same pull request.

Run `npm ci && npm run validate` before opening the pull request.

If you change reader-facing text, the other languages show that sentence in English until it is translated again. Run `npm run translations` and fill in the empty entries under `guides/translations/` in the same pull request if you can, have someone else check them, and set `reviewed` to that day. If you cannot, open the pull request anyway: a correction never waits for its translations, and they are updated automatically afterwards.

## Fix a translation

Edit the entry in `guides/translations/<language>/<topic>.yaml`. Leave the `en:` line as it is; it must match the guide word for word. Keep numbers, dates and names such as EIP-7702. Translate the meaning, in the words people use in that language, and add no fact the English does not have.

## Write well for readers

- Say when. "Scheduled for 26 January 2027" ages better than "coming soon".
- Separate proposals from what is live. A draft, a scheduled change and an activated change are three different things.
- Keep a talk's own context. A note says what changed since the recording; it never rewrites what the speaker said.
- No hype, no predictions, no investment angle.

## What not to copy

Only sources marked `copy: true` in [sources.yaml](sources.yaml) may be adapted word for word, with credit. For everything else, state the fact in your own words and cite it. Never paste news articles.

## Add a guide

Open an issue first with the topic page it belongs to (for example `/topics/protocol/staking`). A guide needs a short definition, three to five recordings that hold up today, and sources for every statement.
