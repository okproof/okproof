# Relevance and brief-check beyond English

`okproof lint` (and `suggest`) compares a criterion's key words with a tagged test.
Since this change:

- Words are split on Unicode letters, so `Zeichnungsbestätigung`, `über` or `cliente` are one word each and
  curly quotes or dashes separate words.
- The criterion's language is guessed from function words (German, Spanish, French, else English). For those
  three, stop words are dropped, suffixes are stripped (`Zeichnungen` matches `Zeichnung`), and a compound matches
  its parts (`Zeichnungsbestätigung` contains `Zeichnung`). English matching is unchanged.
- The test's own title now counts as test text, not only its body, so a test titled with the criterion's words
  is not "possibly unrelated" because its body only calls helpers.
- `okproof brief-check` recognises rule words in German (muss, darf nicht, nie, immer, soll), Spanish
  (debe, nunca, siempre) and French (doit, jamais, toujours) and the matching negations.

The check stays advisory unless `--strict-relevance` is set. Stemming is a few suffix rules, not a language model:
expect misses for irregular forms.
