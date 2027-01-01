# Ethereum TV topic guides

Short, dated guides that sit on top of the topic pages at [ethereumtv.co](https://ethereumtv.co). Each guide explains a topic, picks a few recordings to start with, and says what has changed since each was recorded.

Ethereum changes quickly, and talks are records of their own day. So every guide separates three kinds of statement, and every statement cites the record it comes from.

| Kind | Example | Re-checked at least every |
|---|---|---|
| `definition` | What account abstraction is | 180 days |
| `history` | EIP-7702 went live on 7 May 2025 | 180 days |
| `current` | EIP-8141 is a draft scheduled for Hegotá | 30 days |

A statement that passes its review date is hidden on the site until it has been checked again. A guide never shows a stale "current" fact.

## Guides

| Topic | File |
|---|---|
| [Account abstraction](https://ethereumtv.co/topics/protocol/account-abstraction) | [guides/account-abstraction.yaml](guides/account-abstraction.yaml) |
| [L1 scaling](https://ethereumtv.co/topics/protocol/l1-scaling) | [guides/l1-scaling.yaml](guides/l1-scaling.yaml) |

## How a guide is written

One YAML file per topic in `guides/`. Reader-facing text lives in `intro`, `start_here`, `timeline` and `status`. Every factual statement in that text points at one or more entries in `claims`, and each claim carries its source.

```yaml
claims:
  aa.hist.01:
    type: history                 # definition | history | current
    text: EIP-7702 went live on Ethereum mainnet with the Pectra upgrade ...
    source:
      url: https://github.com/ethereum/EIPs/blob/9d3f95051244/EIPS/eip-7600.md   # pinned to a commit
      passage: Activation table, Mainnet row ...
    as_of: '2026-12-21'           # current claims: the day the statement describes
    checked: '2026-12-21'
    next_review: '2027-06-19'
    status: verified              # verified | pending | held
```

Rules the checks enforce:

- A source must be on the list in [sources.yaml](sources.yaml). GitHub sources are pinned to a commit, so a check always reads the same text.
- A `current` claim needs a tier 1 source: the proposal itself, the specifications, the upgrade tracker or official release notes. News can date an event; it cannot establish the status of a protocol change.
- A source proves only what it is in a position to know. The words in brackets in the source list say what each kind may never establish: a project describes itself but does not compare itself with others, a paper shows what it found in its year and nothing about today, and a measurement is an estimate with a date and a method.
- `next_review` is at most 30 days after `checked` for current claims and 180 days for the rest.
- A `held` claim is kept for the record but cannot be shown. Use it when no primary source states the fact.
- Talk notes that rely on a current claim list it in `note_depends_on`. When that claim expires, the site keeps the talk and replaces the note with "Plans described may have changed since this recording."
- Recording dates use the precision the archive has: `2025-06` with `recorded_precision: month` when the day is unknown.
- Timestamps (`moments[].at`) are seconds into the recording.
- `seo` (optional) gives the page its search title (30 to 60 characters) and description (70 to 160). It lists the claims it summarises, and may rest only on verified definition and history claims, so the snippet never outlives its facts.

## Full guides

A guide can also be written in full, for every level: anyone can stop after the first part and know enough, and a developer finds the exact rules in the last. It is one guide that gets harder as you scroll, not an easy one and a hard one. Such a guide adds `parts` (always three, from simple to hard), each with `chapters`, and `limits`, which says what was left out:

```yaml
parts:
  - id: basics
    name: The basics
    line: What you pay, and why it moves.   # under the part's heading
    for: For everyone. ...                  # who this part is for
    action: Start here                      # the words of a link to it
    chapters:
      - id: what-you-pay                    # the chapter's anchor: #what-you-pay
        title: What exactly do you pay?     # a question a reader would ask
        takeaway: Gas used × (base fee + tip).
        blocks:
          - p: Text with **bold**, *italic*, `code` and [links](https://...).
            claims: [ga.def.02]
          - code: ...
            caption: Simplified from EIP-1559.
limits: Today's price of gas, because ...
```

A block is exactly one of these: `p` (a paragraph), `formula`, `code`, `table` (`head`, `rows`, and `wide` for a table that needs the room), `steps` (a list of `t` and `d`), `qa` (a list of `q` and `a`), `quote` (`text`, `talk`, `at`, `who`, `where`) or `widget` (an interactive tool the site knows by name). Blocks, steps and questions cite `claims`; when one of those claims expires, the site hides that block. It then also hides what that chapter says without a source of its own, its takeaway included, until the claim is checked again. `calc` shows the arithmetic behind a figure that is our own, and `source_talk` (`talk`, `at`, `who`) credits a recording. Entries in `start_here` may add `level` and `minutes`.

A full guide is published twice: a short form, with the introduction, one line per part and the talks, and the whole text. Where the site shows each of them is not decided yet, so no full guide is published until it is. Chapters are in English only for now.

## Translations

The guides are written in English and translated into French, Spanish, Brazilian Portuguese, Hindi and Arabic. Each translation is a list of the guide's English sentences, each beside its translation:

```yaml
# guides/translations/fr/account-abstraction.yaml
topic: account-abstraction
language: fr
reviewed: '2026-12-27'            # the day someone other than the translator checked it
strings:
  - en: Account Abstraction
    fr: ...
```

English stays the only source of facts. When a sentence changes, the site keeps showing the translation it already has until the new one is merged; nothing disappears and no page stops working. A sentence that is new in English appears in the other languages once it is translated. Claims, sources and review dates are shared, so a statement that expires or is held is hidden in every language at once.

Updates are automatic. The **translations** workflow opens an issue that lists every sentence waiting for a translation, and closes it when none is left. A scheduled Claude task translates the list with the terms in [the glossary](guides/translations/GLOSSARY.md), has it reviewed, and opens the pull request.

`npm run translations` brings the files in line with the guides: it adds the new sentences with an empty translation and removes the ones no longer used. `validate` rejects a translation that is empty, has not been reviewed, or loses a number or an EIP or ERC name. A missing translation never blocks a correction to the English.

## How changes are checked and merged

Every pull request runs:

1. **validate**: the structure and the rules above (`npm run validate`).
2. **verify**: for every claim the change adds or edits, an automated check fetches the cited source, decides whether it supports every part of the claim, and must quote the exact supporting passage. The quote is then matched character for character against the source. A missing quote, an ambiguous source or any error fails the check: the pull request gets a failed **facts** status and cannot merge until the claim is fixed. The quote is only evidence: the guide's own wording can paraphrase freely, as long as it means what the source says. While a pull request is open, a claim that passed and has not been edited keeps its pass for seven days, so a fix to one claim doesn't ask about all the others again. After the merge, every changed claim is checked once more on `main`.
3. **content-only**: confirms the change only touches `guides/`.

A pull request that passes all of them merges automatically. Changes to the scripts, the rules or the source list always need a maintainer. Every Monday the same check re-reads claims whose review date is within a week.

Pull requests from forks run `validate` straight away. `verify` runs once a maintainer moves the branch into this repository.

## How the site gets the guides

When the checks finish on `main`, the **publish** workflow writes `guides.json` to the `published` branch: every guide on that commit, the commit itself and the result of the checks. Each translation goes beside it as `guides.<language>.json`. A full guide is there without its chapters; its whole text is in `guides.full.<topic>.json`. It only runs for the current tip of `main`, never for a pull request, and never publishes a guide that fails `validate`. The site reads that file within a few minutes. It shows "current" statements only when the checks passed, and hides any statement whose review date has passed, whatever the file says.

The model behind **verify** can judge the same claim differently on a second run, so one failure on `main` is treated as a reason to look again, not as proof:

- A failed run never publishes its commit. The guides already published keep serving.
- An already published claim is hidden (its status becomes `held`) only after it fails two runs in a row, or at once if its source can no longer be read. It stays hidden until a later run checks it again and it passes.
- Every failure is logged in the file's `review` record, and so is any later edit to the wording of a claim that had failed. Reword a claim because it was wrong, not to get it past the check, and say so in the pull request.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Corrections with a better source are the most useful contribution.

## Licence

The guides are licensed under [CC BY-SA 4.0](LICENSE). You may reuse and adapt them with credit to Ethereum TV and a link to this repository, and you must share adaptations under the same licence. Material quoted from sources keeps its own licence; [sources.yaml](sources.yaml) records which sources may be adapted.
