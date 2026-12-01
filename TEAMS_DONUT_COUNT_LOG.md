# Teams donut count fix — 1 December 2026

Request: the owner sent one donut emoji to Alison and Linaree in Teams, and the bot
replied "Sent 3 donuts each to Alison and Linaree." The owner first approved logging
how gifts are counted, then replaced that with "Actually, just fix it properly."

Branch: `claude/fervent-payne-13daed`, from `main` `36ad004`.
Rollback tag: `codex/teams-donut-count-baseline-20261201` (`36ad004`).

## Findings

- The counting lines in `functions/src/teamsParser.js` date from 30 April 2026
  (`0de0125`, `722477b`). The only change to that file since `218a774` is
  `joinSplitMentions` (3 November), which does not affect the count.
- Made-up messages run through the live parser showed three ways to overcount:
  1. With no 🍩 in the text, every `image/*` attachment counted as a donut, whatever
     it showed. 🍩👏🎉 counted as 3, and so did 👏🎉👏.
  2. In the formatted (HTML) copy, a label, its picture and a 🍩 inside it counted
     separately, so one donut could count as 2 or 3.
  3. Donuts in a quoted message counted again. So did a 🍩 in other attachments,
     such as a forwarded message.
- NOT KNOWN — which of these the owner's message hit. Successful gifts are not
  logged, and production data was not read.
- NOT KNOWN — the exact emoji markup Teams sends to bots. Microsoft's public pages
  found do not document it. The Teams SDK blog (28 May 2026) says quotes are now a
  `<quoted messageId="…"/>` marker in the text plus a separate entity; they used to
  be `<blockquote>`. It does not give the entity's JSON field names or mention emoji.
- The `image/*` rule was added six minutes after logging of attachment types, so it
  was probably based on a real picker message. That is inferred from commit times.

## Changes / disposition

- ACCEPTED — `functions/src/donutCounter.js` (new) counts donuts:
  - It reads the text and the formatted copy as nested tags. A label, its picture and
    a 🍩 inside it are one donut. Different kinds of label directly side by side can
    describe one donut, so they give a range (fewest to most). In the formatted copy
    they can also have a space between them (found in review: it counted as 2). So two
    real donuts of different kinds, with no words between them, can count as 1.
  - `<blockquote>`, `<quoted>` and mentions are not counted. Donuts in the formatted
    copy's quote are also taken off the plain text, which can repeat them unmarked.
    If the text leaves the quoted words out, the formatted copy still supplies the
    count. If it has none either, the gift is refused.
  - Pictures never add donuts. Once pictures identified as something else are taken
    off, the rest only choose a number within that range.
  - The text and formatted copy are compared, not added. If both have donuts but
    disagree, the smaller count is used: a missed donut can be sent again, but an
    extra one has been paid for.
  - Only the first `text/html` attachment is read for donuts; other attachments'
    names and contents no longer count.
- JUDGMENT CALL — pictures, with nothing in the formatted copy to say what they are.
  April counted each one. They now count as one donut in total, only if there is no
  readable donut, other picture or quote. This keeps the April fallback test passing.
  It is the remaining unproven path: one such picture that is not a donut still
  counts as 1, and several such donuts count as 1.
- ACCEPTED — `functions/src/teamsParser.js` uses `countDonuts`. The old counting
  helpers are removed (nothing else used them), and the shared patterns and entity
  decoding moved to the new file. The saved message is built as before.
- ACCEPTED — `functions/README.md` describes the counting rules.
  `TEAMS_DONUT_EMOJI_LOG.md` gains a correction about Alison's refused message.
- DROPPED — logging how successful gifts are counted, replaced by the owner's request
  for the fix. A future miscount on a successful gift would still not show in the logs.
- UNCHANGED — who receives a gift, giving rules, replies, refusal logging, the saved
  message (it can still include quoted words), the website, Firestore rules and all
  balances. Whether a quoted message's @mentions reach the bot as recipients was not
  checked.

## Checks

- `functions`: `npm test` 229 pass, 0 fail (10 new in `test/donutCounter.test.js`). All
  11 existing parser tests pass unchanged, including the four April emoji tests.
  `npx eslint .` clean.
- The new tests cover other pictures, pictures with no donut, unexplained pictures,
  split or spaced labels, several real donuts, quotes, forwarded messages, names, copies that
  disagree, and broken or very long markup. One sends a full gift through the bot.
- All 10 new tests fail on the previous parser because of its counts. There, the full
  gift test gives the owner's exact reply ("Sent 3 donuts each to Alison and
  Linaree"); now it says 1 each, and each balance rises by 1.
- Worst case tested: deliberately broken 27,000–30,000-character messages took about
  half a second each. Nesting is limited to 200 levels.
- NOT VERIFIED — against a real Teams message. The emoji markup in the tests is made
  up, so they prove these overcounts are fixed, not that the owner's message was one
  of them.

## Balances

If one donut each was intended, Alison and Linaree each have 2 extra. The gift totalled
6, over the 5-a-day student limit, so it was sent as a teacher gift, which is free. No
balance was changed; whether to take the extras back is the owner's decision.

## Release — 1 December 2026

The owner approved the release ("Release it").

- SOURCE PUSHED — `7d49ec6` and `5ba2744` merged into `main` as `1368916` with an
  ordinary `--no-ff` merge, before deploying. `main` and
  `claude/fervent-payne-13daed` were both at `1368916`, and the rollback tag at
  `36ad004`. Verified with `git ls-remote`. `main` had not moved since the baseline,
  and the merged files are identical to the tested commit (229 pass, lint clean).
- DEPLOYED — `deploy --only functions:teams:teamsBot` from `1368916`: "Successful
  update operation", "Deploy complete!" (219.52 KB). The new instance started at
  05:15:51Z and passed its startup probe at 05:15:53Z. The newest log entries show no
  errors. An empty POST still returns 500, as before.
- No website change. No balances changed.
- VERIFIED BY THE OWNER — asked to send two real gifts as the teacher with Teams' emoji
  picker, the owner reported "Both right": one 🍩 and one 👏 to two people (1 donut
  each), and two 🍩 to one person (2 donuts). The replies, logs and balances were not
  checked separately, and the device used is not known.
- If the gifts were sent as described, the second did not use the fallback for
  unexplained pictures, which gives 1 at most. That fallback, quoted messages and other
  devices are still unproven with real messages. Which problem the original message
  hit, and why Alison's was refused, are still not known.

Plan as approved:

1. Merge into `main` (ordinary merge) and push `main`, the branch and the rollback
   tag. Check the remote IDs with `git ls-remote`.
2. Deploy the bot only:
   `npx --yes firebase-tools@15.34.1 deploy --only functions:teams:teamsBot --project yum-donut-school --non-interactive`.
   No website change.
3. In Teams, give two people one donut from the emoji picker plus one other emoji.
   The reply must say 1 donut each. This is a real gift.

Rollback: redeploy `teamsBot` from `codex/teams-donut-count-baseline-20261201`. This
brings the overcounting back.
